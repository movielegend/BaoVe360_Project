'use strict';

module.exports = function createNotificationsService({ getPool, sql }) {
  async function getNotifications(userId, role) {
    const pool = await getPool();
    if (role === 'admin') {
      // Admin sees both broadcast notifications (userId NULL) and any addressed to
      // their own id (e.g. equipment reports inserted per-admin).
      const r = await pool.request()
        .input('userId', sql.Int, userId)
        .query(`SELECT * FROM Notifications WHERE userId IS NULL OR userId = @userId ORDER BY createdAt DESC`);
      return r.recordset;
    }
    const r = await pool.request()
      .input('userId', sql.Int, userId)
      .query(`SELECT * FROM Notifications WHERE userId = @userId ORDER BY createdAt DESC`);
    return r.recordset;
  }

  async function markRead(id, userId, role) {
    const pool        = await getPool();
    const whereClause = role === 'admin'
      ? 'UPDATE Notifications SET isRead = 1 WHERE id = @id AND (userId IS NULL OR userId = @userId)'
      : 'UPDATE Notifications SET isRead = 1 WHERE id = @id AND userId = @userId';
    const r = pool.request().input('id', sql.Int, id).input('userId', sql.Int, userId);
    await r.query(whereClause);
  }

  return { getNotifications, markRead };
};
