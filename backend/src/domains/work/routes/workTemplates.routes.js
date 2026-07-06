'use strict';

const { validate }  = require('../../../validation/middleware');
const {
  createTemplateSchema,
  updateTemplateSchema,
  applyTemplateSchema,
} = require('../../../validation/work.schema');
const ctrl = require('../controllers/workTemplates.controller');

module.exports = function registerWorkTemplates(app, { authMiddleware, adminMiddleware, adminOrLeaderMiddleware }) {
  app.get('/api/v2/work/templates',               authMiddleware,                        ctrl.listTemplates);
  app.post('/api/v2/work/templates',              authMiddleware, adminOrLeaderMiddleware, validate({ body: createTemplateSchema }), ctrl.createTemplate);
  app.get('/api/v2/work/templates/:id',           authMiddleware,                        ctrl.getTemplateById);
  app.put('/api/v2/work/templates/:id',           authMiddleware, adminOrLeaderMiddleware, validate({ body: updateTemplateSchema }), ctrl.updateTemplate);
  app.delete('/api/v2/work/templates/:id',        authMiddleware, adminMiddleware,         ctrl.deleteTemplate);
  app.post('/api/v2/work/templates/:id/apply',    authMiddleware, adminOrLeaderMiddleware, validate({ body: applyTemplateSchema }), ctrl.applyTemplate);
};
