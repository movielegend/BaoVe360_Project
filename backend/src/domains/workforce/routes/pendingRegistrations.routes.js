'use strict';
const { validate }  = require('../../../validation/middleware');
const { idParams }  = require('../../../validation/common.schema');
const { z }         = require('zod');
const createPendingRegistrationsController = require('../controllers/pendingRegistrations.controller');

const rejectBody  = z.object({ reason: z.string().optional() });
const approveBody = z.object({
  resolution:   z.enum(['restore', 'new']).optional(),
  departmentId: z.coerce.number().int().positive().optional(),
});

module.exports = function registerPendingRegistrationsRoutes(app, deps) {
  const { authMiddleware, adminMiddleware, broadcastNotification } = deps;
  const ctrl = createPendingRegistrationsController({ broadcastNotification });

  app.get('/api/admin/pending-registrations',
    authMiddleware, adminMiddleware,
    ctrl.listPending);

  app.post('/api/admin/pending-registrations/:id/approve',
    authMiddleware, adminMiddleware, validate({ params: idParams, body: approveBody }),
    ctrl.approvePending);

  app.post('/api/admin/pending-registrations/:id/reject',
    authMiddleware, adminMiddleware, validate({ params: idParams, body: rejectBody }),
    ctrl.rejectPending);
};
