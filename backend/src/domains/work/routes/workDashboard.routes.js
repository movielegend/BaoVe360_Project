'use strict';

const { validate }  = require('../../../validation/middleware');
const { idParams }  = require('../../../validation/common.schema');
const { kanbanQuery, yearMonthQuery } = require('../../../validation/workDashboard.schema');
const ctrl = require('../controllers/workDashboard.controller');

module.exports = function registerWorkDashboard(app, { authMiddleware, adminMiddleware, adminOrLeaderMiddleware }) {
  // Dashboards
  app.get('/api/v2/work/dashboard/admin',    authMiddleware, adminMiddleware,         ctrl.adminDashboard);
  app.get('/api/v2/work/dashboard/leader',   authMiddleware,                          ctrl.leaderDashboard);
  app.get('/api/v2/work/dashboard/employee', authMiddleware,                          ctrl.employeeDashboard);

  // KPI
  app.get('/api/v2/work/kpi/departments',     authMiddleware, adminOrLeaderMiddleware, ctrl.kpiDepartments);
  app.get('/api/v2/work/kpi/leaders',         authMiddleware, adminOrLeaderMiddleware, ctrl.kpiLeaders);
  app.get('/api/v2/work/kpi/employees',       authMiddleware, adminOrLeaderMiddleware, ctrl.kpiEmployees);
  app.get('/api/v2/work/kpi/users/:id',       authMiddleware, validate({ params: idParams }), ctrl.kpiUser);

  // Views
  app.get('/api/v2/work/dashboard/kanban',   authMiddleware, validate({ query: kanbanQuery }),    ctrl.kanban);
  app.get('/api/v2/work/dashboard/calendar', authMiddleware, validate({ query: yearMonthQuery }), ctrl.calendar);
};
