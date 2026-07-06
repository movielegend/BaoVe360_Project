'use strict';
const path   = require('path');
const fs     = require('fs');
const logger = require('../../../../utils/logger');
const { normalizeEmail, isValidEmail } = require('../../../../utils/email');
const { uploadDir } = require('../../../middleware/upload');

module.exports = function createUsersService({ getPool, sql }) {
  function parseOptionalDepartmentId(value) {
    if (value === undefined) return { provided: false, value: undefined };
    if (value === null || value === '') return { provided: true, value: null };
    const parsed = parseInt(value, 10);
    if (!Number.isFinite(parsed) || parsed <= 0) return { provided: true, invalid: true };
    return { provided: true, value: parsed };
  }

  async function departmentExists(pool, departmentId) {
    if (departmentId == null) return true;
    const r = await pool.request().input('departmentId', sql.Int, departmentId)
      .query('SELECT id FROM Departments WHERE id = @departmentId AND isActive = 1');
    return !!r.recordset[0];
  }

  async function getSystemConfig() {
    const pool   = await getPool();
    const result = await pool.request().query('SELECT configKey, configValue FROM SystemConfig');
    const config = {};
    for (const row of result.recordset) config[row.configKey] = row.configValue;
    return config;
  }

  async function updateSystemConfig(updates) {
    const pool = await getPool();
    for (const [key, value] of Object.entries(updates)) {
      await pool.request()
        .input('key',   sql.NVarChar, key)
        .input('value', sql.NVarChar, String(value))
        .query(`IF EXISTS (SELECT 1 FROM SystemConfig WHERE configKey = @key) UPDATE SystemConfig SET configValue = @value, updatedAt = GETDATE() WHERE configKey = @key ELSE INSERT INTO SystemConfig (configKey, configValue) VALUES (@key, @value)`);
    }
    return getSystemConfig();
  }

  async function listUsers(userId, role) {
    const pool    = await getPool();
    const request = pool.request();
    let scopeFilter = '';
    if (role === 'leader') {
      const me = await pool.request().input('id', sql.Int, userId).query('SELECT departmentId FROM Users WHERE id = @id');
      const departmentId = me.recordset[0]?.departmentId;
      scopeFilter = " AND u.role = 'employee' AND u.departmentId = @departmentId";
      request.input('departmentId', sql.Int, departmentId || -1);
    }
    const result = await request.query(`
      SELECT u.id, u.userCode, u.fullName, u.phone, u.email, u.idCard, u.idCardFrontImage, u.idCardBackImage, u.avatar,
        u.role, u.title, u.departmentId, d.name AS departmentName, d.code AS departmentCode,
        u.joinDate, u.allowanceCoefficient, u.status, u.isActive,
        COALESCE(u.avatar, f.photoUri) AS facePhotoUri,
        CASE WHEN f.photoUri IS NULL THEN 0 ELSE 1 END AS hasFaceData
      FROM Users u
      LEFT JOIN Departments d ON u.departmentId = d.id
      OUTER APPLY (SELECT TOP 1 photoUri FROM FaceData WHERE userId = u.id ORDER BY updatedAt DESC) f
      WHERE u.isActive = 1 AND u.isDeleted = 0 ${scopeFilter}
      ORDER BY u.createdAt DESC
    `);
    return result.recordset;
  }

  async function listLeaders() {
    const pool   = await getPool();
    const result = await pool.request().query(`
      SELECT u.id, u.userCode, u.fullName, u.phone, u.title, u.departmentId,
        d.name AS departmentName, d.code AS departmentCode, u.avatar
      FROM Users u
      LEFT JOIN Departments d ON u.departmentId = d.id
      WHERE u.role = 'leader' AND u.isActive = 1 AND u.isDeleted = 0
      ORDER BY u.fullName
    `);
    return result.recordset;
  }

  async function getUserById(targetId, requesterId, requesterRole) {
    const pool    = await getPool();
    const request = pool.request().input('id', sql.Int, targetId);
    let scopeFilter = '';
    if (requesterRole === 'leader') {
      const me = await pool.request().input('lid', sql.Int, requesterId).query('SELECT departmentId FROM Users WHERE id = @lid');
      const departmentId = me.recordset[0]?.departmentId;
      scopeFilter = " AND u.role = 'employee' AND u.departmentId = @departmentId";
      request.input('departmentId', sql.Int, departmentId || -1);
    }
    const result = await request.query(`
      SELECT u.id, u.userCode, u.fullName, u.phone, u.email, u.idCard, u.idCardFrontImage, u.idCardBackImage, u.avatar,
        u.role, u.title, u.departmentId, d.name AS departmentName, d.code AS departmentCode,
        u.joinDate, u.status,
        COALESCE(u.avatar, f.photoUri) AS facePhotoUri,
        CASE WHEN f.photoUri IS NULL THEN 0 ELSE 1 END AS hasFaceData
      FROM Users u
      LEFT JOIN Departments d ON u.departmentId = d.id
      OUTER APPLY (SELECT TOP 1 photoUri FROM FaceData WHERE userId = u.id ORDER BY updatedAt DESC) f
      WHERE u.id = @id AND u.isActive = 1 AND u.isDeleted = 0 ${scopeFilter}
    `);
    if (!result.recordset[0]) return { notFound: true };
    return { user: result.recordset[0] };
  }

  async function approveUser(userId) {
    const pool = await getPool();
    await pool.request().input('id', sql.Int, userId)
      .query("UPDATE Users SET status = 'approved', isActive = 1 WHERE id = @id");
  }

  async function deleteUser(userId, requesterId) {
    if (userId === requesterId) return { selfDelete: true };

    const pool = await getPool();
    const tx   = new sql.Transaction(pool);
    await tx.begin();
    try {
      const r = new sql.Request(tx);
      r.input('id', sql.Int, userId);

      const userRow = await r.query('SELECT TOP 1 role, idCardFrontImage, idCardBackImage, avatar FROM Users WHERE id = @id AND isDeleted = 0');
      const u = userRow.recordset[0];
      if (!u)                  { await tx.rollback(); return { notFound: true }; }
      if (u.role === 'admin')  { await tx.rollback(); return { adminTarget: true }; }

      const filePaths = [];
      const faceFiles = await r.query('SELECT photoUri FROM FaceData WHERE userId = @id');
      for (const row of faceFiles.recordset) if (row.photoUri) filePaths.push(row.photoUri);
      if (u.idCardFrontImage) filePaths.push(u.idCardFrontImage);
      if (u.idCardBackImage)  filePaths.push(u.idCardBackImage);
      if (u.avatar)           filePaths.push(u.avatar);

      logger.info({ tag: '[DELETE USER]', msg: 'clearing relations', userId });
      await r.query("IF OBJECT_ID('dbo.FaceData','U') IS NOT NULL DELETE FROM FaceData WHERE userId = @id");
      await r.query("IF OBJECT_ID('dbo.LocationTracking','U') IS NOT NULL DELETE FROM LocationTracking WHERE userId = @id");
      await r.query("IF OBJECT_ID('dbo.Notifications','U') IS NOT NULL DELETE FROM Notifications WHERE userId = @id");
      await r.query(`IF OBJECT_ID('dbo.TargetAssignments','U') IS NOT NULL BEGIN DECLARE @sql NVARCHAR(MAX); IF COL_LENGTH('dbo.TargetAssignments','assignedBy') IS NULL SET @sql = N'DELETE FROM TargetAssignments WHERE userId = @id'; ELSE SET @sql = N'UPDATE TargetAssignments SET assignedBy = NULL WHERE assignedBy = @id; DELETE FROM TargetAssignments WHERE userId = @id'; EXEC sp_executesql @sql, N'@id INT', @id = @id; END`);
      await r.query(`IF OBJECT_ID('dbo.PendingRegistrations','U') IS NOT NULL AND COL_LENGTH('dbo.PendingRegistrations','reviewedBy') IS NOT NULL EXEC sp_executesql N'UPDATE PendingRegistrations SET reviewedBy = NULL WHERE reviewedBy = @id', N'@id INT', @id = @id`);
      await r.query(`IF OBJECT_ID('dbo.EquipmentReport','U') IS NOT NULL AND COL_LENGTH('dbo.EquipmentReport','reviewedBy') IS NOT NULL EXEC sp_executesql N'UPDATE EquipmentReport SET reviewedBy = NULL WHERE reviewedBy = @id', N'@id INT', @id = @id`);
      await r.query(`IF OBJECT_ID('dbo.EquipmentReports','U') IS NOT NULL AND COL_LENGTH('dbo.EquipmentReports','handledBy') IS NOT NULL EXEC sp_executesql N'UPDATE EquipmentReports SET handledBy = NULL WHERE handledBy = @id', N'@id INT', @id = @id`);
      await r.query(`IF OBJECT_ID('dbo.Requests','U') IS NOT NULL AND COL_LENGTH('dbo.Requests','approvedBy') IS NOT NULL EXEC sp_executesql N'UPDATE Requests SET approvedBy = NULL WHERE approvedBy = @id', N'@id INT', @id = @id`);
      await r.query(`IF OBJECT_ID('dbo.TaskAssignments','U') IS NOT NULL AND COL_LENGTH('dbo.TaskAssignments','assignedById') IS NULL EXEC sp_executesql N'UPDATE TaskAssignments SET assignedById = NULL WHERE assignedById = @id', N'@id INT', @id = @id`);
      await r.query(`IF OBJECT_ID('dbo.TaskStatusHistory','U') IS NOT NULL AND COL_LENGTH('dbo.TaskStatusHistory','changedById') IS NOT NULL EXEC sp_executesql N'UPDATE TaskStatusHistory SET changedById = NULL WHERE changedById = @id', N'@id INT', @id = @id`);
      await r.query(`IF OBJECT_ID('dbo.TaskExtensions','U') IS NOT NULL AND COL_LENGTH('dbo.TaskExtensions','requestedById') IS NOT NULL EXEC sp_executesql N'DELETE FROM TaskExtensions WHERE requestedById = @id', N'@id INT', @id = @id`);
      await r.query(`IF OBJECT_ID('dbo.EmployeeShiftAssignments','U') IS NOT NULL AND COL_LENGTH('dbo.EmployeeShiftAssignments','assignedBy') IS NOT NULL EXEC sp_executesql N'UPDATE EmployeeShiftAssignments SET assignedBy = NULL WHERE assignedBy = @id', N'@id INT', @id = @id`);
      // Tombstone phone/idCard (NOT NULL UNIQUE — can't clear them) so the numbers are
      // freed up for a new registration; the real values move to originalPhone/originalIdCard
      // so pendingRegistrations.service.js can still detect & offer to restore this account.
      await r
        .input('deletedHash', sql.NVarChar(255), 'deleted-placeholder')
        .input('deletedName', sql.NVarChar(100), 'Người dùng đã xóa')
        .query(`UPDATE Users SET isDeleted=1, isActive=0, deletedAt=SYSDATETIME(), passwordHash=@deletedHash,
        fullName=@deletedName, email=NULL, avatar=NULL, title=NULL, departmentId=NULL, joinDate=NULL,
        idCardFrontImage=NULL, idCardBackImage=NULL, updatedAt=SYSDATETIME(),
        originalPhone=phone, originalIdCard=idCard,
        phone=CONCAT('DEL', id), idCard=CONCAT('DEL', id)
        WHERE id=@id`);

      await tx.commit();
      logger.info({ tag: '[DELETE USER]', msg: 'DONE', userId });

      const safeRel = (s) => {
        if (!s || typeof s !== 'string') return null;
        const trimmed = s.trim();
        if (!trimmed.startsWith('/uploads/')) return null;
        const basename = path.basename(trimmed);
        return basename ? path.join(uploadDir, basename) : null;
      };
      for (const rel of filePaths) {
        const abs = safeRel(rel);
        if (!abs) continue;
        try { if (fs.existsSync(abs)) fs.unlinkSync(abs); } catch {}
      }

      return { ok: true };
    } catch (e) {
      try { await tx.rollback(); } catch {}
      throw e;
    }
  }

  async function updateUser(userId, data) {
    const { fullName, phone, email, idCard, role, title, joinDate } = data;
    const emailVal = email != null && String(email).trim() !== '' ? normalizeEmail(email) : null;
    if (emailVal && !isValidEmail(emailVal)) return { invalidEmail: true };
    const pool = await getPool();
    const existingRes = await pool.request().input('id', sql.Int, userId)
      .query('SELECT role, departmentId FROM Users WHERE id = @id AND isDeleted = 0');
    const existing = existingRes.recordset[0];
    if (!existing) return { notFound: true };

    const dept = parseOptionalDepartmentId(data.departmentId);
    if (dept.invalid) return { invalidDepartment: true };
    if (dept.provided && !(await departmentExists(pool, dept.value))) return { invalidDepartment: true };
    const nextRole = role || existing.role;
    const nextDepartmentId = dept.provided ? dept.value : existing.departmentId;
    if (nextRole !== 'admin' && !nextDepartmentId) return { departmentRequired: true };

    const fields = [];
    const req = pool.request().input('id', sql.Int, userId);
    const add = (key, column, type, value) => {
      if (value === undefined) return;
      fields.push(`${column} = @${key}`);
      req.input(key, type, value);
    };

    add('fullName', 'fullName', sql.NVarChar, fullName);
    add('phone', 'phone', sql.NVarChar, phone);
    if (email !== undefined) add('email', 'email', sql.NVarChar, emailVal);
    add('idCard', 'idCard', sql.NVarChar, idCard);
    add('role', 'role', sql.NVarChar, role);
    add('title', 'title', sql.NVarChar, title);
    add('joinDate', 'joinDate', sql.NVarChar, joinDate);
    if (dept.provided) {
      fields.push('departmentId = @departmentId');
      req.input('departmentId', sql.Int, dept.value);
    }

    if (fields.length === 0) return { ok: true, noChanges: true };
    fields.push('updatedAt = SYSDATETIME()');
    const result = await req.query(`UPDATE Users SET ${fields.join(', ')} WHERE id = @id AND isDeleted = 0`);
    if (!result.rowsAffected[0]) return { notFound: true };
    return { ok: true };
  }

  return { getSystemConfig, updateSystemConfig, listUsers, listLeaders, getUserById, approveUser, deleteUser, updateUser };
};
