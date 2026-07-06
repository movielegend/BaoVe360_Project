'use strict';
const { validate } = require('../../../validation/middleware');
const { idParams } = require('../../../validation/common.schema');
const { z }        = require('zod');
const ctrl         = require('../controllers/equipmentReports.controller');

const rejectBody = z.object({ reason: z.string().optional() });

module.exports = function registerEquipmentReportsRoutes(app, deps) {
  const { authMiddleware, adminMiddleware } = deps;

  app.get('/api/admin/equipment-reports',
    authMiddleware, adminMiddleware,
    ctrl.listReports);

  app.post('/api/admin/equipment-reports/:id/approve',
    authMiddleware, adminMiddleware, validate({ params: idParams }),
    ctrl.approveReport);

  app.post('/api/admin/equipment-reports/:id/reject',
    authMiddleware, adminMiddleware, validate({ params: idParams, body: rejectBody }),
    ctrl.rejectReport);
};
