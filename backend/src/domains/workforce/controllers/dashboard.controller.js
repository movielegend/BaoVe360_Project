'use strict';
const logger = require('../../../../utils/logger');
const { sql, getPool }         = require('../../../database/connection');
const createDashboardService   = require('../services/dashboard.service');

const dashboardService = createDashboardService({ getPool, sql });

exports.getDashboard = async (req, res) => {
  try {
    const stats = await dashboardService.getDashboardStats();
    res.json(stats);
  } catch (e) {
    logger.error({ err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
};
