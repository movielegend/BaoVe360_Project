'use strict';
const { vnTodayKey } = require('../utils/time.utils');

module.exports = function createScheduleService({ getPool, sql }) {
  async function getSchedule(userId) {
    const pool  = await getPool();
    const today = vnTodayKey();
    const r     = await pool.request()
      .input('userId', sql.Int,  userId)
      .input('today',  sql.Date, today)
      .query(`SELECT s.*, t.targetCode as targetCode, t.name as targetName, t.address as targetAddress,
                     t.latitude as targetLat, t.longitude as targetLng, t.radiusMeters as targetRadius
              FROM Shifts s
              LEFT JOIN Targets t ON s.targetId = t.id
              WHERE s.userId = @userId AND s.shiftDate >= @today
              ORDER BY s.shiftDate ASC, s.startTime ASC`);
    return r.recordset;
  }

  async function createRequest({ userId, requestType, title, description, requestDate }) {
    const pool = await getPool();
    const userResult  = await pool.request().input('userId', sql.Int, userId)
      .query('SELECT fullName, userCode, departmentId FROM Users WHERE id = @userId');
    const currentUser = userResult.recordset[0];

    const tx = new sql.Transaction(pool);
    await tx.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
    let newRequest;
    try {
      const dupCheck = await tx.request()
        .input('userId',      sql.Int,      userId)
        .input('requestType', sql.NVarChar, requestType)
        .input('requestDate', sql.Date,     requestDate)
        .query(`SELECT TOP 1 1 AS found FROM Requests WHERE userId = @userId AND requestType = @requestType AND requestDate = @requestDate AND status = 'pending'`);
      if (dupCheck.recordset[0]) {
        await tx.rollback();
        return { duplicate: true, requestType };
      }
      const insertResult = await tx.request()
        .input('userId',      sql.Int,      userId)
        .input('type',        sql.NVarChar, requestType)
        .input('title',       sql.NVarChar, title)
        .input('description', sql.NVarChar, description)
        .input('date',        sql.Date,     requestDate)
        .input('status',      sql.NVarChar, 'pending')
        .query(`INSERT INTO Requests (userId, requestType, title, description, requestDate, status)
                OUTPUT INSERTED.*
                VALUES (@userId, @type, @title, @description, @date, @status)`);
      newRequest = insertResult.recordset[0];
      await tx.commit();
    } catch (txErr) {
      await tx.rollback();
      throw txErr;
    }

    const managersResult = await pool.request()
      .input('departmentId', sql.Int, currentUser?.departmentId || null)
      .query(`SELECT id FROM Users WHERE isActive = 1 AND (
        role = 'admin' OR (role = 'leader' AND departmentId = @departmentId)
      )`);

    const managerNotifs = [];
    for (const mgr of managersResult.recordset) {
      const notifInsert = await pool.request()
        .input('title',  sql.NVarChar, `Yêu cầu mới: ${title}`)
        .input('msg',    sql.NVarChar, `${currentUser?.fullName || currentUser?.userCode || 'Nhân viên'} đã gửi yêu cầu`)
        .input('type',   sql.NVarChar, 'request')
        .input('userId', sql.Int,      mgr.id)
        .query(`INSERT INTO Notifications (title, message, type, userId, isRead) VALUES (@title, @msg, @type, @userId, 0);
                SELECT SCOPE_IDENTITY() as id;`);
      const notifId     = notifInsert.recordset[0]?.id;
      const notifResult = await pool.request().input('notifId', sql.Int, notifId)
        .query('SELECT * FROM Notifications WHERE id = @notifId');
      if (notifResult.recordset[0]) managerNotifs.push(notifResult.recordset[0]);
    }

    return { newRequest, managerNotifs };
  }

  async function getRequests(userId, role, statusFilter) {
    const pool = await getPool();
    const isManager = role === 'admin' || role === 'leader';

    if (isManager) {
      let query   = `SELECT r.*, u.fullName, u.userCode, u.departmentId, d.name AS departmentName
        FROM Requests r
        JOIN Users u ON r.userId = u.id
        LEFT JOIN Departments d ON u.departmentId = d.id
        WHERE 1=1`;
      const request = pool.request();
      if (role === 'leader') {
        const me = await pool.request().input('id', sql.Int, userId).query('SELECT departmentId FROM Users WHERE id = @id');
        const departmentId = me.recordset[0]?.departmentId || -1;
        query += ' AND u.departmentId = @departmentId';
        request.input('departmentId', sql.Int, departmentId);
        query += " AND u.role = 'employee'";
      }
      if (statusFilter) { query += ' AND r.status = @status'; request.input('status', sql.NVarChar, statusFilter); }
      query += ' ORDER BY r.createdAt DESC';
      const result = await request.query(query);
      return result.recordset;
    }

    const result = await pool.request().input('userId', sql.Int, userId)
      .query(`SELECT * FROM Requests WHERE userId = @userId ORDER BY createdAt DESC`);
    return result.recordset;
  }

  async function updateRequestStatus({ id, status, approvedById, role }) {
    const pool = await getPool();
    if (!['approved', 'rejected'].includes(status)) return { invalidStatus: true };

    let leaderDepartmentId = null;
    if (role === 'leader') {
      const me = await pool.request().input('id', sql.Int, approvedById).query('SELECT departmentId FROM Users WHERE id = @id');
      leaderDepartmentId = me.recordset[0]?.departmentId || null;
    }

    const tx = new sql.Transaction(pool);
    await tx.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
    let row, updatedRow;
    try {
      const reqRow = await tx.request().input('id', sql.Int, id)
        .query('SELECT r.*, u.departmentId, u.fullName FROM Requests r JOIN Users u ON r.userId = u.id WHERE r.id = @id');
      row = reqRow.recordset[0];
      if (!row) { await tx.rollback(); return { notFound: true }; }
      if (row.status !== 'pending') { await tx.rollback(); return { alreadyProcessed: true, status: row.status }; }
      if (role === 'leader' && (!leaderDepartmentId || row.departmentId !== leaderDepartmentId)) { await tx.rollback(); return { forbidden: true }; }

      const updateResult = await tx.request()
        .input('id',         sql.Int,      id)
        .input('status',     sql.NVarChar, status)
        .input('approvedBy', sql.Int,      approvedById)
        .query(`UPDATE Requests SET status = @status, approvedBy = @approvedBy,
                approvedAt = SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00')
                OUTPUT INSERTED.* WHERE id = @id`);
      updatedRow = updateResult.recordset[0];
      await tx.commit();
    } catch (txErr) {
      await tx.rollback();
      throw txErr;
    }

    const notifInsert = await pool.request()
      .input('title',  sql.NVarChar, status === 'approved' ? 'Yêu cầu đã được duyệt' : 'Yêu cầu bị từ chối')
      .input('msg',    sql.NVarChar, `${row.title || 'Yêu cầu'} của bạn đã ${status === 'approved' ? 'được duyệt' : 'bị từ chối'}`)
      .input('type',   sql.NVarChar, 'request')
      .input('userId', sql.Int,      row.userId)
      .query(`INSERT INTO Notifications (title, message, type, userId, isRead) VALUES (@title, @msg, @type, @userId, 0);
              SELECT SCOPE_IDENTITY() as id;`);
    const notifId     = notifInsert.recordset[0]?.id;
    const notifResult = await pool.request().input('notifId', sql.Int, notifId)
      .query('SELECT * FROM Notifications WHERE id = @notifId');
    const notif = notifResult.recordset[0] || null;

    return { ok: true, updatedRow, notif };
  }

  return { getSchedule, createRequest, getRequests, updateRequestStatus };
};
