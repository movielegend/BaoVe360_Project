'use strict';

const { validate }  = require('../../../validation/middleware');
const { dualIdParams, tripleIdParams } = require('../../../validation/common.schema');
const {
  createCommentSchema,
  updateCommentSchema,
  checklistTitleSchema,
  checklistItemUpdateSchema,
} = require('../../../validation/work.schema');
const ctrl = require('../controllers/workItemsExtras.controller');

module.exports = function registerWorkItemsExtras(app, { authMiddleware, adminOrLeaderMiddleware }) {
  // Comments
  app.get('/api/v2/work/items/:id/comments',         authMiddleware,                         ctrl.getComments);
  app.post('/api/v2/work/items/:id/comments',        authMiddleware, validate({ body: createCommentSchema }),  ctrl.createComment);
  app.put('/api/v2/work/items/:id/comments/:cid',    authMiddleware, validate({ body: updateCommentSchema }),  ctrl.updateComment);
  app.delete('/api/v2/work/items/:id/comments/:cid', authMiddleware, validate({ params: dualIdParams }),                        ctrl.deleteComment);

  // Checklists
  app.get('/api/v2/work/items/:id/checklists',                          authMiddleware,                         ctrl.getChecklists);
  app.post('/api/v2/work/items/:id/checklists',                         authMiddleware, validate({ body: checklistTitleSchema }),      ctrl.createChecklist);
  app.put('/api/v2/work/items/:id/checklists/:cid',                     authMiddleware, adminOrLeaderMiddleware,                        ctrl.updateChecklist);
  app.delete('/api/v2/work/items/:id/checklists/:cid',                  authMiddleware, adminOrLeaderMiddleware, validate({ params: dualIdParams }),  ctrl.deleteChecklist);
  app.post('/api/v2/work/items/:id/checklists/:cid/items',              authMiddleware,                         ctrl.createChecklistItem);
  app.put('/api/v2/work/items/:id/checklists/:cid/items/:iid',          authMiddleware, validate({ body: checklistItemUpdateSchema }),  ctrl.updateChecklistItem);
  app.delete('/api/v2/work/items/:id/checklists/:cid/items/:iid',       authMiddleware, adminOrLeaderMiddleware, validate({ params: tripleIdParams }), ctrl.deleteChecklistItem);
};
