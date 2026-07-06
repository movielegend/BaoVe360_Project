'use strict';

const { validate }  = require('../../../validation/middleware');
const { idParams }  = require('../../../validation/common.schema');
const {
  createWorkItemSchema,
  createQuickTaskSchema,
  updateWorkItemSchema,
  reviewWorkItemSchema,
  assignWorkItemSchema,
  reassignWorkItemSchema,
  progressSchema,
  declineWorkItemSchema,
  workExtensionRequestSchema,
  workExtensionActionSchema,
} = require('../../../validation/work.schema');
const createWorkItemsController = require('../controllers/workItems.controller');

module.exports = function registerWorkItemsV2(app, { authMiddleware, adminMiddleware, adminOrLeaderMiddleware, broadcastNotification }) {
  const ctrl = createWorkItemsController({ broadcastNotification });

  // CRUD
  app.get('/api/v2/work/items',             authMiddleware,                                                         ctrl.listItems);
  app.post('/api/v2/work/items',            authMiddleware, validate({ body: createWorkItemSchema }),                ctrl.createItem);
  app.post('/api/v2/work/items/quick-task', authMiddleware, validate({ body: createQuickTaskSchema }),               ctrl.createQuickTask);
  app.get('/api/v2/work/items/:id',         authMiddleware,                                                         ctrl.getItemById);
  app.put('/api/v2/work/items/:id',    authMiddleware, validate({ body: updateWorkItemSchema }),              ctrl.updateItem);
  app.delete('/api/v2/work/items/:id', authMiddleware, adminMiddleware, validate({ params: idParams }),        ctrl.deleteItem);

  // Status transitions
  app.post('/api/v2/work/items/:id/accept',         authMiddleware,                                          ctrl.acceptItem);
  app.post('/api/v2/work/items/:id/start',          authMiddleware,                                          ctrl.startItem);
  app.post('/api/v2/work/items/:id/pause',          authMiddleware,                                          ctrl.pauseItem);
  app.post('/api/v2/work/items/:id/resume',         authMiddleware,                                          ctrl.resumeItem);
  app.post('/api/v2/work/items/:id/submit',         authMiddleware,                                          ctrl.submitItem);
  app.post('/api/v2/work/items/:id/request-rework', authMiddleware, adminOrLeaderMiddleware,                  ctrl.requestRework);
  app.post('/api/v2/work/items/:id/review',         authMiddleware, adminOrLeaderMiddleware, validate({ body: reviewWorkItemSchema }),  ctrl.reviewItem);
  app.post('/api/v2/work/items/:id/close',          authMiddleware, adminOrLeaderMiddleware,                  ctrl.closeItem);
  app.post('/api/v2/work/items/:id/cancel',         authMiddleware, adminMiddleware,                          ctrl.cancelItem);

  // Decline + Reassign
  app.post('/api/v2/work/items/:id/decline',  authMiddleware,                          validate({ body: declineWorkItemSchema }),    ctrl.declineItem);
  app.post('/api/v2/work/items/:id/reassign', authMiddleware, adminOrLeaderMiddleware, validate({ body: reassignWorkItemSchema }),   ctrl.reassignItem);

  // Assign + Progress
  app.post('/api/v2/work/items/:id/assign',   authMiddleware, adminOrLeaderMiddleware, validate({ body: assignWorkItemSchema }),     ctrl.assignItem);
  app.post('/api/v2/work/items/:id/progress', authMiddleware,                          validate({ body: progressSchema }),            ctrl.updateProgress);

  // History + Extensions
  app.get('/api/v2/work/items/:id/history',           authMiddleware,                                              ctrl.getHistory);
  app.get('/api/v2/work/items/:id/extensions',         authMiddleware,                                              ctrl.getExtensions);
  app.post('/api/v2/work/items/:id/extensions',        authMiddleware, validate({ body: workExtensionRequestSchema }),  ctrl.requestExtension);
  app.put('/api/v2/work/items/:id/extensions/:eid',    authMiddleware, adminOrLeaderMiddleware, validate({ body: workExtensionActionSchema }), ctrl.reviewExtension);

  // Assignable users
  app.get('/api/v2/work/assignable-users', authMiddleware, adminOrLeaderMiddleware, ctrl.listAssignableUsers);
};
