'use strict';

/**
 * SEC-03 — session bookkeeping for the admin "active sessions" view.
 * Never exposes the JWT `jti`; only human-facing metadata (device, ip, timestamps).
 */
module.exports = function createSessionsService({ getPool, sql }) {
  async function listSessions({ userId, activeOnly } = {}) {
    const pool = await getPool();
    const req  = pool.request();
    const conds = [];
    if (userId) { conds.push('s.userId = @userId'); req.input('userId', sql.Int, parseInt(userId, 10)); }
    if (activeOnly) conds.push('s.revokedAt IS NULL AND (s.expiresAt IS NULL OR s.expiresAt > SYSDATETIME())');
    const where = conds.length ? 'WHERE ' + conds.join(' AND ') : '';

    const r = await req.query(`
      SELECT s.id, s.userId, s.device, s.ip, s.createdAt, s.lastSeenAt, s.expiresAt, s.revokedAt,
             u.fullName, u.userCode, u.role
      FROM UserSessions s
      LEFT JOIN Users u ON s.userId = u.id
      ${where}
      ORDER BY s.createdAt DESC
    `);
    return r.recordset;
  }

  async function revokeSession(id, adminId) {
    const pool = await getPool();
    const r = await pool.request()
      .input('id', sql.BigInt, id)
      .input('by', sql.Int, adminId)
      .query(`UPDATE UserSessions SET revokedAt = SYSDATETIME(), revokedBy = @by
              OUTPUT INSERTED.id, INSERTED.userId
              WHERE id = @id AND revokedAt IS NULL`);
    if (!r.recordset[0]) return { notFoundOrAlready: true };
    return { ok: true, session: r.recordset[0] };
  }

  return { listSessions, revokeSession };
};
