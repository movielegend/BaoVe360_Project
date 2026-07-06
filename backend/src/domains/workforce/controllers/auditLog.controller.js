'use strict';

const logger = require('../../../../utils/logger');
const { listAuditLogs } = require('../../../audit/audit');

exports.listAuditLogs = async (req, res) => {
  try {
    const data = await listAuditLogs(req.query);
    res.json(data);
  } catch (e) {
    logger.error({ tag: '[AUDIT_LIST]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
};
