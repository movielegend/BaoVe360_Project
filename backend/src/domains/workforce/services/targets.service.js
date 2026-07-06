'use strict';

module.exports = function createTargetsService({ getPool, sql }) {
  function _formatTarget(t) {
    return {
      id:          t.id,
      targetCode:  t.targetCode,
      name:        t.name,
      address:     t.address || `${t.latitude}, ${t.longitude}`,
      lat:         parseFloat(t.latitude),
      lng:         parseFloat(t.longitude),
      radius:      t.radiusMeters || 50,
      ratePerHour: parseFloat(t.ratePerHour),
    };
  }

  async function listTargets() {
    const pool   = await getPool();
    const result = await pool.request().query("SELECT * FROM Targets WHERE status = 'active' ORDER BY id ASC");
    return result.recordset.map(_formatTarget);
  }

  async function createTarget({ name, address, latitude, longitude, radiusMeters, ratePerHour }) {
    const pool = await getPool();
    const codeResult = await pool.request().query("SELECT ISNULL(MAX(id), 0) as maxId FROM Targets");
    const maxId      = codeResult.recordset[0].maxId;
    const targetCode = `MT${String(maxId + 1).padStart(3, '0')}`;

    const validLat    = (typeof latitude    === 'string' ? parseFloat(latitude)       : latitude)    ?? 21.0285;
    const validLng    = (typeof longitude   === 'string' ? parseFloat(longitude)      : longitude)   ?? 105.8542;
    const validRadius = (typeof radiusMeters === 'string' ? parseInt(radiusMeters, 10) : radiusMeters) ?? 50;
    const validRate   = (typeof ratePerHour  === 'string' ? parseFloat(ratePerHour)   : ratePerHour)  ?? 25000;

    await pool.request()
      .input('code',    sql.NVarChar,    targetCode)
      .input('name',    sql.NVarChar,    name)
      .input('address', sql.NVarChar,    address || null)
      .input('lat',     sql.Decimal(10,7), validLat)
      .input('lng',     sql.Decimal(10,7), validLng)
      .input('radius',  sql.Int,           validRadius)
      .input('rate',    sql.Decimal(12,2),  validRate)
      .query(`INSERT INTO Targets (targetCode, name, address, latitude, longitude, radiusMeters, ratePerHour, status)
               VALUES (@code, @name, @address, @lat, @lng, @radius, @rate, 'active')`);

    const newRes = await pool.request().input('code', sql.NVarChar, targetCode)
      .query('SELECT * FROM Targets WHERE targetCode = @code');
    return newRes.recordset[0] ? _formatTarget(newRes.recordset[0]) : null;
  }

  async function updateTarget(id, { name, address, latitude, longitude, radiusMeters, ratePerHour }) {
    const pool = await getPool();
    const checkResult = await pool.request().input('id', sql.Int, id).query('SELECT id FROM Targets WHERE id = @id');
    if (!checkResult.recordset[0]) return { notFound: true };

    await pool.request()
      .input('id',      sql.Int,           id)
      .input('name',    sql.NVarChar,       name    || null)
      .input('address', sql.NVarChar,       address || null)
      .input('lat',     sql.Decimal(10,7),  latitude    ? parseFloat(latitude)    : null)
      .input('lng',     sql.Decimal(10,7),  longitude   ? parseFloat(longitude)   : null)
      .input('radius',  sql.Int,            radiusMeters ? parseInt(radiusMeters) : null)
      .input('rate',    sql.Decimal(12,2),  ratePerHour  ? parseFloat(ratePerHour): null)
      .query(`UPDATE Targets
              SET name        = ISNULL(@name, name),
                  address     = ISNULL(@address, address),
                  latitude    = ISNULL(@lat, latitude),
                  longitude   = ISNULL(@lng, longitude),
                  radiusMeters = ISNULL(@radius, radiusMeters),
                  ratePerHour  = ISNULL(@rate, ratePerHour)
              WHERE id = @id`);

    const updRes = await pool.request().input('id', sql.Int, id).query('SELECT * FROM Targets WHERE id = @id');
    return updRes.recordset[0] ? _formatTarget(updRes.recordset[0]) : null;
  }

  async function deleteTarget(id) {
    const pool = await getPool();
    const checkResult = await pool.request().input('id', sql.Int, id).query('SELECT id FROM Targets WHERE id = @id');
    if (!checkResult.recordset[0]) return { notFound: true };

    const histCheck = await pool.request().input('targetId', sql.Int, id)
      .query('SELECT TOP 1 id FROM CheckIns WHERE targetId = @targetId');
    if (histCheck.recordset.length > 0) return { hasHistory: true };

    await pool.request().input('targetId', sql.Int, id).query('DELETE FROM TargetAssignments WHERE targetId = @targetId');
    await pool.request().input('targetId', sql.Int, id).query('DELETE FROM Shifts WHERE targetId = @targetId');
    await pool.request().input('id', sql.Int, id).query('DELETE FROM Targets WHERE id = @id');
    return { ok: true };
  }

  async function getAssignments() {
    const pool   = await getPool();
    const result = await pool.request().query(`
      SELECT a.userId, t.id AS targetId
      FROM TargetAssignments a JOIN Targets t ON a.targetId = t.id
      WHERE a.status = 'active'
    `);
    const assignments = {};
    for (const row of result.recordset) assignments[String(row.userId)] = row.targetId;
    return { assignments };
  }

  async function getMyAssignment(userId) {
    const pool   = await getPool();
    const result = await pool.request().input('userId', sql.Int, userId).query(`
      SELECT TOP 1 t.id, t.targetCode, t.name, t.address, t.latitude, t.longitude, t.radiusMeters, t.ratePerHour
      FROM TargetAssignments a JOIN Targets t ON a.targetId = t.id
      WHERE a.userId = @userId AND a.status = 'active'
      ORDER BY a.assignedAt DESC
    `);
    const row = result.recordset[0];
    if (!row) return { assignedTargetId: null };
    return { assignedTargetId: row.id, target: _formatTarget(row) };
  }

  async function assignTarget({ userId, targetId, assignedBy }) {
    const pool         = await getPool();
    const targetResult = await pool.request().input('id', sql.Int, targetId)
      .query('SELECT id, targetCode, name, address, latitude, longitude, radiusMeters FROM Targets WHERE id = @id');
    const target = targetResult.recordset[0];
    if (!target) return { notFound: true };

    await pool.request().input('userId', sql.Int, userId)
      .query(`UPDATE TargetAssignments SET status = 'inactive', revokedAt = SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00') WHERE userId = @userId AND status = 'active'`);

    await pool.request()
      .input('userId',     sql.Int, userId)
      .input('targetId',   sql.Int, target.id)
      .input('assignedBy', sql.Int, assignedBy)
      .query(`
        DECLARE @sql NVARCHAR(MAX);
        IF COL_LENGTH('dbo.TargetAssignments','assignedBy') IS NULL
          SET @sql = N'INSERT INTO TargetAssignments (userId, targetId, status) VALUES (@userId, @targetId, ''active'')';
        ELSE
          SET @sql = N'INSERT INTO TargetAssignments (userId, targetId, status, assignedBy) VALUES (@userId, @targetId, ''active'', @assignedBy)';
        EXEC sp_executesql @sql, N'@userId INT, @targetId INT, @assignedBy INT', @userId = @userId, @targetId = @targetId, @assignedBy = @assignedBy;
      `);

    await pool.request()
      .input('title',  sql.NVarChar, 'Bạn được điều động đến mục tiêu mới')
      .input('msg',    sql.NVarChar, `${target.name} · ${target.address || ''}\nTọa độ: ${parseFloat(target.latitude).toFixed(6)}, ${parseFloat(target.longitude).toFixed(6)} · bán kính ${target.radiusMeters || 50}m`)
      .input('type',   sql.NVarChar, 'dispatch')
      .input('userId', sql.Int,      userId)
      .query('INSERT INTO Notifications (title, message, type, userId) VALUES (@title, @msg, @type, @userId)');

    return { ok: true, assignedTargetId: target.id };
  }

  async function revokeAssignment(userId) {
    const pool = await getPool();
    await pool.request().input('userId', sql.Int, userId)
      .query(`UPDATE TargetAssignments SET status = 'inactive', revokedAt = SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00') WHERE userId = @userId AND status = 'active'`);
  }

  return { listTargets, createTarget, updateTarget, deleteTarget, getAssignments, getMyAssignment, assignTarget, revokeAssignment };
};
