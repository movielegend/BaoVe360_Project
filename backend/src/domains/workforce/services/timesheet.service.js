'use strict';
const logger = require('../../../../utils/logger');
const { computeDailyAttendance, vnMidnightUtc } = require('./attendanceCalc.service');

function parseMonthYear(s) {
  if (!s || typeof s !== 'string') return null;
  const parts = s.split('/');
  if (parts.length !== 2) return null;
  const month = parseInt(parts[0], 10);
  const year  = parseInt(parts[1], 10);
  if (!month || !year || month < 1 || month > 12) return null;
  return { month, year };
}

function monthRange(my) {
  const nextMonth = my.month === 12 ? { year: my.year + 1, month: 1 } : { year: my.year, month: my.month + 1 };
  return {
    startDate: `${my.year}-${String(my.month).padStart(2, '0')}-01`,
    endDate:   `${nextMonth.year}-${String(nextMonth.month).padStart(2, '0')}-01`,
    formattedMonthYear: `${String(my.month).padStart(2, '0')}/${my.year}`,
  };
}

module.exports = function createTimesheetService({ getPool, sql, broadcastNotification }) {

  async function notifyUser(pool, toUserId, title, message, notifType, refId) {
    if (!broadcastNotification) return;
    try {
      const r = await pool.request()
        .input('uid',   sql.Int,      toUserId)
        .input('title', sql.NVarChar, title)
        .input('msg',   sql.NVarChar, message)
        .input('type',  sql.NVarChar, notifType)
        .input('refId', sql.Int,      refId)
        .query(`
          INSERT INTO Notifications (userId, title, message, type, isRead, relatedId, relatedType, createdAt)
          OUTPUT INSERTED.*
          VALUES (@uid, @title, @msg, @type, 0, @refId, 'timesheet', SYSDATETIME())
        `);
      broadcastNotification(r.recordset[0]);
    } catch (e) {
      logger.warn({ tag: '[TIMESHEET]', msg: 'notifyUser error', err: e });
    }
  }

  async function callerDepartmentId(pool, callerId) {
    const r = await pool.request().input('cid', sql.Int, callerId)
      .query(`SELECT TOP 1 departmentId FROM Users WHERE id = @cid AND isDeleted = 0`);
    return r.recordset[0]?.departmentId ?? null;
  }

  async function sameDepartment(pool, callerId, targetUserId) {
    const r = await pool.request().input('cid', sql.Int, callerId).input('tid', sql.Int, targetUserId)
      .query(`
        SELECT 1 AS ok FROM Users a JOIN Users b ON a.departmentId = b.departmentId
        WHERE a.id = @cid AND b.id = @tid AND a.isDeleted = 0 AND b.isDeleted = 0
      `);
    return !!r.recordset[0];
  }

  // ── Generate: (re)compute draft rows from CheckIns/Shifts for a month ─────────
  // Never touches rows already status='locked' — safe to re-run.

  async function generate(monthYear, { role, callerId }) {
    const my = parseMonthYear(monthYear);
    if (!my) return { invalidMonth: true };
    const pool = await getPool();
    const { startDate, endDate, formattedMonthYear } = monthRange(my);

    const usersReq = pool.request();
    let deptFilter = '';
    if (role === 'leader') {
      const deptId = await callerDepartmentId(pool, callerId);
      if (!deptId) return { ok: true, generated: 0, monthYear: formattedMonthYear };
      deptFilter = 'AND departmentId = @deptId';
      usersReq.input('deptId', sql.Int, deptId);
    }
    const usersRes = await usersReq.query(`
      SELECT id FROM Users
      WHERE (role = 'employee' OR role = 'leader') AND status = 'approved' AND isActive = 1 AND isDeleted = 0 ${deptFilter}
    `);

    const startUtc       = vnMidnightUtc(my.year, my.month, 1);
    const nextMonth       = my.month === 12 ? { year: my.year + 1, month: 1 } : { year: my.year, month: my.month + 1 };
    const endUtc          = vnMidnightUtc(nextMonth.year, nextMonth.month, 1);
    const endUtcPlus1Day  = new Date(endUtc.getTime() + 24 * 60 * 60 * 1000);

    let generated = 0;
    for (const u of usersRes.recordset) {
      const userId = u.id;

      const shiftsRes = await pool.request()
        .input('userId', sql.Int, userId).input('startD', sql.Date, startDate).input('endD', sql.Date, endDate)
        .query(`SELECT shiftDate, startTime, endTime, targetId FROM Shifts WHERE userId = @userId AND shiftDate >= @startD AND shiftDate < @endD ORDER BY shiftDate ASC`);

      const checkinsRes = await pool.request()
        .input('userId', sql.Int, userId).input('startUtc', sql.DateTime2, startUtc).input('endUtc', sql.DateTime2, endUtcPlus1Day)
        .query(`SELECT targetId, checkType, checkTime FROM CheckIns WHERE userId = @userId AND isDeleted = 0 AND faceVerified = 1 AND checkTime >= @startUtc AND checkTime < @endUtc ORDER BY checkTime ASC`);

      const checkins = checkinsRes.recordset.map((c) => ({ ...c, checkTime: new Date(c.checkTime) }));
      const dailyRows = computeDailyAttendance({ checkins, shifts: shiftsRes.recordset });

      for (const row of dailyRows) {
        await pool.request()
          .input('userId',       sql.Int, userId)
          .input('workDate',     sql.Date, row.workDate)
          .input('totalMinutes', sql.Int, row.totalMinutes)
          .input('otMinutes',    sql.Int, row.otMinutes)
          .input('nightMinutes', sql.Int, row.nightMinutes)
          .input('lateMinutes',  sql.Int, row.lateMinutes)
          .input('earlyMinutes', sql.Int, row.earlyMinutes)
          .input('by',           sql.Int, callerId)
          .query(`
            MERGE Timesheets AS tgt
            USING (SELECT @userId AS userId, @workDate AS workDate) AS src
              ON tgt.userId = src.userId AND tgt.workDate = src.workDate
            WHEN MATCHED AND tgt.status <> 'locked' THEN
              UPDATE SET totalMinutes = @totalMinutes, otMinutes = @otMinutes, nightMinutes = @nightMinutes,
                         lateMinutes = @lateMinutes, earlyMinutes = @earlyMinutes,
                         status = 'draft', approvedBy = NULL, approvedAt = NULL,
                         updatedAt = SYSDATETIME(), updatedBy = @by
            WHEN NOT MATCHED THEN
              INSERT (userId, workDate, totalMinutes, otMinutes, nightMinutes, lateMinutes, earlyMinutes, status, createdAt)
              VALUES (@userId, @workDate, @totalMinutes, @otMinutes, @nightMinutes, @lateMinutes, @earlyMinutes, 'draft', SYSDATETIME());
          `);
        generated++;
      }
    }

    return { ok: true, generated, monthYear: formattedMonthYear };
  }

  // ── Summary list: 1 row per user for the month ─────────────────────────────────

  async function listSummary({ role, callerId, monthYear, departmentId }) {
    const my = parseMonthYear(monthYear);
    if (!my) return { invalidMonth: true };
    const pool = await getPool();
    const { startDate, endDate, formattedMonthYear } = monthRange(my);

    const req = pool.request().input('startD', sql.Date, startDate).input('endD', sql.Date, endDate);
    const conditions = ['t.workDate >= @startD', 't.workDate < @endD'];

    if (role === 'employee') {
      conditions.push('u.id = @callerId');
      req.input('callerId', sql.Int, callerId);
    } else if (role === 'leader') {
      conditions.push('u.departmentId = (SELECT TOP 1 departmentId FROM Users WHERE id = @callerId AND isDeleted = 0)');
      req.input('callerId', sql.Int, callerId);
    } else if (departmentId) {
      conditions.push('u.departmentId = @deptId');
      req.input('deptId', sql.Int, parseInt(departmentId, 10));
    }

    const result = await req.query(`
      SELECT u.id AS userId, u.fullName, u.userCode, u.departmentId, d.name AS departmentName,
        COUNT(*) AS dayCount,
        SUM(CASE WHEN t.status = 'locked'   THEN 1 ELSE 0 END) AS lockedCount,
        SUM(CASE WHEN t.status = 'approved' THEN 1 ELSE 0 END) AS approvedCount,
        SUM(CASE WHEN t.status = 'draft'    THEN 1 ELSE 0 END) AS draftCount,
        SUM(COALESCE(t.adjustedMinutes, t.totalMinutes)) AS totalMinutes
      FROM Timesheets t
      JOIN Users u ON t.userId = u.id
      LEFT JOIN Departments d ON u.departmentId = d.id
      WHERE ${conditions.join(' AND ')}
      GROUP BY u.id, u.fullName, u.userCode, u.departmentId, d.name
      ORDER BY u.fullName
    `);

    return { ok: true, monthYear: formattedMonthYear, rows: result.recordset };
  }

  // ── Per-day breakdown for one user/month ────────────────────────────────────────

  async function getUserMonth(targetUserId, monthYear, { role, callerId }) {
    const my = parseMonthYear(monthYear);
    if (!my) return { invalidMonth: true };
    const pool = await getPool();

    if (role === 'employee' && callerId !== targetUserId) return { forbidden: true };
    if (role === 'leader' && !(await sameDepartment(pool, callerId, targetUserId))) return { forbidden: true };

    const { startDate, endDate, formattedMonthYear } = monthRange(my);
    const result = await pool.request()
      .input('userId', sql.Int, targetUserId).input('startD', sql.Date, startDate).input('endD', sql.Date, endDate)
      .query(`
        SELECT id, workDate, totalMinutes, otMinutes, nightMinutes, lateMinutes, earlyMinutes,
               adjustedMinutes, adjustmentReason, status, approvedBy, approvedAt, lockedBy, lockedAt
        FROM Timesheets
        WHERE userId = @userId AND workDate >= @startD AND workDate < @endD
        ORDER BY workDate ASC
      `);

    return { ok: true, monthYear: formattedMonthYear, rows: result.recordset };
  }

  // ── Adjust (leader/admin correction of a single day) ────────────────────────────

  async function adjust(id, { adjustedMinutes, reason, by, role, callerId }) {
    const pool = await getPool();
    const cur = await pool.request().input('id', sql.Int, id).query(`SELECT id, userId, status FROM Timesheets WHERE id = @id`);
    if (!cur.recordset[0]) return { notFound: true };
    if (cur.recordset[0].status === 'locked') return { locked: true };
    if (role === 'leader' && !(await sameDepartment(pool, callerId, cur.recordset[0].userId))) return { forbidden: true };

    await pool.request()
      .input('id', sql.Int, id).input('adj', sql.Int, adjustedMinutes)
      .input('reason', sql.NVarChar, reason).input('by', sql.Int, by)
      .query(`UPDATE Timesheets SET adjustedMinutes = @adj, adjustmentReason = @reason, updatedAt = SYSDATETIME(), updatedBy = @by WHERE id = @id`);

    await notifyUser(pool, cur.recordset[0].userId, 'Chấm công được điều chỉnh',
      'Leader/Admin đã điều chỉnh số phút công của bạn trong bảng chấm công, vui lòng kiểm tra.', 'timesheet_adjusted', id);

    return { ok: true };
  }

  // ── Approve: leader/admin marks a user's whole month reviewed ───────────────────

  async function approve({ userId, monthYear, by, role, callerId }) {
    const my = parseMonthYear(monthYear);
    if (!my) return { invalidMonth: true };
    const pool = await getPool();
    if (role === 'leader' && !(await sameDepartment(pool, callerId, userId))) return { forbidden: true };

    const { startDate, endDate } = monthRange(my);
    const result = await pool.request()
      .input('userId', sql.Int, userId).input('startD', sql.Date, startDate).input('endD', sql.Date, endDate).input('by', sql.Int, by)
      .query(`
        UPDATE Timesheets SET status = 'approved', approvedBy = @by, approvedAt = SYSDATETIME(), updatedAt = SYSDATETIME(), updatedBy = @by
        OUTPUT INSERTED.id
        WHERE userId = @userId AND workDate >= @startD AND workDate < @endD AND status = 'draft'
      `);

    if (result.recordset.length === 0) return { noDraftRows: true };
    return { ok: true, count: result.recordset.length };
  }

  // ── Lock (admin only, route-gated): freezes approved rows for payroll ───────────

  async function lock({ monthYear, userId, by }) {
    const my = parseMonthYear(monthYear);
    if (!my) return { invalidMonth: true };
    const pool = await getPool();
    const { startDate, endDate } = monthRange(my);

    const req = pool.request().input('startD', sql.Date, startDate).input('endD', sql.Date, endDate).input('by', sql.Int, by);
    let userFilter = '';
    if (userId) { userFilter = 'AND userId = @userId'; req.input('userId', sql.Int, userId); }

    const result = await req.query(`
      UPDATE Timesheets SET status = 'locked', lockedBy = @by, lockedAt = SYSDATETIME(), updatedAt = SYSDATETIME(), updatedBy = @by
      OUTPUT INSERTED.id
      WHERE workDate >= @startD AND workDate < @endD AND status = 'approved' ${userFilter}
    `);

    if (result.recordset.length === 0) return { noApprovedRows: true };
    return { ok: true, count: result.recordset.length };
  }

  // ── Unlock (admin only, escape hatch): refused once Payroll is paid ─────────────

  async function unlock({ monthYear, userId, by }) {
    const my = parseMonthYear(monthYear);
    if (!my) return { invalidMonth: true };
    const pool = await getPool();
    const { startDate, endDate, formattedMonthYear } = monthRange(my);

    const paidCheck = await pool.request().input('userId', sql.Int, userId).input('my', sql.NVarChar, formattedMonthYear)
      .query(`SELECT COUNT(*) AS cnt FROM Payroll WHERE userId = @userId AND monthYear = @my AND status = 'paid'`);
    if ((paidCheck.recordset[0]?.cnt || 0) > 0) return { alreadyPaid: true };

    const result = await pool.request()
      .input('userId', sql.Int, userId).input('startD', sql.Date, startDate).input('endD', sql.Date, endDate).input('by', sql.Int, by)
      .query(`
        UPDATE Timesheets SET status = 'approved', lockedBy = NULL, lockedAt = NULL, updatedAt = SYSDATETIME(), updatedBy = @by
        OUTPUT INSERTED.id
        WHERE userId = @userId AND workDate >= @startD AND workDate < @endD AND status = 'locked'
      `);

    return { ok: true, count: result.recordset.length };
  }

  return { generate, listSummary, getUserMonth, adjust, approve, lock, unlock };
};
