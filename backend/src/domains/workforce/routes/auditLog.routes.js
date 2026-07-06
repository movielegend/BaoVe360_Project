'use strict';

const ctrl = require('../controllers/auditLog.controller');

module.exports = function registerAuditLogRoutes(app, deps) {
  const { authMiddleware, adminMiddleware } = deps;

  app.get('/api/admin/audit-logs',
    authMiddleware, adminMiddleware,
    ctrl.listAuditLogs);
};
