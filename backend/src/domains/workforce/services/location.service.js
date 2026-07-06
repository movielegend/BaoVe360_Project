'use strict';

module.exports = function createLocationService({ getPool, sql }) {
  async function getEmployeeLocations() {
    const pool = await getPool();
    const r    = await pool.request().query(`
      SELECT
        u.id AS userId, u.fullName, u.phone, u.title,
        d.name AS departmentName,
        l.latitude, l.longitude, l.accuracy, l.recordedAt,
        CASE WHEN l.recordedAt IS NULL THEN CAST(0 AS BIT) ELSE l.isOnline END AS isOnline,
        t.name AS targetName
      FROM Users u
      LEFT JOIN Departments d ON u.departmentId = d.id
      OUTER APPLY (
        SELECT TOP 1 latitude, longitude, accuracy, isOnline, recordedAt
        FROM LocationTracking WHERE userId = u.id
        ORDER BY recordedAt DESC, id DESC
      ) l
      LEFT JOIN Shifts s ON u.id = s.userId AND s.shiftDate = CAST(SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00') AS DATE)
      LEFT JOIN Targets t ON s.targetId = t.id
      WHERE u.isActive = 1 AND u.isDeleted = 0 AND u.role <> 'admin' AND u.status = 'approved'
      ORDER BY u.createdAt DESC
    `);
    return r.recordset;
  }

  async function updateLocation(userId, lat, lng, accuracy) {
    const pool = await getPool();
    await pool.request()
      .input('userId',   sql.Int,          userId)
      .input('lat',      sql.Decimal(10,7), lat)
      .input('lng',      sql.Decimal(10,7), lng)
      .input('accuracy', sql.Decimal(8,2),  accuracy)
      .query(`INSERT INTO LocationTracking (userId, latitude, longitude, accuracy, isOnline, recordedAt)
              VALUES (@userId, @lat, @lng, @accuracy, 1, SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00'))`);
  }

  async function setOffline(userId) {
    const pool = await getPool();
    await pool.request()
      .input('userId', sql.Int, userId)
      .query(`
        ;WITH latest AS (
          SELECT TOP 1 id FROM LocationTracking WHERE userId = @userId ORDER BY recordedAt DESC, id DESC
        )
        UPDATE LocationTracking SET isOnline = 0, recordedAt = SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00')
        WHERE id IN (SELECT id FROM latest)
      `);
  }

  return { getEmployeeLocations, updateLocation, setOffline };
};
