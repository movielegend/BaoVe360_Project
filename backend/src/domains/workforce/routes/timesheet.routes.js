'use strict';

const { validate }     = require('../../../validation/middleware');
const { getPool, sql } = require('../../../database/connection');
const {
  generateSchema, adjustSchema, approveSchema, lockSchema, unlockSchema,
  userIdParams, timesheetIdParams,
} = require('../../../validation/timesheet.schema');

const createTimesheetService    = require('../services/timesheet.service');
const createTimesheetController = require('../controllers/timesheet.controller');

module.exports = function registerTimesheetRoutes(app, deps) {
  const { authMiddleware, adminMiddleware, adminOrLeaderMiddleware, broadcastNotification } = deps;

  const svc  = createTimesheetService({ getPool, sql, broadcastNotification });
  const ctrl = createTimesheetController(svc);

  // Read — scope enforced in service (employee sees own, leader sees dept, admin sees all)
  app.get('/api/v2/timesheet',              authMiddleware, ctrl.listSummary);
  app.get('/api/v2/timesheet/user/:userId', authMiddleware, validate({ params: userIdParams }), ctrl.getUserMonth);

  // Leader / Admin: generate draft rows, adjust a day, approve a user's month
  app.post('/api/v2/timesheet/generate',    authMiddleware, adminOrLeaderMiddleware, validate({ body: generateSchema }), ctrl.generate);
  app.post('/api/v2/timesheet/:id/adjust',  authMiddleware, adminOrLeaderMiddleware, validate({ params: timesheetIdParams, body: adjustSchema }), ctrl.adjust);
  app.post('/api/v2/timesheet/approve',     authMiddleware, adminOrLeaderMiddleware, validate({ body: approveSchema }), ctrl.approve);

  // Admin only: lock/unlock — gates generatePayroll()
  app.post('/api/v2/timesheet/lock',        authMiddleware, adminMiddleware, validate({ body: lockSchema }),   ctrl.lock);
  app.post('/api/v2/timesheet/unlock',      authMiddleware, adminMiddleware, validate({ body: unlockSchema }), ctrl.unlock);
};
