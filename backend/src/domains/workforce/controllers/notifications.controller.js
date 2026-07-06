'use strict';
const logger = require('../../../../utils/logger');
const { sql, getPool }              = require('../../../database/connection');
const createNotificationsService    = require('../services/notifications.service');

const notificationsService = createNotificationsService({ getPool, sql });

exports.getNotifications = async (req, res) => {
  try {
    const rows = await notificationsService.getNotifications(req.user.id, req.user.role);
    res.json(rows);
  } catch (e) {
    logger.error({ err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
};

exports.markRead = async (req, res) => {
  try {
    await notificationsService.markRead(req.params.id, req.user.id, req.user.role);
    res.json({ message: 'OK' });
  } catch (e) {
    logger.error({ err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
};
