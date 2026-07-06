'use strict';

function timeToMinutes(timeStr) {
  if (!timeStr) return 0;
  const [hours, minutes] = timeStr.split(':').map(Number);
  return hours * 60 + minutes;
}

function checkTimeOverlap(existingShifts, newStartTime, newEndTime, newDate, excludeShiftId = null) {
  const newStart     = timeToMinutes(newStartTime);
  const newEnd       = timeToMinutes(newEndTime);
  const isNightShift = newEnd <= newStart;

  for (const shift of existingShifts) {
    if (excludeShiftId && shift.id === excludeShiftId) continue;
    if (shift.shiftDate !== newDate) continue;

    const existingStart   = timeToMinutes(shift.startTime);
    const existingEnd     = timeToMinutes(shift.endTime);
    const existingIsNight = existingEnd <= existingStart;

    let overlaps = false;
    if (!isNightShift && !existingIsNight) {
      overlaps = !(newEnd <= existingStart || newStart >= existingEnd);
    } else if (isNightShift && !existingIsNight) {
      overlaps = !(24 * 60 <= existingStart || newStart >= existingEnd);
    } else if (!isNightShift && existingIsNight) {
      overlaps = !(newEnd <= 0 || 0 >= existingEnd);
    } else {
      overlaps = true;
    }

    if (overlaps) {
      return {
        valid: false,
        reason: 'overlap',
        message: `Ca làm mới trùng lặp thời gian với ca "${shift.name}" (${shift.startTime} - ${shift.endTime})`,
        conflictingShift: shift,
      };
    }
  }
  return { valid: true };
}

function checkRestTime(existingShifts, newStartTime, newDate, restHours = 8) {
  const restMinutes = restHours * 60;
  function dateToMinutes(dateStr) {
    const [year, month, day] = dateStr.split('-').map(Number);
    return new Date(year, month - 1, day).getTime() / (1000 * 60);
  }
  const newStartMinutes = dateToMinutes(newDate) + timeToMinutes(newStartTime);
  for (const shift of existingShifts) {
    const shiftDateMinutes = dateToMinutes(shift.shiftDate);
    const shiftEndMinutes  = shiftDateMinutes + timeToMinutes(shift.endTime);
    const actualEndMinutes = shift.endTime <= shift.startTime ? shiftEndMinutes + 24 * 60 : shiftEndMinutes;
    const timeBetween      = newStartMinutes - actualEndMinutes;
    if (timeBetween > 0 && timeBetween < restMinutes) {
      const hoursAvailable = Math.round((timeBetween / 60) * 10) / 10;
      return {
        valid: false,
        reason: 'insufficient_rest',
        message: `Thời gian nghỉ giữa ca "${shift.name}" và ca mới chỉ là ${hoursAvailable} tiếng (yêu cầu ${restHours} tiếng)`,
        restTimeNeeded: restHours,
        restTimeAvailable: hoursAvailable,
        previousShift: shift,
      };
    }
  }
  return { valid: true };
}

function formatTime(timeStr) {
  if (!timeStr) return null;
  const parts = timeStr.split(':');
  return parts.length >= 2 ? `${parts[0]}:${parts[1]}` : timeStr;
}

