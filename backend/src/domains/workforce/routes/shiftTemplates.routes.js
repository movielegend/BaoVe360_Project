'use strict';
const { validate }      = require('../../../validation/middleware');
const { idParams }      = require('../../../validation/common.schema');
const {
  shiftAssignmentsBodySchema, deleteShiftAssignmentsBodySchema,
  createShiftTemplateSchema, updateShiftTemplateSchema,
} = require('../../../validation/shifts.schema');
const createShiftTemplatesController  = require('../controllers/shiftTemplates.controller');

module.exports = function registerShiftTemplatesRoutes(app, deps) {
  const { authMiddleware, adminMiddleware, adminOrLeaderMiddleware, emitToAdmins, emitToUser } = deps;
  const ctrl = createShiftTemplatesController({ emitToAdmins, emitToUser });

  app.post('/api/shift-templates/sync',
    authMiddleware, adminMiddleware,
    ctrl.syncDefaultTemplates);

  app.get('/api/shift-templates',
    authMiddleware,
    ctrl.getTemplates);

  app.post('/api/shift-templates',
    authMiddleware, adminMiddleware, validate({ body: createShiftTemplateSchema }),
    ctrl.createTemplate);

  app.put('/api/shift-templates/:id',
    authMiddleware, adminMiddleware, validate({ params: idParams, body: updateShiftTemplateSchema }),
    ctrl.updateTemplate);

  app.delete('/api/shift-templates/:id',
    authMiddleware, adminMiddleware, validate({ params: idParams }),
    ctrl.deleteTemplate);

  app.get('/api/shift-assignments/:monthYear',
    authMiddleware,
    ctrl.getShiftAssignments);

  app.get('/api/my-shift-assignments/:monthYear',
    authMiddleware,
    ctrl.getMyShiftAssignment);

  app.get('/api/my-shifts/:monthYear',
    authMiddleware,
    ctrl.getMyShifts);

  app.post('/api/shift-assignments',
    authMiddleware, adminOrLeaderMiddleware, validate({ body: shiftAssignmentsBodySchema }),
    ctrl.upsertShiftAssignments);

  app.delete('/api/shift-assignments',
    authMiddleware, adminMiddleware, validate({ body: deleteShiftAssignmentsBodySchema }),
    ctrl.deleteShiftAssignmentsBulk);

  app.delete('/api/shift-assignments/:id',
    authMiddleware, adminMiddleware,
    ctrl.deleteShiftAssignment);

  app.get('/api/requests/my',
    authMiddleware,
    ctrl.getMyRequests);

  app.post('/api/requests',
    authMiddleware,
    ctrl.createRequest);
};
