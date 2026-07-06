'use strict';
const { validate }         = require('../../../validation/middleware');
const {
  generatePayrollSchema,
  updatePayrollStatusSchema,
  payrollIdParams,
} = require('../../../validation/payroll.schema');
const ctrl = require('../controllers/payroll.controller');

module.exports = function registerPayrollRoutes(app, deps) {
  const { authMiddleware, adminMiddleware } = deps;

  app.get('/api/admin/payroll',
    authMiddleware, adminMiddleware,
    ctrl.listPayroll);

  app.get('/api/admin/payroll/export',
    authMiddleware, adminMiddleware,
    ctrl.exportPayrollBulk);

  app.get('/api/admin/payroll/:payrollId/export',
    authMiddleware, adminMiddleware,
    ctrl.exportPayrollSingle);

  app.post('/api/admin/payroll/:payrollId/status',
    authMiddleware, adminMiddleware, validate({ params: payrollIdParams, body: updatePayrollStatusSchema }),
    ctrl.updatePayrollStatus);

  app.post('/api/admin/payroll/generate',
    authMiddleware, adminMiddleware, validate({ body: generatePayrollSchema }),
    ctrl.generatePayroll);
};
