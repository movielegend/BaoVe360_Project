'use strict';
const { upload }                = require('../../../middleware/upload');
const { validate }              = require('../../../validation/middleware');
const { reportEquipmentSchema } = require('../../../validation/equipment.schema');
const createEquipmentController = require('../controllers/equipment.controller');

module.exports = function registerEquipmentRoutes(app, deps) {
  const { authMiddleware, broadcastNotification } = deps;
  const ctrl = createEquipmentController({ broadcastNotification });

  app.get('/api/equipment',         authMiddleware, ctrl.getMyEquipment);
  app.post('/api/equipment/report', authMiddleware, upload.single('photo'), validate({ body: reportEquipmentSchema }), ctrl.submitReport);
};
