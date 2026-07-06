'use strict';

const { getPool, sql } = require('../../../database/connection');
const logger           = require('../../../../utils/logger');

async function registerToken(req, res) {
  try {
    const { token, platform } = req.body;
    const pool = await getPool();
    await pool.request()
      .input('uid',      sql.Int,      req.user.id)
      .input('token',    sql.NVarChar, token)
      .input('platform', sql.NVarChar, platform || 'android')
      .query(`
        MERGE UserFCMTokens AS target
        USING (SELECT @token AS token) AS src ON target.token = src.token
        WHEN MATCHED THEN
          UPDATE SET userId = @uid, isActive = 1, lastSeenAt = SYSDATETIME()
        WHEN NOT MATCHED THEN
          INSERT (userId, token, platform, isActive, lastSeenAt, createdAt)
          VALUES (@uid, @token, @platform, 1, SYSDATETIME(), SYSDATETIME());
      `);
    res.json({ ok: true });
  } catch (e) {
    logger.error({ tag: '[POST /users/push-token]', err: e, userId: req.user?.id });
    res.status(500).json({ error: e.message });
  }
}

async function deregisterToken(req, res) {
  try {
    const pool = await getPool();
    await pool.request()
      .input('token', sql.NVarChar, req.body.token)
      .input('uid',   sql.Int,      req.user.id)
      .query(`UPDATE UserFCMTokens SET isActive = 0 WHERE token = @token AND userId = @uid`);
    res.json({ ok: true });
  } catch (e) {
    logger.error({ tag: '[DELETE /users/push-token]', err: e, userId: req.user?.id });
    res.status(500).json({ error: e.message });
  }
}

module.exports = { registerToken, deregisterToken };
