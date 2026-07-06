'use strict';
const logger = require('../../../../utils/logger');
const { sql, getPool }        = require('../../../database/connection');
const createScheduleService   = require('../services/schedule.service');
const { auditFromReq }        = require('../../../audit/audit');

module.exports = function createScheduleController({ emitToManagers, broadcastNotification }) {
  const scheduleService = createScheduleService({ getPool, sql });

  async function getSchedule(req, res) {
    try {
      const rows = await scheduleService.getSchedule(req.user.id);
      res.json(rows);
    } catch (e) {
      logger.error({ err: e, requestId: req.id, userId: req.user?.id ?? null });
      res.status(500).json({ error: e.message });
    }
  }

  async function createRequest(req, res) {
    try {
      const { requestType, title, description, requestDate } = req.body;
      const result = await scheduleService.createRequest({ userId: req.user.id, requestType, title, description, requestDate });
      if (result.duplicate) {
        return res.status(409).json({
          error: `Bạn đã có yêu cầu "${result.requestType}" chờ duyệt cho ngày này.`,
          code:  'DUPLICATE_PENDING_REQUEST',
        });
      }
      emitToManagers('request:created', result.newRequest);
      for (const notif of result.managerNotifs) broadcastNotification(notif);
      res.json({ message: 'Gửi yêu cầu thành công' });
    } catch (e) {
      logger.error({ err: e, requestId: req.id, userId: req.user?.id ?? null });
      res.status(500).json({ error: e.message });
    }
  }

  async function getRequests(req, res) {
    try {
      const rows = await scheduleService.getRequests(req.user.id, req.user.role, req.query.status);
      res.json(rows);
    } catch (e) {
      logger.error({ err: e, requestId: req.id, userId: req.user?.id ?? null });
      res.status(500).json({ error: e.message });
    }
  }

  async function updateRequestStatus(req, res) {
    try {
      const { status } = req.body;
      const result = await scheduleService.updateRequestStatus({
        id:          req.params.id,
        status,
        approvedById: req.user.id,
        role:         req.user.role,
      });
      if (result.invalidStatus)    return res.status(400).json({ error: 'Trạng thái không hợp lệ' });
      if (result.notFound)         return res.status(404).json({ error: 'Không tìm thấy yêu cầu' });
      if (result.alreadyProcessed) return res.status(409).json({ error: `Yêu cầu đã được xử lý (${result.status}). Không thể thay đổi.`, code: 'REQUEST_ALREADY_PROCESSED' });
      if (result.forbidden)        return res.status(403).json({ error: 'Không có quyền duyệt yêu cầu ngoài đội' });
      emitToManagers('request:updated', result.updatedRow);
      if (result.notif) broadcastNotification(result.notif);
      auditFromReq(req, { action: status === 'approved' ? 'REQUEST_APPROVE' : 'REQUEST_REJECT', entity: 'ScheduleRequest', entityId: req.params.id, summary: `${status === 'approved' ? 'Duyệt' : 'Từ chối'} yêu cầu lịch #${req.params.id}`, metadata: { status } });
      res.json({ message: 'Cập nhật yêu cầu thành công' });
    } catch (e) {
      logger.error({ err: e, requestId: req.id, userId: req.user?.id ?? null });
      res.status(500).json({ error: e.message });
    }
  }

  return { getSchedule, createRequest, getRequests, updateRequestStatus };
};
