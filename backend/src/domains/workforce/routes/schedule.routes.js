'use strict';
const { validate }                = require('../../../validation/middleware');
const { createRequestSchema, updateRequestStatusSchema } = require('../../../validation/schedule.schema');
const createScheduleController    = require('../controllers/schedule.controller');

module.exports = function registerScheduleRoutes(app, deps) {
  const { authMiddleware, adminOrLeaderMiddleware, emitToManagers, broadcastNotification } = deps;
  const ctrl = createScheduleController({ emitToManagers, broadcastNotification });

  app.get('/api/schedule',
    authMiddleware,
    ctrl.getSchedule);

  app.post('/api/schedule/requests',
    authMiddleware, validate({ body: createRequestSchema }),
    ctrl.createRequest);

  app.get('/api/schedule/requests',
    authMiddleware,
    ctrl.getRequests);

  app.patch('/api/schedule/requests/:id',
    authMiddleware, adminOrLeaderMiddleware, validate({ body: updateRequestStatusSchema }),
    ctrl.updateRequestStatus);
};
