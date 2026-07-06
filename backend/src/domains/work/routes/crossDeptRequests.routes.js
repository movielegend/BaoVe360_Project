'use strict';

const { validate }  = require('../../../validation/middleware');
const { z }         = require('zod');
const {
  createCrossDeptRequestSchema,
  crossDeptActionSchema,
} = require('../../../validation/work.schema');
const createCrossDeptRequestsController = require('../controllers/crossDeptRequests.controller');

const assignEmployeeSchema  = z.object({ employeeId: z.coerce.number().int().positive() });
const acceptWithAssignSchema = z.object({ assignedEmployeeId: z.coerce.number().int().positive().optional().nullable() });
const adminCompleteSchema   = z.object({ note: z.string().optional().nullable() });
const reviewSchema          = z.object({
  score: z.coerce.number().int().min(1).max(5).optional().nullable(),
  note:  z.string().optional().nullable(),
});

module.exports = function registerCrossDeptRequestsV2(app, { authMiddleware, adminMiddleware, adminOrLeaderMiddleware, broadcastNotification }) {
  const ctrl = createCrossDeptRequestsController({ broadcastNotification });

  // List + Get
  app.get('/api/v2/work/requests',     authMiddleware,                                                         ctrl.listRequests);
  app.post('/api/v2/work/requests',    authMiddleware, validate({ body: createCrossDeptRequestSchema }),        ctrl.createRequest);
  app.get('/api/v2/work/requests/:id', authMiddleware,                                                         ctrl.getRequest);

  // Tầng 1 (source dept)
  app.post('/api/v2/work/requests/:id/approve', authMiddleware, adminOrLeaderMiddleware,                        ctrl.approveRequest);

  // Tầng 2 (target dept)
  app.post('/api/v2/work/requests/:id/accept',          authMiddleware, adminOrLeaderMiddleware, validate({ body: acceptWithAssignSchema }),  ctrl.acceptRequest);
  app.post('/api/v2/work/requests/:id/assign-employee', authMiddleware, adminOrLeaderMiddleware, validate({ body: assignEmployeeSchema }),     ctrl.assignEmployee);
  app.post('/api/v2/work/requests/:id/reject',          authMiddleware, adminOrLeaderMiddleware, validate({ body: crossDeptActionSchema }),    ctrl.rejectRequest);
  app.post('/api/v2/work/requests/:id/confirm',         authMiddleware,                          validate({ body: crossDeptActionSchema }),    ctrl.confirmRequest);

  // Tầng 1 nghiệm thu
  app.post('/api/v2/work/requests/:id/review', authMiddleware, adminOrLeaderMiddleware, validate({ body: reviewSchema }), ctrl.reviewRequest);

  // Admin final
  app.post('/api/v2/work/requests/:id/admin-complete', authMiddleware, adminMiddleware, validate({ body: adminCompleteSchema }), ctrl.adminComplete);
  app.post('/api/v2/work/requests/:id/escalate',       authMiddleware, adminMiddleware,                                          ctrl.escalate);

  // Cancel (bất kỳ ai có liên quan)
  app.post('/api/v2/work/requests/:id/cancel', authMiddleware, validate({ body: crossDeptActionSchema }), ctrl.cancelRequest);
};
