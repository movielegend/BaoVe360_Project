'use strict';
const { getPool, sql }           = require('../../../database/connection');
const createAdminShiftsService   = require('../services/adminShifts.service');
const { auditFromReq }           = require('../../../audit/audit');

module.exports = function createAdminShiftsController({ emitToAdmins, broadcastNotification }) {
  const svc = createAdminShiftsService({ getPool, sql });

  async function getShifts(req, res) {
    try {
      const { date, targetId, monthYear } = req.query;
      const data = await svc.getShifts({ date, targetId, monthYear });
      res.json(data);
    } catch (err) {
      req.log.error({ tag: '[SHIFT_LIST]', err });
      res.status(500).json({ error: err.message });
    }
  }

  async function createShifts(req, res) {
    try {
      const result = await svc.createShifts(req.body);
      const { createdShifts, warnings, errors, userNotifs } = result;
      for (const shift of createdShifts) emitToAdmins('shift:created', shift);
      for (const notif of userNotifs)    broadcastNotification(notif);
      if (createdShifts.length > 0) auditFromReq(req, { action: 'SHIFT_CREATE', entity: 'Shift', entityId: null, summary: `Tạo ${createdShifts.length} ca làm`, metadata: { createdCount: createdShifts.length, warnings: warnings.length, errors: errors.length } });
      res.json({
        message: errors.length > 0
          ? `Đã tạo ${createdShifts.length} ca làm, có ${errors.length} lỗi và ${warnings.length} cảnh báo`
          : warnings.length > 0
          ? `Đã tạo ${createdShifts.length} ca làm, có ${warnings.length} cảnh báo`
          : `Đã tạo ${createdShifts.length} ca làm thành công`,
        createdCount: createdShifts.length,
        createdShifts,
        warnings,
        errors,
      });
    } catch (err) {
      req.log.error({ tag: '[SHIFT_CREATE]', err });
      res.status(500).json({ error: err.message });
    }
  }

  async function updateShift(req, res) {
    try {
      const id     = parseInt(req.params.id, 10);
      const result = await svc.updateShift(id, req.body);
      if (result.notFound) return res.status(404).json({ error: 'Không tìm thấy ca làm' });
      if (result.overlapError) {
        return res.status(400).json({ error: result.message, reason: result.reason, conflictingShift: result.conflictingShift });
      }
      if (result.updatedShift) emitToAdmins('shift:updated', result.updatedShift);
      auditFromReq(req, { action: 'SHIFT_UPDATE', entity: 'Shift', entityId: id, summary: `Cập nhật ca làm #${id}`, metadata: { changes: req.body } });
      res.json({ message: 'Cập nhật ca làm thành công' });
    } catch (err) {
      req.log.error({ tag: '[SHIFT_UPDATE]', err });
      res.status(500).json({ error: err.message });
    }
  }

  async function deleteShift(req, res) {
    try {
      const id     = parseInt(req.params.id, 10);
      const result = await svc.deleteShift(id);
      if (result.notFound) return res.status(404).json({ error: 'Không tìm thấy ca làm' });
      emitToAdmins('shift:deleted', { id });
      auditFromReq(req, { action: 'SHIFT_DELETE', entity: 'Shift', entityId: id, summary: `Xóa ca làm #${id}` });
      res.json({ message: 'Xóa ca làm thành công' });
    } catch (err) {
      req.log.error({ tag: '[SHIFT_DELETE]', err });
      res.status(500).json({ error: err.message });
    }
  }

  async function deleteUserMonthShifts(req, res) {
    try {
      const { userId, monthYear } = req.params;
      const result                = await svc.deleteUserMonthShifts(userId, monthYear);
      if (result.paidConflict) {
        const [month, year] = String(monthYear).split('/');
        return res.status(409).json({
          error: `Tháng ${month}/${year} đã có lương thanh toán. Không thể xóa ca làm.`,
          code:  'PAYROLL_ALREADY_PAID',
        });
      }
      auditFromReq(req, { action: 'SHIFT_DELETE_MONTH', entity: 'Shift', entityId: `${userId}@${monthYear}`, summary: `Xóa ${result.deleted} ca làm của NV #${userId} tháng ${monthYear}`, metadata: { userId, monthYear, deleted: result.deleted } });
      res.json({ message: `Đã xóa ${result.deleted} ca làm` });
    } catch (err) {
      req.log.error({ tag: '[SHIFT_DEL_MONTH]', err });
      res.status(500).json({ error: err.message });
    }
  }

  return { getShifts, createShifts, updateShift, deleteShift, deleteUserMonthShifts };
};
