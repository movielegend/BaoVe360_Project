'use strict';
const { validate }  = require('../../../validation/middleware');
const { idParams }  = require('../../../validation/common.schema');
const ctrl          = require('../controllers/notifications.controller');

module.exports = function registerNotificationsRoutes(app, deps) {
  const { authMiddleware } = deps;

  app.get('/api/notifications',           authMiddleware, ctrl.getNotifications);
  app.post('/api/notifications/:id/read', authMiddleware, validate({ params: idParams }), ctrl.markRead);
};
