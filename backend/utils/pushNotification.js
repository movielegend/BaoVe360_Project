'use strict';

const { Expo } = require('expo-server-sdk');
const logger   = require('./logger');

const expo = new Expo({ useFcmV1: false });

/**
 * Send a push notification to a single user via all their active Expo push tokens.
 * Silently skips if the user has no tokens or tokens are invalid.
 *
 * @param {import('mssql').ConnectionPool} pool
 * @param {object} sql   - mssql sql tag object
 * @param {number} toUserId
 * @param {string} title
 * @param {string} body
 * @param {object} [data={}]  - extra payload passed to Expo (e.g. { route, type })
 */
async function sendPushToUser(pool, sql, toUserId, title, body, data = {}) {
  let tokens;
  try {
    const res = await pool.request()
      .input('uid', sql.Int, toUserId)
      .query(`SELECT token FROM UserFCMTokens WHERE userId = @uid AND isActive = 1`);
    tokens = res.recordset.map((r) => r.token);
  } catch (e) {
    logger.warn({ tag: '[PUSH]', msg: 'token fetch failed', err: e, toUserId });
    return;
  }

  const messages = tokens
    .filter((t) => Expo.isExpoPushToken(t))
    .map((t) => ({ to: t, title, body, data, sound: 'default' }));

  if (messages.length === 0) return;

  const chunks = expo.chunkPushNotifications(messages);
  for (const chunk of chunks) {
    try {
      const receipts = await expo.sendPushNotificationsAsync(chunk);
      for (const receipt of receipts) {
        if (receipt.status === 'error') {
          logger.warn({ tag: '[PUSH]', msg: receipt.message, details: receipt.details });
          if (receipt.details?.error === 'DeviceNotRegistered') {
            // Token is invalid — deactivate it
            const invalidToken = chunk.find((m) => m.to === receipt.id)?.to;
            if (invalidToken) {
              pool.request()
                .input('token', sql.NVarChar, invalidToken)
                .query(`UPDATE UserFCMTokens SET isActive = 0 WHERE token = @token`)
                .catch(() => {});
            }
          }
        }
      }
    } catch (e) {
      logger.warn({ tag: '[PUSH]', msg: 'chunk send failed', err: e });
    }
  }
}

module.exports = { sendPushToUser };
