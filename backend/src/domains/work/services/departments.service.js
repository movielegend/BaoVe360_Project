'use strict';

module.exports = function createDepartmentsService({ getPool, sql }) {

  function departmentMemberWhere(userAlias = 'u', deptAlias = 'd') {
    return `${userAlias}.departmentId = ${deptAlias}.id`;
  }

  async function listDepartments(userId, role, opts = {}) {
    const pool = await getPool();
    const r = pool.request();
    let extraWhere = '';
    // opts.all = true → bỏ lọc phạm vi leader, trả về mọi phòng active
    // (dùng cho picker "phòng nhận" ở màn liên phòng — cần thấy tất cả phòng khác).
    if (role === 'leader' && !opts.all) {
      extraWhere = `AND EXISTS (
        SELECT 1 FROM Users me
        WHERE me.id = @uid AND me.isDeleted = 0 AND ${departmentMemberWhere('me', 'd')}
      )`;
      r.input('uid', sql.Int, userId);
    }
    const result = await r.query(`
      SELECT
        d.id, d.name, d.code, d.description, d.color, d.iconName,
        d.sortOrder, d.isActive, d.leaderId, d.createdAt, d.updatedAt,
        u.fullName AS leaderName, u.userCode AS leaderCode,
        (SELECT COUNT(*) FROM Users uu WHERE ${departmentMemberWhere('uu', 'd')} AND uu.isDeleted = 0 AND uu.isActive = 1) AS memberCount
      FROM Departments d
      LEFT JOIN Users u ON d.leaderId = u.id
      WHERE d.isActive = 1 ${extraWhere}
      ORDER BY ISNULL(d.sortOrder, 0), d.name
    `);
    return result.recordset;
  }

  async function createDepartment(data, createdBy) {
    const { name, code, description, color, iconName, leaderId, sortOrder } = data;
    if (!name || !String(name).trim()) return { badName: true };

    const pool = await getPool();
    const codeNorm = code ? String(code).trim().toUpperCase() : null;
    if (codeNorm) {
      const dup = await pool.request().input('code', sql.NVarChar, codeNorm)
        .query(`SELECT id FROM Departments WHERE code = @code AND isActive = 1`);
      if (dup.recordset.length > 0) return { dupCode: true };
    }

    const leaderIdVal = leaderId ? parseInt(leaderId) : null;
    if (leaderIdVal) {
      const lChk = await pool.request().input('lid', sql.Int, leaderIdVal)
        .query(`SELECT id FROM Users WHERE id = @lid AND role = 'leader' AND isDeleted = 0 AND isActive = 1`);
      if (!lChk.recordset[0]) return { badLeader: true };
    }

    const r = await pool.request()
      .input('name',        sql.NVarChar, String(name).trim())
      .input('code',        sql.NVarChar, codeNorm)
      .input('description', sql.NVarChar, description ? String(description).trim() : null)
      .input('color',       sql.NVarChar, color    ? String(color).trim()    : null)
      .input('iconName',    sql.NVarChar, iconName ? String(iconName).trim() : null)
      .input('leaderId',    sql.Int,      leaderIdVal)
      .input('sortOrder',   sql.Int,      sortOrder !== undefined ? parseInt(sortOrder) || 0 : 0)
      .input('createdBy',   sql.Int,      createdBy)
      .query(`
        INSERT INTO Departments (name, code, description, color, iconName, leaderId, sortOrder, isActive, createdBy, createdAt)
        OUTPUT INSERTED.*
        VALUES (@name, @code, @description, @color, @iconName, @leaderId, @sortOrder, 1, @createdBy, SYSDATETIME())
      `);
    return { ok: true, dept: r.recordset[0] };
  }

  async function getDepartmentById(deptId, userId, role) {
    const pool = await getPool();
    if (role === 'leader') {
      const myDept = await pool.request().input('uid', sql.Int, userId).input('deptId', sql.Int, deptId).query(`
        SELECT 1 AS ok
        FROM Users me
        JOIN Departments d ON d.id = @deptId
        WHERE me.id = @uid AND me.isDeleted = 0 AND ${departmentMemberWhere('me', 'd')}
      `);
      if (!myDept.recordset[0]) return { forbidden: true };
    }

    const [deptRes, membersRes] = await Promise.all([
      pool.request().input('id', sql.Int, deptId).query(`
        SELECT d.id, d.name, d.code, d.description, d.color, d.iconName,
          d.sortOrder, d.isActive, d.leaderId, d.createdAt, d.updatedAt, d.createdBy,
          u.fullName AS leaderName, u.userCode AS leaderCode, u.phone AS leaderPhone
        FROM Departments d LEFT JOIN Users u ON d.leaderId = u.id
        WHERE d.id = @id AND d.isActive = 1
      `),
      pool.request().input('deptId', sql.Int, deptId).query(`
        SELECT u.id, u.fullName, u.userCode, u.phone, u.role, u.avatar, u.isActive, u.status, u.departmentId
        FROM Users u
        JOIN Departments d ON d.id = @deptId
        WHERE ${departmentMemberWhere('u', 'd')} AND u.isDeleted = 0
        ORDER BY CASE u.role WHEN 'leader' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, u.fullName
      `),
    ]);

    if (!deptRes.recordset[0]) return { notFound: true };
    return { ok: true, dept: { ...deptRes.recordset[0], members: membersRes.recordset } };
  }

  async function updateDepartment(deptId, data) {
    const pool = await getPool();
    const exists = await pool.request().input('id', sql.Int, deptId)
      .query(`SELECT id FROM Departments WHERE id = @id AND isActive = 1`);
    if (!exists.recordset[0]) return { notFound: true };

    const { name, code, description, color, iconName, leaderId, sortOrder, isActive } = data;
    const setClauses = [];
    const r = pool.request().input('id', sql.Int, deptId);

    if (name !== undefined) { setClauses.push('name = @name'); r.input('name', sql.NVarChar, String(name).trim()); }
    if (code !== undefined) {
      const codeNorm = code ? String(code).trim().toUpperCase() : null;
      if (codeNorm) {
        const dup = await pool.request().input('code', sql.NVarChar, codeNorm).input('id', sql.Int, deptId)
          .query(`SELECT id FROM Departments WHERE code = @code AND id != @id AND isActive = 1`);
        if (dup.recordset.length > 0) return { dupCode: true };
      }
      setClauses.push('code = @code'); r.input('code', sql.NVarChar, codeNorm);
    }
    if (description !== undefined) { setClauses.push('description = @description'); r.input('description', sql.NVarChar, description ? String(description).trim() : null); }
    if (color !== undefined) { setClauses.push('color = @color'); r.input('color', sql.NVarChar, color || null); }
    if (iconName !== undefined) { setClauses.push('iconName = @iconName'); r.input('iconName', sql.NVarChar, iconName || null); }
    if (leaderId !== undefined) {
      const leaderIdVal = leaderId ? parseInt(leaderId) : null;
      if (leaderIdVal) {
        const lChk = await pool.request().input('lid', sql.Int, leaderIdVal)
          .query(`SELECT id FROM Users WHERE id = @lid AND role = 'leader' AND isDeleted = 0 AND isActive = 1`);
        if (!lChk.recordset[0]) return { badLeader: true };
      }
      setClauses.push('leaderId = @leaderId'); r.input('leaderId', sql.Int, leaderIdVal);
    }
    if (sortOrder !== undefined) { setClauses.push('sortOrder = @sortOrder'); r.input('sortOrder', sql.Int, parseInt(sortOrder) || 0); }
    if (isActive !== undefined) { setClauses.push('isActive = @isActive'); r.input('isActive', sql.Bit, isActive ? 1 : 0); }
    if (setClauses.length === 0) return { noChanges: true };

    setClauses.push('updatedAt = SYSDATETIME()');
    await r.query(`UPDATE Departments SET ${setClauses.join(', ')} WHERE id = @id`);
    return { ok: true };
  }

  async function deleteDepartment(deptId) {
    const pool = await getPool();
    const memberCheck = await pool.request().input('id', sql.Int, deptId).query(`
      SELECT COUNT(*) AS cnt
      FROM Users u
      JOIN Departments d ON d.id = @id
      WHERE ${departmentMemberWhere('u', 'd')} AND u.isDeleted = 0 AND u.isActive = 1
    `);
    if ((memberCheck.recordset[0]?.cnt || 0) > 0) return { hasMembers: true };
    await pool.request().input('id', sql.Int, deptId)
      .query(`UPDATE Departments SET isActive = 0, updatedAt = SYSDATETIME() WHERE id = @id`);
    return { ok: true };
  }

  async function listMembers(deptId, userId, role) {
    const pool = await getPool();
    if (role === 'leader') {
      const myDept = await pool.request().input('uid', sql.Int, userId).input('deptId', sql.Int, deptId).query(`
        SELECT 1 AS ok
        FROM Users me
        JOIN Departments d ON d.id = @deptId
        WHERE me.id = @uid AND me.isDeleted = 0 AND ${departmentMemberWhere('me', 'd')}
      `);
      if (!myDept.recordset[0]) return { forbidden: true };
    }
    const r = await pool.request().input('deptId', sql.Int, deptId).query(`
      SELECT u.id, u.fullName, u.userCode, u.phone, u.role, u.avatar, u.isActive, u.status, u.departmentId
      FROM Users u
      JOIN Departments d ON d.id = @deptId
      WHERE ${departmentMemberWhere('u', 'd')} AND u.isDeleted = 0
      ORDER BY CASE u.role WHEN 'leader' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, u.fullName
    `);
    return { ok: true, members: r.recordset };
  }

  async function addMember(deptId, userId) {
    const pool = await getPool();
    const deptChk = await pool.request().input('id', sql.Int, deptId)
      .query(`SELECT id FROM Departments WHERE id = @id AND isActive = 1`);
    if (!deptChk.recordset[0]) return { notFound: true };

    const userChk = await pool.request().input('uid', sql.Int, userId)
      .query(`SELECT id, fullName, departmentId FROM Users WHERE id = @uid AND isDeleted = 0 AND isActive = 1`);
    if (!userChk.recordset[0]) return { userNotFound: true };

    await pool.request().input('uid', sql.Int, userId).input('deptId', sql.Int, deptId)
      .query(`UPDATE Users SET departmentId = @deptId WHERE id = @uid`);
    return { ok: true, fullName: userChk.recordset[0].fullName };
  }

  async function removeMember(deptId, userId) {
    const pool = await getPool();
    const chk = await pool.request().input('uid', sql.Int, userId).input('deptId', sql.Int, deptId).query(`
      SELECT u.fullName
      FROM Users u
      JOIN Departments d ON d.id = @deptId
      WHERE u.id = @uid AND ${departmentMemberWhere('u', 'd')} AND u.isDeleted = 0
    `);
    if (!chk.recordset[0]) return { notFound: true };
    await pool.request().input('uid', sql.Int, userId)
      .query(`UPDATE Users SET departmentId = NULL WHERE id = @uid`);
    return { ok: true };
  }

  async function getDeptKpi(deptId, userId, role) {
    const pool = await getPool();
    if (role === 'leader') {
      const myDept = await pool.request().input('uid', sql.Int, userId).input('deptId', sql.Int, deptId).query(`
        SELECT 1 AS ok
        FROM Users me
        JOIN Departments d ON d.id = @deptId
        WHERE me.id = @uid AND me.isDeleted = 0 AND ${departmentMemberWhere('me', 'd')}
      `);
      if (!myDept.recordset[0]) return { forbidden: true };
    }

    const [taskStats, memberStats] = await Promise.all([
      pool.request().input('deptId', sql.Int, deptId).query(`
        SELECT COUNT(*) AS total,
          SUM(CASE WHEN status = 'COMPLETED' OR status = 'CLOSED' THEN 1 ELSE 0 END) AS completed,
          SUM(CASE WHEN status = 'CANCELLED' THEN 1 ELSE 0 END) AS cancelled,
          SUM(CASE WHEN status NOT IN ('COMPLETED','CLOSED','CANCELLED') AND deadline < SYSDATETIME() THEN 1 ELSE 0 END) AS overdue,
          SUM(CASE WHEN status IN ('PROCESSING','PAUSED','WAITING_REVIEW','REWORK') THEN 1 ELSE 0 END) AS inProgress,
          CAST(AVG(CAST(reviewScore AS FLOAT)) AS DECIMAL(4,2)) AS avgScore
        FROM WorkItems WHERE departmentId = @deptId AND isDeleted = 0
      `).catch(() => ({ recordset: [{ total: 0, completed: 0, cancelled: 0, overdue: 0, inProgress: 0, avgScore: null }] })),
      pool.request().input('deptId', sql.Int, deptId).query(`
        SELECT COUNT(*) AS memberCount,
          SUM(CASE WHEN u.role = 'leader' THEN 1 ELSE 0 END) AS leaderCount,
          SUM(CASE WHEN u.role = 'employee' THEN 1 ELSE 0 END) AS employeeCount
        FROM Users u
        JOIN Departments d ON d.id = @deptId
        WHERE ${departmentMemberWhere('u', 'd')} AND u.isDeleted = 0 AND u.isActive = 1
      `),
    ]);

    const stats = taskStats.recordset[0] || {};
    const members = memberStats.recordset[0] || {};
    const total = stats.total || 0;
    const completionRate = total > 0 ? Math.round(((stats.completed || 0) / total) * 100) : 0;
    return { ok: true, kpi: { ...stats, ...members, completionRate } };
  }

  return { listDepartments, createDepartment, getDepartmentById, updateDepartment, deleteDepartment, listMembers, addMember, removeMember, getDeptKpi };
};
