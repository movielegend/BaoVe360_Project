'use strict';
const { validate }              = require('../../../validation/middleware');
const { idParams }              = require('../../../validation/common.schema');
const { createTargetSchema, updateTargetSchema, assignTargetSchema } = require('../../../validation/targets.schema');
const createTargetsController   = require('../controllers/targets.controller');

module.exports = function registerTargetsRoutes(app, deps) {
  const { authMiddleware, adminMiddleware, adminOrLeaderMiddleware, broadcastEvent } = deps;
  const ctrl = createTargetsController({ broadcastEvent });

  app.get('/api/targets',
    authMiddleware,
    ctrl.listTargets);

  app.post('/api/targets',
    authMiddleware, adminMiddleware, validate({ body: createTargetSchema }),
    ctrl.createTarget);

  app.put('/api/targets/:id',
    authMiddleware, adminMiddleware, validate({ params: idParams, body: updateTargetSchema }),
    ctrl.updateTarget);

  app.delete('/api/targets/:id',
    authMiddleware, adminMiddleware, validate({ params: idParams }),
    ctrl.deleteTarget);

  app.get('/api/assignments',
    authMiddleware, adminOrLeaderMiddleware,
    ctrl.getAssignments);

  app.get('/api/assignments/me',
    authMiddleware,
    ctrl.getMyAssignment);

  app.post('/api/assignments',
    authMiddleware, adminOrLeaderMiddleware, validate({ body: assignTargetSchema }),
    ctrl.assignTarget);

  app.post('/api/assignments/:userId/revoke',
    authMiddleware, adminOrLeaderMiddleware,
    ctrl.revokeAssignment);
};
