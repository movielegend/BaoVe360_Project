'use strict';
const { validate }             = require('../../../validation/middleware');
const { locationUpdateSchema } = require('../../../validation/location.schema');
const ctrl                     = require('../controllers/location.controller');

module.exports = function registerLocationRoutes(app, deps) {
  const { authMiddleware, adminOrLeaderMiddleware } = deps;

  app.get('/api/location/employees', authMiddleware, adminOrLeaderMiddleware, ctrl.getEmployees);
  app.post('/api/location/update',   authMiddleware, validate({ body: locationUpdateSchema }), ctrl.updateLocation);
  app.post('/api/location/offline',  authMiddleware, ctrl.setOffline);
};