module.exports = function createAdminShiftsService({ getPool, sql }) {
  async function getShifts({ date, targetId, monthYear }) {
    const pool    = await getPool();
    let query     = `SELECT s.*, u.fullName, u.userCode, t.name as targetName
                     FROM Shifts s
                     LEFT JOIN Users u ON s.userId = u.id
                     LEFT JOIN Targets t ON s.targetId = t.id
                     WHERE 1=1`;
    const request = pool.request();
    if (date) {
      query += ` AND s.shiftDate = @date`;
      request.input('date', sql.Date, date);
    } else if (monthYear) {
      const [month, year] = String(monthYear).split('/');
      const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
      const endDate   = `${year}-${String(parseInt(month, 10) + 1).padStart(2, '0')}-01`;
      query += ` AND s.shiftDate >= @startDate AND s.shiftDate < @endDate`;
      request.input('startDate', sql.Date, startDate).input('endDate', sql.Date, endDate);
    }
    if (targetId) {
      query += ` AND s.targetId = @targetId`;
      request.input('targetId', sql.Int, targetId);
    }
    query += ` ORDER BY s.shiftDate DESC, s.startTime`;
    const result = await request.query(query);
    return result.recordset;
  }

  async function createShifts({ name, startTime, endTime, isNightShift, isOvertime, targetId, userId, shiftDate, shiftDates, status, skipWarnings }) {
    const pool              = await getPool();
    const formattedStart    = formatTime(startTime);
    const formattedEnd      = formatTime(endTime);
    const datesToProcess    = shiftDates && Array.isArray(shiftDates) ? shiftDates : [shiftDate];
    let allExistingShifts   = [];

    if (userId) {
      const allShiftsRes = await pool.request().input('userId', sql.Int, userId)
        .query('SELECT * FROM Shifts WHERE userId = @userId ORDER BY shiftDate, startTime');
      allExistingShifts = allShiftsRes.recordset;
    }

    const createdShifts = [];
    const warnings      = [];
    const errors        = [];
    const userNotifs    = [];

    for (const currentDate of datesToProcess) {
      if (userId) {
        const overlapCheck = checkTimeOverlap(allExistingShifts, formattedStart, formattedEnd, currentDate);
        if (!overlapCheck.valid) { errors.push({ date: currentDate, message: overlapCheck.message }); continue; }

        const restCheck = checkRestTime(allExistingShifts, formattedStart, currentDate, 8);
        if (!restCheck.valid && !skipWarnings) warnings.push({ date: currentDate, message: restCheck.message });
      }

      const codeResult = await pool.request().query('SELECT COUNT(*) as cnt FROM Shifts');
      const count      = codeResult.recordset[0].cnt;
      const shiftCode  = `CA${String(count + 1 + createdShifts.length).padStart(3, '0')}`;

      await pool.request()
        .input('code',      sql.NVarChar, shiftCode)
        .input('name',      sql.NVarChar, name)
        .input('startTime', sql.NVarChar, formattedStart)
        .input('endTime',   sql.NVarChar, formattedEnd)
        .input('isNight',   sql.Bit,      isNightShift || 0)
        .input('isOT',      sql.Bit,      isOvertime   || 0)
        .input('targetId',  sql.Int,      targetId  || null)
        .input('userId',    sql.Int,      userId    || null)
        .input('shiftDate', sql.Date,     currentDate)
        .input('status',    sql.NVarChar, status === 'confirmed' ? 'confirmed' : 'scheduled')
        .query(`INSERT INTO Shifts (shiftCode, name, startTime, endTime, isNightShift, isOvertime, targetId, userId, shiftDate, status)
                VALUES (@code, @name, CAST(@startTime AS TIME), CAST(@endTime AS TIME), @isNight, @isOT, @targetId, @userId, @shiftDate, @status)`);

      const shiftResult = await pool.request().input('code', sql.NVarChar, shiftCode)
        .query(`SELECT s.*, u.fullName, u.userCode, t.name as targetName
                FROM Shifts s LEFT JOIN Users u ON s.userId = u.id LEFT JOIN Targets t ON s.targetId = t.id
                WHERE s.shiftCode = @code`);
      const newShift = shiftResult.recordset[0];
      if (newShift) {
        createdShifts.push(newShift);
        allExistingShifts.push(newShift);
      }

      if (userId) {
        const notifInsert = await pool.request()
          .input('title',  sql.NVarChar, 'Ca làm mới')
          .input('msg',    sql.NVarChar, `Bạn được phân ca ${name} vào ngày ${currentDate}`)
          .input('type',   sql.NVarChar, 'shift')
          .input('userId', sql.Int,      userId)
          .query(`INSERT INTO Notifications (title, message, type, userId, isRead) VALUES (@title, @msg, @type, @userId, 0);
                  SELECT SCOPE_IDENTITY() as id;`);
        const notifId = notifInsert.recordset[0]?.id;
        if (notifId) {
          const notifRow = await pool.request().input('notifId', sql.Int, notifId)
            .query('SELECT * FROM Notifications WHERE id = @notifId');
          if (notifRow.recordset[0]) userNotifs.push(notifRow.recordset[0]);
        }
      }
    }

    return { createdShifts, warnings, errors, userNotifs };
  }

  async function updateShift(id, { name, startTime, endTime, isNightShift, isOvertime, targetId, userId, shiftDate, status, skipWarnings }) {
    const pool = await getPool();
    const oldShiftRes = await pool.request().input('id', sql.Int, id).query('SELECT * FROM Shifts WHERE id = @id');
    const oldShift    = oldShiftRes.recordset[0];
    if (!oldShift) return { notFound: true };

    const formattedStart = startTime ? formatTime(startTime) : oldShift.startTime;
    const formattedEnd   = endTime   ? formatTime(endTime)   : oldShift.endTime;
    const finalUserId    = userId    !== undefined ? userId    : oldShift.userId;
    const finalDate      = shiftDate || oldShift.shiftDate;

    if (finalUserId) {
      const allShiftsRes = await pool.request().input('userId', sql.Int, finalUserId)
        .query('SELECT * FROM Shifts WHERE userId = @userId ORDER BY shiftDate, startTime');
      const overlapCheck = checkTimeOverlap(allShiftsRes.recordset, formattedStart, formattedEnd, finalDate, id);
      if (!overlapCheck.valid) {
        return { overlapError: true, message: overlapCheck.message, reason: overlapCheck.reason, conflictingShift: overlapCheck.conflictingShift };
      }
    }

    await pool.request()
      .input('id',        sql.Int,      id)
      .input('name',      sql.NVarChar, name      || null)
      .input('startTime', sql.NVarChar, formattedStart)
      .input('endTime',   sql.NVarChar, formattedEnd)
      .input('isNight',   sql.Bit,      isNightShift !== undefined ? isNightShift : null)
      .input('isOT',      sql.Bit,      isOvertime   !== undefined ? isOvertime   : null)
      .input('targetId',  sql.Int,      targetId  || null)
      .input('userId',    sql.Int,      userId    !== undefined ? userId : null)
      .input('shiftDate', sql.Date,     shiftDate || null)
      .input('status',    sql.NVarChar, status    || null)
      .query(`UPDATE Shifts
              SET name         = ISNULL(@name, name),
                  startTime    = ISNULL(CAST(@startTime AS TIME), startTime),
                  endTime      = ISNULL(CAST(@endTime AS TIME), endTime),
                  isNightShift = ISNULL(@isNight, isNightShift),
                  isOvertime   = ISNULL(@isOT, isOvertime),
                  targetId     = ISNULL(@targetId, targetId),
                  userId       = ISNULL(@userId, userId),
                  shiftDate    = ISNULL(@shiftDate, shiftDate),
                  status       = ISNULL(@status, status)
              WHERE id = @id`);

    const updatedRes = await pool.request().input('id', sql.Int, id)
      .query(`SELECT s.*, u.fullName, u.userCode, t.name as targetName
              FROM Shifts s LEFT JOIN Users u ON s.userId = u.id LEFT JOIN Targets t ON s.targetId = t.id
              WHERE s.id = @id`);
    return { ok: true, updatedShift: updatedRes.recordset[0] || null };
  }

  async function deleteShift(id) {
    const pool  = await getPool();
    const check = await pool.request().input('id', sql.Int, id).query('SELECT TOP 1 id FROM Shifts WHERE id = @id');
    if (!check.recordset[0]) return { notFound: true };
    await pool.request().input('id', sql.Int, id).query('DELETE FROM Shifts WHERE id = @id');
    return { ok: true };
  }

  async function deleteUserMonthShifts(userId, monthYear) {
    const pool      = await getPool();
    const [month, year] = String(monthYear).split('/');
    const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
    const endDate   = `${year}-${String(parseInt(month, 10) + 1).padStart(2, '0')}-01`;
    const monthKey  = `${String(month).padStart(2, '0')}/${year}`;

    const paidCheck = await pool.request()
      .input('userId', sql.Int,      parseInt(userId, 10))
      .input('my',     sql.NVarChar, monthKey)
      .query("SELECT TOP 1 1 AS found FROM Payroll WHERE userId = @userId AND monthYear = @my AND status = 'paid'");
    if (paidCheck.recordset[0]) {
      return { paidConflict: true, monthYear };
    }

    const deleteResult = await pool.request()
      .input('userId',    sql.Int,  parseInt(userId, 10))
      .input('startDate', sql.Date, startDate)
      .input('endDate',   sql.Date, endDate)
      .query('DELETE FROM Shifts WHERE userId = @userId AND shiftDate >= @startDate AND shiftDate < @endDate');
    return { ok: true, deleted: deleteResult.rowsAffected[0] };
  }

  return { getShifts, createShifts, updateShift, deleteShift, deleteUserMonthShifts };
};
