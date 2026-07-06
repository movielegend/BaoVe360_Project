'use strict';

const { validate }       = require('../../../validation/middleware');
const { getPool, sql }   = require('../../../database/connection');
const { idParams }       = require('../../../validation/common.schema');
const {
  proposeSchema, respondSchema, approveSchema, rejectSchema,
} = require('../../../validation/salaryDeductions.schema');

const createSalaryDeductionsService    = require('../services/salaryDeductions.service');
const createSalaryDeductionsController = require('../controllers/salaryDeductions.controller');

module.exports = function registerSalaryDeductionsRoutes(app, deps) {
  const { authMiddleware, adminMiddleware, adminOrLeaderMiddleware, broadcastNotification } = deps;

  const svc  = createSalaryDeductionsService({ getPool, sql, broadcastNotification });
  const ctrl = createSalaryDeductionsController(svc);

  // All authenticated users can list & view (service enforces scope)
  app.get('/api/v2/salary-deductions',     authMiddleware,                                          ctrl.list);
  app.get('/api/v2/salary-deductions/:id', authMiddleware, validate({ params: idParams }),          ctrl.getById);

  // Employee: submit response/explanation
  app.post('/api/v2/salary-deductions/:id/respond', authMiddleware, validate({ params: idParams, body: respondSchema }), ctrl.respond);

  // Leader / Admin: propose a deduction
  app.post('/api/v2/salary-deductions', authMiddleware, adminOrLeaderMiddleware, validate({ body: proposeSchema }), ctrl.propose);

  // Admin only: approve / reject
  app.post('/api/v2/salary-deductions/:id/approve', authMiddleware, adminMiddleware, validate({ params: idParams, body: approveSchema }), ctrl.approve);
  app.post('/api/v2/salary-deductions/:id/reject',  authMiddleware, adminMiddleware, validate({ params: idParams, body: rejectSchema  }), ctrl.reject);
};
