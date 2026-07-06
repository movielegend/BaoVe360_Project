'use strict';

const { validate }  = require('../../../validation/middleware');
const { yearMonthQuery, exportItemsQuery } = require('../../../validation/workDashboard.schema');
const ctrl = require('../controllers/workExport.controller');

module.exports = function registerWorkExport(app, { authMiddleware, adminMiddleware, adminOrLeaderMiddleware }) {
  app.get('/api/v2/work/export/kpi',   authMiddleware, adminOrLeaderMiddleware, validate({ query: yearMonthQuery }),    ctrl.exportKpi);
  app.get('/api/v2/work/export/items', authMiddleware, adminOrLeaderMiddleware, validate({ query: exportItemsQuery }),  ctrl.exportItems);
};
