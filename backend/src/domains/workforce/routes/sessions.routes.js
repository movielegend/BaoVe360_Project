'use strict';
const ctrl = require('../controllers/sessions.controller');

module.exports = function registerSessionsRoutes(app, deps) {
  const { authMiddleware, adminMiddleware } = deps;

  // Admin: xem danh sách phiên (lọc theo ?userId=, ?active=1) và thu hồi từng phiên.
  app.get('/api/admin/sessions',              authMiddleware, adminMiddleware, ctrl.listSessions);
  app.post('/api/admin/sessions/:id/revoke',  authMiddleware, adminMiddleware, ctrl.revokeSession);
};
