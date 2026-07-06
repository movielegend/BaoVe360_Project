'use strict';
const path = require('path');
const fs   = require('fs');
const { uploadDir } = require('../../../middleware/upload');

module.exports = function createInventoryService({ getPool, sql }) {
  async function listInventory() {
    const pool   = await getPool();
    const result = await pool.request()
      .query(`SELECT e.*, c.name as categoryName, u.fullName as assignedToName
              FROM Equipment e
              LEFT JOIN EquipmentCategories c ON e.categoryId = c.id
              LEFT JOIN EquipmentAssignments ea ON e.id = ea.equipmentId AND ea.status = 'active'
              LEFT JOIN Users u ON ea.userId = u.id
              ORDER BY e.id DESC`);
    return result.recordset;
  }

  async function _resolveOrCreateCategory(pool, categoryName) {
    const catName = String(categoryName || '').trim();
    if (!catName) return null;
    const catRes = await pool.request().input('name', sql.NVarChar, catName)
      .query('SELECT TOP 1 id FROM EquipmentCategories WHERE name = @name');
    if (catRes.recordset[0]?.id) return catRes.recordset[0].id;
    const ccRes        = await pool.request().query('SELECT COUNT(*) as cnt FROM EquipmentCategories');
    const cc           = ccRes.recordset[0]?.cnt || 0;
    const categoryCode = `CAT${String(cc + 1).padStart(3, '0')}`;
    const ins          = await pool.request()
      .input('code', sql.NVarChar, categoryCode)
      .input('name', sql.NVarChar, catName)
      .query('INSERT INTO EquipmentCategories (categoryCode, name) OUTPUT INSERTED.id VALUES (@code, @name)');
    return ins.recordset[0]?.id || null;
  }

  async function createEquipment({ equipmentCode, name, categoryName, description, imageUrl, status, conditionNote }) {
    const pool        = await getPool();
    const trimmedName = String(name || '').trim();
    if (!trimmedName) return { missingName: true };

    let code = String(equipmentCode || '').trim();
    if (!code) {
      const cntRes = await pool.request().query('SELECT COUNT(*) as cnt FROM Equipment');
      code         = `TB${String((cntRes.recordset[0]?.cnt || 0) + 1).padStart(3, '0')}`;
    }

    const categoryId  = await _resolveOrCreateCategory(pool, categoryName);
    const finalStatus = String(status || 'available').trim() || 'available';

    const insertRes = await pool.request()
      .input('equipmentCode', sql.NVarChar, code)
      .input('categoryId',    sql.Int,      categoryId)
      .input('name',          sql.NVarChar, trimmedName)
      .input('description',   sql.NVarChar, description ? String(description) : null)
      .input('imageUrl',      sql.NVarChar, imageUrl || null)
      .input('status',        sql.NVarChar, finalStatus)
      .input('conditionNote', sql.NVarChar, conditionNote ? String(conditionNote) : null)
      .query(`INSERT INTO Equipment (equipmentCode, categoryId, name, description, imageUrl, status, conditionNote)
              OUTPUT INSERTED.id
              VALUES (@equipmentCode, @categoryId, @name, @description, @imageUrl, @status, @conditionNote)`);
    const id = insertRes.recordset[0]?.id;

    const rowRes = await pool.request().input('id', sql.Int, id)
      .query(`SELECT e.*, c.name as categoryName, NULL as assignedToName
              FROM Equipment e LEFT JOIN EquipmentCategories c ON e.categoryId = c.id
              WHERE e.id = @id`);
    return { ok: true, equipment: rowRes.recordset[0] };
  }

  async function updateEquipment(id, { equipmentCode, name, categoryName, description, imageUrl, status, conditionNote }) {
    const pool     = await getPool();
    const existing = await pool.request().input('id', sql.Int, id).query('SELECT TOP 1 * FROM Equipment WHERE id = @id');
    if (!existing.recordset[0]) return { notFound: true };

    const categoryId = categoryName
      ? await _resolveOrCreateCategory(pool, categoryName)
      : existing.recordset[0].categoryId || null;

    await pool.request()
      .input('id',            sql.Int,      id)
      .input('equipmentCode', sql.NVarChar, equipmentCode != null ? String(equipmentCode).trim() : null)
      .input('categoryId',    sql.Int,      categoryId)
      .input('name',          sql.NVarChar, name != null ? String(name).trim() : null)
      .input('description',   sql.NVarChar, description != null ? String(description) : null)
      .input('imageUrl',      sql.NVarChar, imageUrl || null)
      .input('status',        sql.NVarChar, status != null ? String(status).trim() : null)
      .input('conditionNote', sql.NVarChar, conditionNote != null ? String(conditionNote) : null)
      .query(`UPDATE Equipment SET
                equipmentCode = COALESCE(@equipmentCode, equipmentCode),
                categoryId    = @categoryId,
                name          = COALESCE(@name, name),
                description   = @description,
                imageUrl      = COALESCE(@imageUrl, imageUrl),
                status        = COALESCE(@status, status),
                conditionNote = @conditionNote
              WHERE id = @id`);

    const rowRes = await pool.request().input('id', sql.Int, id)
      .query(`SELECT e.*, c.name as categoryName, u.fullName as assignedToName
              FROM Equipment e
              LEFT JOIN EquipmentCategories c ON e.categoryId = c.id
              LEFT JOIN EquipmentAssignments ea ON e.id = ea.equipmentId AND ea.status = 'active'
              LEFT JOIN Users u ON ea.userId = u.id
              WHERE e.id = @id`);
    return { ok: true, equipment: rowRes.recordset[0] };
  }

  function _safeRelToAbs(s) {
    if (!s || typeof s !== 'string') return null;
    const trimmed = s.trim();
    if (!trimmed.startsWith('/uploads/')) return null;
    const basename = path.basename(trimmed);
    return basename ? path.join(uploadDir, basename) : null;
  }

  async function deleteEquipment(id) {
    const p  = await getPool();
    const tx = new sql.Transaction(p);
    await tx.begin();
    try {
      const r = new sql.Request(tx);
      r.input('id', sql.Int, id);

      const existing = await r.query('SELECT TOP 1 imageUrl, equipmentCode FROM Equipment WHERE id = @id');
      if (!existing.recordset[0]) { await tx.rollback(); return { notFound: true }; }

      const activeAssign = await r.query("SELECT TOP 1 userId FROM EquipmentAssignments WHERE equipmentId = @id AND status = 'active'");
      if (activeAssign.recordset[0]) { await tx.rollback(); return { activeAssignment: true }; }

      const filePaths = [];
      const equipImg  = existing.recordset[0]?.imageUrl;
      if (equipImg) filePaths.push(equipImg);
      const equipCode = existing.recordset[0]?.equipmentCode;
      r.input('code', sql.NVarChar, equipCode);

      const rp1 = await r.query("IF OBJECT_ID('dbo.EquipmentReport','U') IS NOT NULL SELECT photoUri FROM EquipmentReport WHERE CAST(equipmentId AS NVARCHAR(50)) = CAST(@id AS NVARCHAR(50)) OR equipmentId = @code ELSE SELECT CAST(NULL AS NVARCHAR(500)) AS photoUri WHERE 1=0");
      for (const row of rp1.recordset) if (row.photoUri) filePaths.push(row.photoUri);
      const rp2 = await r.query("IF OBJECT_ID('dbo.EquipmentReports','U') IS NOT NULL SELECT photoUri FROM EquipmentReports WHERE equipmentId = @id ELSE SELECT CAST(NULL AS NVARCHAR(500)) AS photoUri WHERE 1=0");
      for (const row of rp2.recordset) if (row.photoUri) filePaths.push(row.photoUri);

      await r.query("IF OBJECT_ID('dbo.EquipmentAssignments','U') IS NOT NULL DELETE FROM EquipmentAssignments WHERE equipmentId = @id");
      await r.query("IF OBJECT_ID('dbo.EquipmentReport','U') IS NOT NULL DELETE FROM EquipmentReport WHERE CAST(equipmentId AS NVARCHAR(50)) = CAST(@id AS NVARCHAR(50)) OR equipmentId = @code");
      await r.query("IF OBJECT_ID('dbo.EquipmentReports','U') IS NOT NULL DELETE FROM EquipmentReports WHERE equipmentId = @id");
      await r.query('DELETE FROM Equipment WHERE id = @id');
      await tx.commit();

      for (const rel of filePaths) {
        const abs = _safeRelToAbs(rel);
        if (!abs) continue;
        try { if (fs.existsSync(abs)) fs.unlinkSync(abs); } catch {}
      }
      return { ok: true };
    } catch (err) {
      try { await tx.rollback(); } catch {}
      throw err;
    }
  }

  async function assignEquipment(equipmentId, userId) {
    const p  = await getPool();
    const tx = new sql.Transaction(p);
    await tx.begin();
    try {
      const r = new sql.Request(tx);
      r.input('equipmentId', sql.Int, equipmentId);
      r.input('userId',      sql.Int, userId);

      const equipRes = await r.query('SELECT TOP 1 id, name FROM Equipment WHERE id = @equipmentId');
      const equip    = equipRes.recordset[0];
      if (!equip) { await tx.rollback(); return { notFound: true }; }

      const userRes = await r.query("SELECT TOP 1 id, fullName, role, isActive, status FROM Users WHERE id = @userId");
      const u       = userRes.recordset[0];
      if (!u || !u.isActive || u.status !== 'approved') { await tx.rollback(); return { invalidUser: true }; }
      if (u.role === 'admin') { await tx.rollback(); return { adminTarget: true }; }

      const activeAssign = await r.query("SELECT TOP 1 userId FROM EquipmentAssignments WHERE equipmentId = @equipmentId AND status = 'active'");
      if (activeAssign.recordset[0]) { await tx.rollback(); return { alreadyAssigned: true }; }

      await r.query(`UPDATE EquipmentAssignments SET status = 'inactive', returnedAt = SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00') WHERE equipmentId = @equipmentId AND status = 'active'`);
      await r.query(`INSERT INTO EquipmentAssignments (equipmentId, userId, assignedAt, status) VALUES (@equipmentId, @userId, SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00'), 'active')`);
      await r.query("UPDATE Equipment SET status = 'assigned' WHERE id = @equipmentId");
      r.input('msg', sql.NVarChar, `${equip.name}`);
      await r.query(`INSERT INTO Notifications (title, message, type, userId) VALUES (N'Bạn được cấp thiết bị', @msg, 'equipment_assign', @userId)`);

      const updatedRes  = await r.query(`SELECT e.*, c.name as categoryName, u.fullName as assignedToName FROM Equipment e LEFT JOIN EquipmentCategories c ON e.categoryId = c.id LEFT JOIN EquipmentAssignments ea ON e.id = ea.equipmentId AND ea.status = 'active' LEFT JOIN Users u ON ea.userId = u.id WHERE e.id = @equipmentId`);
      await tx.commit();
      return { ok: true, equipment: updatedRes.recordset[0] };
    } catch (err) {
      try { await tx.rollback(); } catch {}
      throw err;
    }
  }

  async function returnEquipment(equipmentId) {
    const p  = await getPool();
    const tx = new sql.Transaction(p);
    await tx.begin();
    try {
      const r = new sql.Request(tx);
      r.input('equipmentId', sql.Int, equipmentId);

      const equipRes = await r.query('SELECT TOP 1 id, name FROM Equipment WHERE id = @equipmentId');
      const equip    = equipRes.recordset[0];
      if (!equip) { await tx.rollback(); return { notFound: true }; }

      const activeRes = await r.query("SELECT TOP 1 userId FROM EquipmentAssignments WHERE equipmentId = @equipmentId AND status = 'active' ORDER BY assignedAt DESC");
      if (!activeRes.recordset[0]) { await tx.rollback(); return { notAssigned: true }; }

      const assignedUserId = activeRes.recordset[0].userId;
      await r.query("UPDATE EquipmentAssignments SET status = 'inactive', returnedAt = SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00') WHERE equipmentId = @equipmentId AND status = 'active'");
      await r.query("UPDATE Equipment SET status = 'available' WHERE id = @equipmentId");

      if (assignedUserId) {
        const rr = new sql.Request(tx);
        rr.input('userId', sql.Int,      assignedUserId);
        rr.input('msg',    sql.NVarChar, `${equip.name}`);
        await rr.query(`INSERT INTO Notifications (title, message, type, userId) VALUES (N'Thiết bị đã được thu hồi', @msg, 'equipment_return', @userId)`);
      }

      const updatedRes = await r.query(`SELECT e.*, c.name as categoryName, NULL as assignedToName FROM Equipment e LEFT JOIN EquipmentCategories c ON e.categoryId = c.id WHERE e.id = @equipmentId`);
      await tx.commit();
      return { ok: true, equipment: updatedRes.recordset[0], prevUserId: assignedUserId };
    } catch (err) {
      try { await tx.rollback(); } catch {}
      throw err;
    }
  }

  return { listInventory, createEquipment, updateEquipment, deleteEquipment, assignEquipment, returnEquipment };
};
