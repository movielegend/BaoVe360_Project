'use strict';

const { getPool, sql } = require('../database/connection');
const logger = require('../../utils/logger');

/**
 * Append-only audit trail.
 *
 * Fire-and-forget: this NEVER throws and NEVER blocks the caller's main flow — a
 * failed audit write must not fail the business action it is recording. Callers
 * may `await` it (to keep ordering) but do not need to handle its errors.
 *
 * @param {object} e
 * @param {number} [e.actorId]        who performed the action (null = system/anonymous)
 * @param {string} [e.actorRole]      'admin' | 'leader' | 'employee'
 * @param {string}  e.action          verb slug, e.g. 'USER_DELETE', 'PAYROLL_STATUS_UPDATE'
 * @param {string}  e.entity          entity name, e.g. 'User', 'Payroll', 'Equipment'
 * @param {string|number} [e.entityId] id/code of the affected row
 * @param {string} [e.summary]        human-readable one-liner
 * @param {object} [e.metadata]       JSON-serialisable context (before/after, amounts…)
 * @param {string} [e.ip]             request IP
 */
async function writeAudit(e = {}) {
  try {
    if (!e.action || !e.entity) {
      logger.warn({ tag: '[AUDIT]', msg: 'skipped — missing action/entity', action: e.action, entity: e.entity });
      return;
    }
    const pool = await getPool();
    await pool.request()
      .input('actorId',   sql.Int,               e.actorId ?? null)
      .input('actorRole', sql.NVarChar(20),      e.actorRole ?? null)
      .input('action',    sql.NVarChar(60),      e.action)
      .input('entity',    sql.NVarChar(60),      e.entity)
      .input('entityId',  sql.NVarChar(60),      e.entityId != null ? String(e.entityId) : null)
      .input('summary',   sql.NVarChar(400),     e.summary ?? null)
      .input('metadata',  sql.NVarChar(sql.MAX), e.metadata != null ? JSON.stringify(e.metadata) : null)
      .input('ip',        sql.NVarChar(60),      e.ip ?? null)
      .query(`INSERT INTO AuditLog (actorId, actorRole, action, entity, entityId, summary, metadata, ip)
              VALUES (@actorId, @actorRole, @action, @entity, @entityId, @summary, @metadata, @ip)`);
  } catch (err) {
    logger.warn({ tag: '[AUDIT]', msg: 'writeAudit failed', action: e.action, err });
  }
}

/**
 * Convenience wrapper: pull actor/ip from an Express request, merge with the event.
 */
function auditFromReq(req, { action, entity, entityId, summary, metadata } = {}) {
  return writeAudit({
    actorId:   req?.user?.id ?? null,
    actorRole: req?.user?.role ?? null,
    ip:        (req?.ip || req?.socket?.remoteAddress) ?? null,
    action, entity, entityId, summary, metadata,
  });
}

/**
 * Read the audit trail (admin). Supports filtering by entity / action / actor.
 */
async function listAuditLogs({ entity, actorId, action, page = 1, limit = 50 } = {}) {
  const pool   = await getPool();
  const pageN  = Math.max(parseInt(page, 10) || 1, 1);
  const limitN = Math.min(parseInt(limit, 10) || 50, 200);
  const offset = (pageN - 1) * limitN;

  const listReq  = pool.request().input('limit', sql.Int, limitN).input('offset', sql.Int, offset);
  const countReq = pool.request();
  const conds = [];
  if (entity)  { conds.push('a.entity = @entity');    listReq.input('entity', sql.NVarChar, entity);        countReq.input('entity', sql.NVarChar, entity); }
  if (action)  { conds.push('a.action = @action');    listReq.input('action', sql.NVarChar, action);        countReq.input('action', sql.NVarChar, action); }
  if (actorId) { conds.push('a.actorId = @actorId');  listReq.input('actorId', sql.Int, parseInt(actorId, 10)); countReq.input('actorId', sql.Int, parseInt(actorId, 10)); }
  const where = conds.length ? 'WHERE ' + conds.join(' AND ') : '';

  const [rows, countRow] = await Promise.all([
    listReq.query(`
      SELECT a.id, a.actorId, a.actorRole, a.action, a.entity, a.entityId,
             a.summary, a.metadata, a.ip, a.createdAt,
             u.fullName AS actorName, u.userCode AS actorCode
      FROM AuditLog a
      LEFT JOIN Users u ON a.actorId = u.id
      ${where}
      ORDER BY a.id DESC
      OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY
    `),
    countReq.query(`SELECT COUNT(*) AS total FROM AuditLog a ${where}`),
  ]);

  // Deserialise metadata JSON so consumers receive an object, not a raw string.
  const items = rows.recordset.map((r) => {
    if (r.metadata != null) {
      try { r.metadata = JSON.parse(r.metadata); } catch { /* leave as-is if not valid JSON */ }
    }
    return r;
  });

  return { items, total: countRow.recordset[0].total, page: pageN, limit: limitN };
}

module.exports = { writeAudit, auditFromReq, listAuditLogs };
