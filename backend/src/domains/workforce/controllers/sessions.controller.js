'use strict';
const logger = require('../../../../utils/logger');
const { getPool, sql }      = require('../../../database/connection');
const createSessionsService = require('../services/sessions.service');
const { auditFromReq }      = require('../../../audit/audit');

const svc = createSessionsService({ getPool, sql });

exports.listSessions = async (req, res) => {
  try {
    const rows = await svc.listSessions({ userId: req.query.userId, activeOnly: req.query.active === '1' });
    res.json(rows);
  } catch (e) {
    logger.error({ tag: '[SESSIONS] list', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
};

exports.revokeSession = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid session id' });
    const result = await svc.revokeSession(id, req.user.id);
    if (result.notFoundOrAlready) return res.status(404).json({ error: 'Không tìm thấy phiên hoặc phiên đã bị thu hồi' });
    auditFromReq(req, { action: 'SESSION_REVOKE', entity: 'UserSession', entityId: id, summary: `Thu hồi phiên #${id} của NV #${result.session.userId}`, metadata: { userId: result.session.userId } });
    res.json({ message: 'Thu hồi phiên thành công' });
  } catch (e) {
    logger.error({ tag: '[SESSIONS] revoke', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
};
