'use strict';
const logger = require('../../../../utils/logger');
const { sql, getPool }        = require('../../../database/connection');
const createEquipmentService  = require('../services/equipment.service');

module.exports = function createEquipmentController({ broadcastNotification } = {}) {
  const equipmentService = createEquipmentService({ getPool, sql });

  async function getMyEquipment(req, res) {
    try {
      const rows = await equipmentService.getMyEquipment(req.user.id);
      res.json(rows);
    } catch (e) {
      logger.error({ err: e, requestId: req.id, userId: req.user?.id ?? null });
      res.status(500).json({ error: e.message });
    }
  }

  async function submitReport(req, res) {
    try {
      const { equipmentId, equipmentName, reportType, note } = req.body;
      const photoUri = req.file ? `/uploads/${req.file.filename}` : null;
      const { notifs } = await equipmentService.submitReport({
        userId: req.user.id, equipmentId, equipmentName, reportType, note, photoUri,
      });
      // BUG-05: đẩy realtime cho từng admin/leader nhận báo cáo.
      if (typeof broadcastNotification === 'function') {
        for (const n of notifs || []) broadcastNotification(n);
      }
      res.json({ message: 'Gửi báo cáo thành công' });
    } catch (e) {
      logger.error({ err: e, requestId: req.id, userId: req.user?.id ?? null });
      res.status(500).json({ error: e.message });
    }
  }

  return { getMyEquipment, submitReport };
};
