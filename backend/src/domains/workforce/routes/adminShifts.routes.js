'use strict';
const { validate }        = require('../../../validation/middleware');
const { idParams }        = require('../../../validation/common.schema');
const { createShiftSchema, updateShiftSchema } = require('../../../validation/shifts.schema');
const createAdminShiftsController = require('../controllers/adminShifts.controller');

module.exports = function registerAdminShiftsRoutes(app, deps) {
  const { authMiddleware, adminOrLeaderMiddleware, emitToAdmins, broadcastNotification } = deps;
  const ctrl = createAdminShiftsController({ emitToAdmins, broadcastNotification });

  app.get('/api/admin/shifts',
    authMiddleware, adminOrLeaderMiddleware,
    ctrl.getShifts);

  app.post('/api/admin/shifts',
    authMiddleware, adminOrLeaderMiddleware, validate({ body: createShiftSchema }),
    ctrl.createShifts);

  app.put('/api/admin/shifts/:id',
    authMiddleware, adminOrLeaderMiddleware, validate({ params: idParams, body: updateShiftSchema }),
    ctrl.updateShift);

  app.delete('/api/admin/shifts/:id',
    authMiddleware, adminOrLeaderMiddleware,
    ctrl.deleteShift);

  app.delete('/api/admin/shifts/user/:userId/month/:monthYear',
    authMiddleware, adminOrLeaderMiddleware,
    ctrl.deleteUserMonthShifts);
};
