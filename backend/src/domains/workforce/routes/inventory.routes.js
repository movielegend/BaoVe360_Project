'use strict';
const { upload }              = require('../../../middleware/upload');
const { validate }            = require('../../../validation/middleware');
const { idParams }            = require('../../../validation/common.schema');
const { createEquipmentSchema, updateEquipmentSchema, assignEquipmentSchema } = require('../../../validation/equipment.schema');
const createInventoryController = require('../controllers/inventory.controller');

module.exports = function registerInventoryRoutes(app, deps) {
  const { authMiddleware, adminMiddleware, emitToAdmins } = deps;
  const ctrl = createInventoryController({ emitToAdmins });

  app.get('/api/admin/inventory',
    authMiddleware, adminMiddleware,
    ctrl.listInventory);

  app.post('/api/admin/inventory',
    authMiddleware, adminMiddleware, upload.single('image'), validate({ body: createEquipmentSchema }),
    ctrl.createEquipment);

  app.put('/api/admin/inventory/:id',
    authMiddleware, adminMiddleware, upload.single('image'), validate({ params: idParams, body: updateEquipmentSchema }),
    ctrl.updateEquipment);

  app.delete('/api/admin/inventory/:id',
    authMiddleware, adminMiddleware,
    ctrl.deleteEquipment);

  app.post('/api/admin/inventory/:id/assign',
    authMiddleware, adminMiddleware, validate({ params: idParams, body: assignEquipmentSchema }),
    ctrl.assignEquipment);

  app.post('/api/admin/inventory/:id/return',
    authMiddleware, adminMiddleware,
    ctrl.returnEquipment);
};
