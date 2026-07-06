'use strict';

function formatTimeField(timeVal) {
  if (timeVal instanceof Date) {
    const h = String(timeVal.getUTCHours()).padStart(2, '0');
    const m = String(timeVal.getUTCMinutes()).padStart(2, '0');
    const s = String(timeVal.getUTCSeconds()).padStart(2, '0');
    return `${h}:${m}:${s}`;
  }
  return String(timeVal || '');
}

function formatTimeFromDate(timeValue) {
  if (timeValue instanceof Date) {
    const hours   = String(timeValue.getHours()).padStart(2, '0');
    const minutes = String(timeValue.getMinutes()).padStart(2, '0');
    const seconds = String(timeValue.getSeconds()).padStart(2, '0');
    return `${hours}:${minutes}:${seconds}`;
  }
  let timeStr = String(timeValue);
  if (timeStr.length === 5 && timeStr.includes(':')) return timeStr + ':00';
  return timeStr;
}

module.exports = function createShiftTemplatesService({ getPool, sql }) {
  async function syncDefaultTemplates() {
    const pool = await getPool();
    await pool.request().query(`
      MERGE INTO ShiftTemplates AS target
      USING (VALUES
        (1, N'Ca sáng',  '06:00:00', '14:00:00', 0),
        (2, N'Ca chiều', '14:00:00', '22:00:00', 0),
        (3, N'Ca đêm',   '22:00:00', '06:00:00', 1)
      ) AS source (id, name, startTime, endTime, isNightShift)
      ON target.id = source.id
      WHEN MATCHED THEN
        UPDATE SET name = source.name, startTime = source.startTime,
                   endTime = source.endTime, isNightShift = source.isNightShift
      WHEN NOT MATCHED THEN
        INSERT (name, startTime, endTime, isNightShift)
        VALUES (source.name, source.startTime, source.endTime, source.isNightShift);
    `);
  }

  async function getTemplates() {
    const pool   = await getPool();
    const result = await pool.request().query('SELECT * FROM ShiftTemplates WHERE isActive = 1 ORDER BY id');
    return result.recordset.map((row) => ({
      ...row,
      startTime: formatTimeField(row.startTime),
      endTime:   formatTimeField(row.endTime),
    }));
  }

  async function createTemplate({ name, startTime, endTime, isNightShift }) {
    const pool   = await getPool();
    const result = await pool.request()
      .input('name',      sql.NVarChar, name)
      .input('startTime', sql.NVarChar, startTime)
      .input('endTime',   sql.NVarChar, endTime)
      .input('isNight',   sql.Bit,      isNightShift ? 1 : 0)
      .query(`
        INSERT INTO ShiftTemplates (name, startTime, endTime, isNightShift)
        OUTPUT INSERTED.*
        VALUES (@name, CAST(@startTime AS TIME), CAST(@endTime AS TIME), @isNight)
      `);
    const row = result.recordset[0];
    return { ...row, startTime: formatTimeField(row.startTime), endTime: formatTimeField(row.endTime) };
  }

  async function updateTemplate(id, { name, startTime, endTime, isNightShift }) {
    const pool = await getPool();
    const result = await pool.request()
      .input('id',        sql.Int,      id)
      .input('name',      sql.NVarChar, name ?? null)
      .input('startTime', sql.NVarChar, startTime ?? null)
      .input('endTime',   sql.NVarChar, endTime ?? null)
      .input('isNight',   sql.Bit,      isNightShift === undefined ? null : (isNightShift ? 1 : 0))
      .query(`
        UPDATE ShiftTemplates SET
          name         = ISNULL(@name, name),
          startTime    = ISNULL(CAST(@startTime AS TIME), startTime),
          endTime      = ISNULL(CAST(@endTime AS TIME), endTime),
          isNightShift = ISNULL(@isNight, isNightShift)
        OUTPUT INSERTED.*
        WHERE id = @id AND isActive = 1
      `);
    if (!result.recordset[0]) return { notFound: true };
    const row = result.recordset[0];
    return { ok: true, template: { ...row, startTime: formatTimeField(row.startTime), endTime: formatTimeField(row.endTime) } };
  }

  async function deleteTemplate(id) {
    const pool   = await getPool();
    const result = await pool.request().input('id', sql.Int, id)
      .query(`UPDATE ShiftTemplates SET isActive = 0 OUTPUT INSERTED.id WHERE id = @id AND isActive = 1`);
    if (!result.recordset[0]) return { notFound: true };
    return { ok: true };
  }

  async function getShiftAssignments(monthYear) {
    const pool   = await getPool();
    const result = await pool.request().input('monthYear', sql.NVarChar, monthYear)
      .query(`
        SELECT esa.*,
          st.name as shiftName, st.startTime, st.endTime, st.isNightShift,
          u.fullName, u.userCode, u.phone, t.name as targetName
        FROM EmployeeShiftAssignments esa
        LEFT JOIN ShiftTemplates st ON esa.shiftTemplateId = st.id
        LEFT JOIN Users u ON esa.userId = u.id
        LEFT JOIN Targets t ON esa.targetId = t.id
        WHERE esa.monthYear = @monthYear ORDER BY u.fullName
      `);
    return result.recordset.map((row) => ({
      ...row,
      startTime: formatTimeField(row.startTime),
      endTime:   formatTimeField(row.endTime),
    }));
  }

  async function getMyShiftAssignment(userId, monthYear) {
    const pool   = await getPool();
    const result = await pool.request()
      .input('userId',    sql.Int,      userId)
      .input('monthYear', sql.NVarChar, monthYear)
      .query(`
        SELECT esa.*,
          st.name as shiftName, st.startTime, st.endTime, st.isNightShift,
          t.name as targetName
        FROM EmployeeShiftAssignments esa
        LEFT JOIN ShiftTemplates st ON esa.shiftTemplateId = st.id
        LEFT JOIN Targets t ON esa.targetId = t.id
        WHERE esa.userId = @userId AND esa.monthYear = @monthYear
      `);
    const row = result.recordset[0] || null;
    if (!row) return null;
    return { ...row, startTime: formatTimeField(row.startTime), endTime: formatTimeField(row.endTime) };
  }

  async function getMyShifts(userId, monthYear) {
    const pool          = await getPool();
    const [month, year] = String(monthYear).split('/');
    const monthStart    = `${year}-${month}-01`;
    const monthEnd      = `${year}-${String(parseInt(month, 10) + 1).padStart(2, '0')}-01`;
    const result        = await pool.request()
      .input('userId',    sql.Int,  userId)
      .input('startDate', sql.Date, monthStart)
      .input('endDate',   sql.Date, monthEnd)
      .query(`SELECT s.*, t.name as targetName FROM Shifts s LEFT JOIN Targets t ON s.targetId = t.id
              WHERE s.userId = @userId AND s.shiftDate >= @startDate AND s.shiftDate < @endDate
              ORDER BY s.shiftDate ASC`);
    return result.recordset;
  }

  async function upsertShiftAssignments({ assignments, monthYear, assignedBy }) {
    const pool          = await getPool();
    const [month, year] = String(monthYear).split('/');
    const numDays       = new Date(parseInt(year, 10), parseInt(month, 10), 0).getDate();
    const monthStart    = `${year}-${String(month).padStart(2, '0')}-01`;
    const monthEnd      = `${year}-${String(parseInt(month, 10) + 1).padStart(2, '0')}-01`;
    const results       = [];
    const userIds       = [];

    for (const assignment of assignments) {
      const { userId, shiftTemplateId, targetId, overtimeHours } = assignment;
      userIds.push(userId);

      const templateRes = await pool.request().input('id', sql.Int, shiftTemplateId)
        .query('SELECT * FROM ShiftTemplates WHERE id = @id');
      const template = templateRes.recordset[0];
      if (!template) continue;

      const startTimeStr = formatTimeFromDate(template.startTime);
      const endTimeStr   = formatTimeFromDate(template.endTime);

      const existing = await pool.request()
        .input('userId',    sql.Int,      userId)
        .input('monthYear', sql.NVarChar, monthYear)
        .query('SELECT * FROM EmployeeShiftAssignments WHERE userId = @userId AND monthYear = @monthYear');

      if (existing.recordset.length > 0) {
        await pool.request()
          .input('id',              sql.Int, existing.recordset[0].id)
          .input('shiftTemplateId', sql.Int, shiftTemplateId)
          .input('targetId',        sql.Int, targetId || null)
          .input('overtimeHours',   sql.Int, overtimeHours || 0)
          .input('assignedBy',      sql.Int, assignedBy)
          .query(`UPDATE EmployeeShiftAssignments
                  SET shiftTemplateId = @shiftTemplateId, targetId = @targetId,
                      overtimeHours = @overtimeHours, assignedBy = @assignedBy, assignedAt = GETDATE()
                  WHERE id = @id`);
        results.push({ userId, action: 'updated' });
      } else {
        await pool.request()
          .input('userId',          sql.Int,      userId)
          .input('shiftTemplateId', sql.Int,      shiftTemplateId)
          .input('monthYear',       sql.NVarChar, monthYear)
          .input('targetId',        sql.Int,      targetId || null)
          .input('overtimeHours',   sql.Int,      overtimeHours || 0)
          .input('assignedBy',      sql.Int,      assignedBy)
          .query(`INSERT INTO EmployeeShiftAssignments (userId, shiftTemplateId, monthYear, targetId, overtimeHours, assignedBy)
                  VALUES (@userId, @shiftTemplateId, @monthYear, @targetId, @overtimeHours, @assignedBy)`);
        results.push({ userId, action: 'created' });
      }

      await pool.request()
        .input('userId', sql.Int, userId).input('startDate', sql.Date, monthStart).input('endDate', sql.Date, monthEnd)
        .query(`UPDATE CheckIns SET shiftId = NULL WHERE shiftId IN (SELECT id FROM Shifts WHERE userId = @userId AND shiftDate >= @startDate AND shiftDate < @endDate)`);
      await pool.request()
        .input('userId', sql.Int, userId).input('startDate', sql.Date, monthStart).input('endDate', sql.Date, monthEnd)
        .query('DELETE FROM Shifts WHERE userId = @userId AND shiftDate >= @startDate AND shiftDate < @endDate');

      const codeResult   = await pool.request().query('SELECT ISNULL(MAX(id), 0) as maxId FROM Shifts');
      let shiftCodeCount = codeResult.recordset[0].maxId;

      for (let day = 1; day <= numDays; day++) {
        const shiftDate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const shiftCode = `CA${String(shiftCodeCount + 1).padStart(3, '0')}`;
        shiftCodeCount++;
        await pool.request()
          .input('code',      sql.NVarChar, shiftCode)
          .input('name',      sql.NVarChar, template.name)
          .input('startTime', sql.NVarChar, startTimeStr)
          .input('endTime',   sql.NVarChar, endTimeStr)
          .input('isNight',   sql.Bit,      template.isNightShift || 0)
          .input('targetId',  sql.Int,      targetId || null)
          .input('userId',    sql.Int,      userId)
          .input('shiftDate', sql.Date,     shiftDate)
          .query(`INSERT INTO Shifts (shiftCode, name, startTime, endTime, isNightShift, isOvertime, targetId, userId, shiftDate, status)
                   VALUES (@code, @name, CAST(@startTime AS TIME), CAST(@endTime AS TIME), @isNight, 0, @targetId, @userId, @shiftDate, 'scheduled')`);
      }
    }

    return { results, userIds };
  }

  async function deleteShiftAssignmentsBulk(monthYear) {
    const pool = await getPool();
    await pool.request().input('monthYear', sql.NVarChar, monthYear)
      .query(`DELETE FROM Shifts WHERE FORMAT(date, 'MM/yyyy') = @monthYear`);
    await pool.request().input('monthYear', sql.NVarChar, monthYear)
      .query(`DELETE FROM EmployeeShiftAssignments WHERE monthYear = @monthYear`);
  }

  async function deleteShiftAssignment(id) {
    const pool          = await getPool();
    const assignmentRes = await pool.request().input('id', sql.Int, id)
      .query('SELECT * FROM EmployeeShiftAssignments WHERE id = @id');
    const assignment = assignmentRes.recordset[0];
    if (assignment) {
      const [month, year] = String(assignment.monthYear).split('/');
      const monthStart    = `${year}-${String(month).padStart(2, '0')}-01`;
      const monthEnd      = `${year}-${String(parseInt(month, 10) + 1).padStart(2, '0')}-01`;
      await pool.request()
        .input('userId',    sql.Int,  assignment.userId)
        .input('startDate', sql.Date, monthStart)
        .input('endDate',   sql.Date, monthEnd)
        .query('DELETE FROM Shifts WHERE userId = @userId AND shiftDate >= @startDate AND shiftDate < @endDate');
    }
    await pool.request().input('id', sql.Int, id).query('DELETE FROM EmployeeShiftAssignments WHERE id = @id');
  }

  async function getMyRequests(userId) {
    const pool   = await getPool();
    const result = await pool.request().input('userId', sql.Int, userId)
      .query('SELECT * FROM Requests WHERE userId = @userId ORDER BY createdAt DESC');
    return result.recordset;
  }

  async function createRequest({ userId, requestType, title, description, requestDate }) {
    const pool = await getPool();
    await pool.request()
      .input('userId',      sql.Int,      userId)
      .input('requestType', sql.NVarChar, requestType)
      .input('title',       sql.NVarChar, title)
      .input('description', sql.NVarChar, description)
      .input('requestDate', sql.Date,     requestDate)
      .query(`INSERT INTO Requests (userId, requestType, title, description, requestDate, status)
              VALUES (@userId, @requestType, @title, @description, @requestDate, 'pending')`);
  }

  return {
    syncDefaultTemplates,
    getTemplates,
    createTemplate,
    updateTemplate,
    deleteTemplate,
    getShiftAssignments,
    getMyShiftAssignment,
    getMyShifts,
    upsertShiftAssignments,
    deleteShiftAssignmentsBulk,
    deleteShiftAssignment,
    getMyRequests,
    createRequest,
  };
};
