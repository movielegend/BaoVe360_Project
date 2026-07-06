'use strict';

const logger = require('../../../../utils/logger');
const createCrossDeptRequestsService = require('../services/crossDeptRequests.service');
const { getPool, sql } = require('../../../database/connection');

module.exports = function createCrossDeptRequestsController({ broadcastNotification }) {
  const svc = createCrossDeptRequestsService({ getPool, sql, broadcastNotification });

  async function listRequests(req, res) {
    try {
      res.json(await svc.listRequests(req.user.id, req.user.role, req.query));
    } catch (e) {
      logger.error({ tag: '[CDW GET /requests]', err: e, userId: req.user?.id });
      res.status(500).json({ error: e.message });
    }
  }

  async function createRequest(req, res) {
    try {
      const result = await svc.createRequest(req.body || {}, req.user.id, req.user.role);
      if (result.badTitle)     return res.status(400).json({ error: 'Tiêu đề không được để trống' });
      if (result.noTarget)     return res.status(400).json({ error: 'Phải chọn phòng ban nhận yêu cầu' });
      if (result.noDept)       return res.status(400).json({ error: 'Bạn chưa thuộc phòng ban nào' });
      if (result.noSource)     return res.status(400).json({ error: 'Vui lòng chọn phòng ban gửi yêu cầu' });
      if (result.sourceNotFound) return res.status(404).json({ error: 'Phòng ban gửi không tồn tại hoặc không hoạt động' });
      if (result.sameDept)     return res.status(400).json({ error: 'Không thể gửi yêu cầu cho chính phòng ban của mình' });
      if (result.deptNotFound) return res.status(404).json({ error: 'Phòng ban đích không tồn tại hoặc không hoạt động' });
      res.status(201).json(result.cdw);
    } catch (e) {
      logger.error({ tag: '[CDW POST /requests]', err: e, userId: req.user?.id });
      res.status(500).json({ error: e.message });
    }
  }

  async function getRequest(req, res) {
    try {
      const cdwId = parseInt(req.params.id);
      if (isNaN(cdwId)) return res.status(400).json({ error: 'ID không hợp lệ' });
      const result = await svc.getRequest(cdwId, req.user.id, req.user.role);
      if (result.notFound)  return res.status(404).json({ error: 'Không tìm thấy yêu cầu' });
      if (result.forbidden) return res.status(403).json({ error: 'Không có quyền xem yêu cầu này' });
      res.json(result.cdw);
    } catch (e) {
      logger.error({ tag: '[CDW GET /requests/:id]', err: e, userId: req.user?.id });
      res.status(500).json({ error: e.message });
    }
  }

  async function approveRequest(req, res) {
    try {
      const result = await svc.approveRequest(parseInt(req.params.id), req.user.id, req.user.role);
      if (result.notFound)  return res.status(404).json({ error: 'Không tìm thấy yêu cầu' });
      if (result.badStatus) return res.status(400).json({ error: 'Yêu cầu không ở trạng thái chờ duyệt' });
      if (result.forbidden) return res.status(403).json({ error: 'Bạn không phải trưởng phòng nguồn' });
      res.json({ ok: true });
    } catch (e) {
      logger.error({ tag: '[CDW POST /requests/:id/approve]', err: e, userId: req.user?.id });
      res.status(500).json({ error: e.message });
    }
  }

  async function acceptRequest(req, res) {
    try {
      const { assignedEmployeeId } = req.body || {};
      const result = await svc.acceptRequest(
        parseInt(req.params.id), req.user.id, req.user.role, assignedEmployeeId
      );
      if (result.notFound)   return res.status(404).json({ error: 'Không tìm thấy yêu cầu' });
      if (result.badStatus)  return res.status(400).json({ error: 'Yêu cầu chưa được gửi tới phòng ban này' });
      if (result.forbidden)  return res.status(403).json({ error: 'Bạn không thuộc phòng ban nhận yêu cầu' });
      if (result.empNotFound)return res.status(404).json({ error: 'Nhân viên được giao không tồn tại' });
      if (result.wrongDept)  return res.status(403).json({ error: 'Nhân viên không thuộc phòng ban đích' });
      res.json({ ok: true });
    } catch (e) {
      logger.error({ tag: '[CDW POST /requests/:id/accept]', err: e, userId: req.user?.id });
      res.status(500).json({ error: e.message });
    }
  }

  async function assignEmployee(req, res) {
    try {
      const { employeeId } = req.body || {};
      if (!employeeId) return res.status(400).json({ error: 'Thiếu employeeId' });
      const result = await svc.assignEmployee(
        parseInt(req.params.id), employeeId, req.user.id, req.user.role
      );
      if (result.notFound)   return res.status(404).json({ error: 'Không tìm thấy yêu cầu' });
      if (result.badStatus)  return res.status(400).json({ error: 'Chỉ có thể giao khi yêu cầu đang xử lý (IN_PROGRESS)' });
      if (result.forbidden)  return res.status(403).json({ error: 'Bạn không thuộc phòng đích' });
      if (result.empNotFound)return res.status(404).json({ error: 'Nhân viên không tồn tại hoặc không hoạt động' });
      if (result.wrongDept)  return res.status(403).json({ error: 'Nhân viên không thuộc phòng ban đích' });
      res.json({ ok: true });
    } catch (e) {
      logger.error({ tag: '[CDW POST /requests/:id/assign-employee]', err: e, userId: req.user?.id });
      res.status(500).json({ error: e.message });
    }
  }

  async function rejectRequest(req, res) {
    try {
      const { note } = req.body || {};
      const result = await svc.rejectRequest(parseInt(req.params.id), req.user.id, req.user.role, note);
      if (result.notFound)  return res.status(404).json({ error: 'Không tìm thấy yêu cầu' });
      if (result.badStatus) return res.status(400).json({ error: 'Không thể từ chối ở trạng thái hiện tại' });
      if (result.forbidden) return res.status(403).json({ error: 'Bạn không thuộc phòng ban nhận yêu cầu' });
      res.json({ ok: true });
    } catch (e) {
      logger.error({ tag: '[CDW POST /requests/:id/reject]', err: e, userId: req.user?.id });
      res.status(500).json({ error: e.message });
    }
  }

  async function confirmRequest(req, res) {
    try {
      const { note } = req.body || {};
      const result = await svc.confirmRequest(parseInt(req.params.id), req.user.id, req.user.role, note);
      if (result.notFound)  return res.status(404).json({ error: 'Không tìm thấy yêu cầu' });
      if (result.badStatus) return res.status(400).json({ error: 'Yêu cầu chưa được tiếp nhận xử lý' });
      if (result.forbidden) return res.status(403).json({ error: 'Bạn không có quyền xác nhận yêu cầu này' });
      res.json({ ok: true });
    } catch (e) {
      logger.error({ tag: '[CDW POST /requests/:id/confirm]', err: e, userId: req.user?.id });
      res.status(500).json({ error: e.message });
    }
  }

  async function reviewRequest(req, res) {
    try {
      const { score, note } = req.body || {};
      const scoreVal = score !== undefined ? parseInt(score) : null;
      if (scoreVal !== null && (scoreVal < 1 || scoreVal > 5)) {
        return res.status(400).json({ error: 'Điểm đánh giá phải từ 1 đến 5' });
      }
      const result = await svc.reviewRequest(parseInt(req.params.id), req.user.id, req.user.role, score, note);
      if (result.notFound)  return res.status(404).json({ error: 'Không tìm thấy yêu cầu' });
      if (result.badStatus) return res.status(400).json({ error: 'Yêu cầu chưa ở giai đoạn nghiệm thu' });
      if (result.forbidden) return res.status(403).json({ error: 'Bạn không phải trưởng phòng nguồn' });
      if (result.badScore)  return res.status(400).json({ error: 'Điểm đánh giá phải từ 1 đến 5' });
      res.json({ ok: true });
    } catch (e) {
      logger.error({ tag: '[CDW POST /requests/:id/review]', err: e, userId: req.user?.id });
      res.status(500).json({ error: e.message });
    }
  }

  async function adminComplete(req, res) {
    try {
      const { note } = req.body || {};
      const result = await svc.adminComplete(parseInt(req.params.id), req.user.id, note);
      if (result.notFound)  return res.status(404).json({ error: 'Không tìm thấy yêu cầu' });
      if (result.badStatus) return res.status(400).json({ error: 'Yêu cầu chưa ở trạng thái chờ admin duyệt cuối' });
      res.json({ ok: true });
    } catch (e) {
      logger.error({ tag: '[CDW POST /requests/:id/admin-complete]', err: e, userId: req.user?.id });
      res.status(500).json({ error: e.message });
    }
  }

  async function escalate(req, res) {
    try {
      const result = await svc.escalate(parseInt(req.params.id), req.user.id);
      if (result.notFound)  return res.status(404).json({ error: 'Không tìm thấy yêu cầu' });
      if (result.terminal)  return res.status(400).json({ error: 'Yêu cầu đã kết thúc, không thể leo thang' });
      if (result.badStatus) return res.status(400).json({ error: 'Không thể leo thang ở trạng thái hiện tại' });
      res.json({ ok: true, nextStatus: result.nextStatus });
    } catch (e) {
      logger.error({ tag: '[CDW POST /requests/:id/escalate]', err: e, userId: req.user?.id });
      res.status(500).json({ error: e.message });
    }
  }

  async function cancelRequest(req, res) {
    try {
      const { note } = req.body || {};
      const result = await svc.cancelRequest(parseInt(req.params.id), req.user.id, req.user.role, note);
      if (result.notFound)   return res.status(404).json({ error: 'Không tìm thấy yêu cầu' });
      if (result.terminal)   return res.status(400).json({ error: 'Không thể hủy yêu cầu đã hoàn tất' });
      if (result.forbidden)  return res.status(403).json({ error: 'Bạn không có quyền hủy yêu cầu này' });
      if (result.inProgress) return res.status(409).json({ error: 'Không thể hủy khi phòng đích đang xử lý — liên hệ admin' });
      res.json({ ok: true });
    } catch (e) {
      logger.error({ tag: '[CDW POST /requests/:id/cancel]', err: e, userId: req.user?.id });
      res.status(500).json({ error: e.message });
    }
  }

  return {
    listRequests, createRequest, getRequest,
    approveRequest, acceptRequest, assignEmployee,
    confirmRequest, reviewRequest, adminComplete, escalate,
    rejectRequest, cancelRequest,
  };
};
