'use strict';
const logger = require('./logger');

/**
 * sendError — sanitized 500 handler for route catch blocks.
 *
 * Usage:
 *   } catch (e) {
 *     return sendError(res, e, 'Lỗi đăng nhập, vui lòng thử lại');
 *   }
 *
 * In production (NODE_ENV=production):
 *   - Logs the full error (stack, message) server-side
 *   - Returns `safeMsg` to the client — no DB details, no stack traces
 *
 * In development:
 *   - Returns err.message so the dev can see the actual error
 */
function sendError(res, err, safeMsg = 'Lỗi server, vui lòng thử lại') {
  logger.error({ tag: '[SERVER ERROR]', err });
  const isProd = process.env.NODE_ENV === 'production';
  const message = isProd ? safeMsg : (err?.message || safeMsg);
  return res.status(500).json({ error: message });
}

module.exports = { sendError };
