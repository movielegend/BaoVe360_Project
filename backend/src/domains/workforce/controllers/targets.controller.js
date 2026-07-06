'use strict';
const logger = require('../../../../utils/logger');
const { sql, getPool }      = require('../../../database/connection');
const createTargetsService  = require('../services/targets.service');
const { auditFromReq }      = require('../../../audit/audit');

module.exports = function createTargetsController({ broadcastEvent }) {
  const targetsService = createTargetsService({ getPool, sql });

  async function listTargets(req, res) {
    try {
      res.json(await targetsService.listTargets());
    } catch (e) {
      logger.error({ err: e, requestId: req.id, userId: req.user?.id ?? null });
      res.status(500).json({ error: e.message });
    }
  }

  async function createTarget(req, res) {
    try {
      const { name, address, latitude, longitude, radiusMeters, ratePerHour } = req.body;
      const newTarget = await targetsService.createTarget({ name, address, latitude, longitude, radiusMeters, ratePerHour });
      if (newTarget) broadcastEvent('target:created', newTarget);
      auditFromReq(req, { action: 'TARGET_CREATE', entity: 'Target', entityId: newTarget?.id ?? newTarget?.targetCode, summary: `Tạo mục tiêu ${newTarget?.targetCode || ''} — ${name}`, metadata: { name, address } });
      res.json({ message: 'Tạo mục tiêu thành công', targetCode: newTarget?.targetCode });
    } catch (e) {
      logger.error({ err: e, requestId: req.id, userId: req.user?.id ?? null });
      res.status(500).json({ error: e.message });
    }
  }

  async function updateTarget(req, res) {
    try {
      const targetId = parseInt(req.params.id, 10);
      if (isNaN(targetId)) return res.status(400).json({ error: 'Invalid target id' });
      const updatedTarget = await targetsService.updateTarget(targetId, req.body);
      if (!updatedTarget) return res.status(404).json({ error: 'Không tìm thấy mục tiêu' });
      broadcastEvent('target:updated', updatedTarget);
      auditFromReq(req, { action: 'TARGET_UPDATE', entity: 'Target', entityId: targetId, summary: `Cập nhật mục tiêu #${targetId}`, metadata: { changes: req.body } });
      res.json({ message: 'Cập nhật mục tiêu thành công' });
    } catch (e) {
      logger.error({ err: e, requestId: req.id, userId: req.user?.id ?? null });
      res.status(500).json({ error: e.message });
    }
  }

  async function deleteTarget(req, res) {
    try {
      const targetId = parseInt(req.params.id, 10);
      if (isNaN(targetId)) return res.status(400).json({ error: 'Invalid target id' });
      const result = await targetsService.deleteTarget(targetId);
      if (result.notFound)  return res.status(404).json({ error: 'Không tìm thấy mục tiêu' });
      if (result.hasHistory) return res.status(409).json({
        error: 'Không thể xóa mục tiêu đã có lịch sử chấm công. Liên hệ quản trị viên hệ thống để xử lý.',
        code:  'TARGET_HAS_CHECKIN_HISTORY',
      });
      broadcastEvent('target:deleted', { id: targetId });
      auditFromReq(req, { action: 'TARGET_DELETE', entity: 'Target', entityId: targetId, summary: `Xóa mục tiêu #${targetId}` });
      res.json({ message: 'Xóa mục tiêu thành công', deleted: true });
    } catch (e) {
      logger.error({ err: e, requestId: req.id, userId: req.user?.id ?? null });
      res.status(500).json({ error: e.message });
    }
  }

  async function getAssignments(req, res) {
    try {
      res.json(await targetsService.getAssignments());
    } catch (e) {
      logger.error({ err: e, requestId: req.id, userId: req.user?.id ?? null });
      res.status(500).json({ error: e.message });
    }
  }

  async function getMyAssignment(req, res) {
    try {
      res.json(await targetsService.getMyAssignment(req.user.id));
    } catch (e) {
      logger.error({ err: e, requestId: req.id, userId: req.user?.id ?? null });
      res.status(500).json({ error: e.message });
    }
  }

  async function assignTarget(req, res) {
    try {
      const { userId, targetId } = req.body;
      if (!userId || !targetId) return res.status(400).json({ error: 'Missing userId or targetId' });
      const result = await targetsService.assignTarget({ userId, targetId, assignedBy: req.user.id });
      if (result.notFound) return res.status(404).json({ error: 'Target not found' });
      auditFromReq(req, { action: 'TARGET_ASSIGN', entity: 'Target', entityId: targetId, summary: `Điều động NV #${userId} tới mục tiêu #${targetId}`, metadata: { userId, targetId } });
      res.json({ message: 'Điều động thành công', assignedTargetId: result.assignedTargetId });
    } catch (e) {
      logger.error({ err: e, requestId: req.id, userId: req.user?.id ?? null });
      res.status(500).json({ error: e.message });
    }
  }

  async function revokeAssignment(req, res) {
    try {
      await targetsService.revokeAssignment(req.params.userId);
      auditFromReq(req, { action: 'TARGET_REVOKE', entity: 'Target', entityId: null, summary: `Hủy điều động NV #${req.params.userId}`, metadata: { userId: req.params.userId } });
      res.json({ message: 'Hủy điều động thành công' });
    } catch (e) {
      logger.error({ err: e, requestId: req.id, userId: req.user?.id ?? null });
      res.status(500).json({ error: e.message });
    }
  }

  return { listTargets, createTarget, updateTarget, deleteTarget, getAssignments, getMyAssignment, assignTarget, revokeAssignment };
};
