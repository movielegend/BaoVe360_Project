'use strict';
const { validate }         = require('../../../validation/middleware');
const { salaryMonthQuery } = require('../../../validation/workDashboard.schema');
const ctrl                 = require('../controllers/salary.controller');

module.exports = function registerSalaryRoutes(app, deps) {
  const { authMiddleware } = deps;

  app.get('/api/salary/overview', authMiddleware, validate({ query: salaryMonthQuery }), ctrl.getSalaryOverview);
  app.get('/api/salary/detail',   authMiddleware, ctrl.getSalaryDetail);
};
