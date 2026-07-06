'use strict';
const { getPool, sql }       = require('../../../database/connection');
const createInventoryService = require('../services/inventory.service');
const { auditFromReq }       = require('../../../audit/audit');

module.exports = function createInventoryController({ emitToAdmins }) {
  const svc = createInventoryService({ getPool, sql });

  async function listInventory(req, res) {
    try {
      const data = await svc.listInventory();
      res.json(data);
    } catch (err) {
      req.log.error({ tag: '[INV_LIST]', err });
      res.status(500).json({ error: err.message });
    }
  }

  async function createEquipment(req, res) {
    try {
      const { equipmentCode, name, categoryName, description, status, conditionNote } = req.body || {};
      const imageUrl = req.file ? `/uploads/${req.file.filename}` : null;
      const result   = await svc.createEquipment({ equipmentCode, name, categoryName, description, imageUrl, status, conditionNote });
      if (result.missingName) return res.status(400).json({ error: 'Thiếu tên thiết bị' });
      emitToAdmins('equipment:created', result.equipment);
      res.json(result.equipment);
    } catch (err) {
      req.log.error({ tag: '[INV_CREATE]', err });
      const msg = String(err?.message || '');
      if (msg.includes('UNIQUE') || msg.includes('duplicate')) {
        res.status(400).json({ error: 'Mã thiết bị hoặc nhóm thiết bị đã tồn tại' });
      } else {
        res.status(500).json({ error: err.message });
      }
    }
  }

  async function updateEquipment(req, res) {
    try {
      const id = parseInt(req.params.id, 10);
      if (isNaN(id)) return res.status(400).json({ error: 'Invalid equipment id' });
      const { equipmentCode, name, categoryName, description, status, conditionNote } = req.body || {};
      const imageUrl = req.file ? `/uploads/${req.file.filename}` : null;
      const result   = await svc.updateEquipment(id, { equipmentCode, name, categoryName, description, imageUrl, status, conditionNote });
      if (result.notFound) return res.status(404).json({ error: 'Không tìm thấy thiết bị' });
      emitToAdmins('equipment:updated', result.equipment);
      res.json(result.equipment);
    } catch (err) {
      req.log.error({ tag: '[INV_UPDATE]', err });
      res.status(500).json({ error: err.message });
    }
  }

  async function deleteEquipment(req, res) {
    try {
      const id = parseInt(req.params.id, 10);
      if (isNaN(id)) return res.status(400).json({ error: 'Invalid equipment id' });
      const result = await svc.deleteEquipment(id);
      if (result.notFound)        return res.status(404).json({ error: 'Không tìm thấy thiết bị' });
      if (result.activeAssignment) return res.status(409).json({ error: 'Thiết bị đang được cấp cho nhân viên. Thu hồi thiết bị trước khi xóa.', code: 'EQUIPMENT_CURRENTLY_ASSIGNED' });
      emitToAdmins('equipment:deleted', { id });
      auditFromReq(req, { action: 'EQUIPMENT_DELETE', entity: 'Equipment', entityId: id, summary: `Xóa thiết bị #${id}` });
      res.json({ message: 'Xóa thiết bị thành công' });
    } catch (err) {
      req.log.error({ tag: '[INV_DELETE]', err });
      res.status(500).json({ error: err.message });
    }
  }

  async function assignEquipment(req, res) {
    try {
      const equipmentId = parseInt(req.params.id, 10);
      const userId      = parseInt(req.body?.userId, 10);
      if (isNaN(equipmentId)) return res.status(400).json({ error: 'Invalid equipment id' });
      if (isNaN(userId))      return res.status(400).json({ error: 'Invalid userId' });
      const result = await svc.assignEquipment(equipmentId, userId);
      if (result.notFound)       return res.status(404).json({ error: 'Không tìm thấy thiết bị' });
      if (result.invalidUser)    return res.status(400).json({ error: 'Nhân viên không hợp lệ hoặc chưa được duyệt' });
      if (result.adminTarget)    return res.status(400).json({ error: 'Không thể giao thiết bị cho admin' });
      if (result.alreadyAssigned) return res.status(409).json({ error: 'Thiết bị đang được cấp cho nhân viên khác. Thu hồi trước khi cấp lại.', code: 'EQUIPMENT_ALREADY_ASSIGNED' });
      emitToAdmins('equipment:updated', result.equipment);
      auditFromReq(req, { action: 'EQUIPMENT_ASSIGN', entity: 'Equipment', entityId: equipmentId, summary: `Giao thiết bị #${equipmentId} cho nhân viên #${userId}`, metadata: { userId } });
      res.json({ message: 'Giao thiết bị thành công' });
    } catch (err) {
      req.log.error({ tag: '[INV_ASSIGN]', err });
      res.status(500).json({ error: err.message });
    }
  }

  async function returnEquipment(req, res) {
    try {
      const equipmentId = parseInt(req.params.id, 10);
      if (isNaN(equipmentId)) return res.status(400).json({ error: 'Invalid equipment id' });
      const result = await svc.returnEquipment(equipmentId);
      if (result.notFound)    return res.status(404).json({ error: 'Không tìm thấy thiết bị' });
      if (result.notAssigned) return res.status(400).json({ error: 'Thiết bị chưa được cấp cho ai.', code: 'EQUIPMENT_NOT_ASSIGNED' });
      emitToAdmins('equipment:updated', result.equipment);
      auditFromReq(req, { action: 'EQUIPMENT_RETURN', entity: 'Equipment', entityId: equipmentId, summary: `Thu hồi thiết bị #${equipmentId}`, metadata: { prevUserId: result.prevUserId ?? null } });
      res.json({ message: 'Thu hồi thiết bị thành công' });
    } catch (err) {
      req.log.error({ tag: '[INV_RETURN]', err });
      res.status(500).json({ error: err.message });
    }
  }

  return { listInventory, createEquipment, updateEquipment, deleteEquipment, assignEquipment, returnEquipment };
};
