'use strict';

const { validate }                   = require('../../../validation/middleware');
const { sopSchema, sopUpdateSchema } = require('../../../validation/work.schema');
const ctrl = require('../controllers/workSOPs.controller');

module.exports = function registerWorkSOPs(app, { authMiddleware, adminOrLeaderMiddleware }) {
  app.get('/api/v2/work/items/:id/sop',    authMiddleware,                               ctrl.getSOP);
  app.post('/api/v2/work/items/:id/sop',   authMiddleware, adminOrLeaderMiddleware,       validate({ body: sopSchema }),        ctrl.createSOP);
  app.patch('/api/v2/work/items/:id/sop',  authMiddleware, adminOrLeaderMiddleware,       validate({ body: sopUpdateSchema }),  ctrl.updateSOP);
  app.delete('/api/v2/work/items/:id/sop', authMiddleware, adminOrLeaderMiddleware,       ctrl.deleteSOP);
};
