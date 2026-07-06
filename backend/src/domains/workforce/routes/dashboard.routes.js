'use strict';
const ctrl = require('../controllers/dashboard.controller');

module.exports = function registerDashboardRoutes(app, deps) {
  const { authMiddleware, adminMiddleware } = deps;

  app.get('/api/admin/dashboard', authMiddleware, adminMiddleware, ctrl.getDashboard);
};
