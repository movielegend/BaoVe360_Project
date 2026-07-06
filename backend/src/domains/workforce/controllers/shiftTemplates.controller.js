'use strict';
const { getPool, sql }             = require('../../../database/connection');
const createShiftTemplatesService  = require('../services/shiftTemplates.service');
const { auditFromReq }             = require('../../../audit/audit');

module.exports = function createShiftTemplatesController({ emitToAdmins, emitToUser }) {
  const svc = createShiftTemplatesService({ getPool, sql });

  async function syncDefaultTemplates(req, res) {
    try {
      await svc.syncDefaultTemplates();
      res.json({ message: 'Đã đồng bộ các mẫu ca làm thành công' });
    } catch (err) {
      req.log.error({ tag: '[SHIFT_TMPL_SYNC]', err });
      res.status(500).json({ error: err.message });
    }
  }

  async function getTemplates(req, res) {
    try {
      const data = await svc.getTemplates();
      res.json(data);
    } catch (err) {
      req.log.error({ tag: '[SHIFT_TMPL_LIST]', err });
      res.status(500).json({ error: err.message });
    }
  }

  async function createTemplate(req, res) {
    try {
      const template = await svc.createTemplate(req.body);
      auditFromReq(req, { action: 'SHIFT_TEMPLATE_CREATE', entity: 'ShiftTemplate', entityId: template?.id, summary: `Tạo loại ca ${template?.name || template?.code || ''}`.trim(), metadata: { body: req.body } });
      res.status(201).json(template);
    } catch (err) {
      req.log.error({ tag: '[SHIFT_TMPL_CREATE]', err });
      res.status(500).json({ error: err.message });
    }
  }

  async function updateTemplate(req, res) {
    try {
      const result = await svc.updateTemplate(parseInt(req.params.id, 10), req.body);
      if (result.notFound) return res.status(404).json({ error: 'Không tìm thấy loại ca' });
      auditFromReq(req, { action: 'SHIFT_TEMPLATE_UPDATE', entity: 'ShiftTemplate', entityId: req.params.id, summary: `Cập nhật loại ca #${req.params.id}`, metadata: { changes: req.body } });
      res.json(result.template);
    } catch (err) {
      req.log.error({ tag: '[SHIFT_TMPL_UPDATE]', err });
      res.status(500).json({ error: err.message });
    }
  }

  async function deleteTemplate(req, res) {
    try {
      const result = await svc.deleteTemplate(parseInt(req.params.id, 10));
      if (result.notFound) return res.status(404).json({ error: 'Không tìm thấy loại ca' });
      auditFromReq(req, { action: 'SHIFT_TEMPLATE_DELETE', entity: 'ShiftTemplate', entityId: req.params.id, summary: `Xóa loại ca #${req.params.id}` });
      res.json({ message: 'Đã xóa loại ca' });
    } catch (err) {
      req.log.error({ tag: '[SHIFT_TMPL_DELETE]', err });
      res.status(500).json({ error: err.message });
    }
  }

  async function getShiftAssignments(req, res) {
    try {
      const data = await svc.getShiftAssignments(req.params.monthYear);
      res.json(data);
    } catch (err) {
      req.log.error({ tag: '[SHIFT_ASSIGN_LIST]', err });
      res.status(500).json({ error: err.message });
    }
  }

  async function getMyShiftAssignment(req, res) {
    try {
      const data = await svc.getMyShiftAssignment(req.user.id, req.params.monthYear);
      res.json(data);
    } catch (err) {
      req.log.error({ tag: '[MY_SHIFT_ASSIGN]', err });
      res.status(500).json({ error: err.message });
    }
  }

  async function getMyShifts(req, res) {
    try {
      const data = await svc.getMyShifts(req.user.id, req.params.monthYear);
      res.json(data);
    } catch (err) {
      req.log.error({ tag: '[MY_SHIFTS]', err });
      res.status(500).json({ error: err.message });
    }
  }

  async function upsertShiftAssignments(req, res) {
    try {
      const { assignments, monthYear } = req.body;
      const result = await svc.upsertShiftAssignments({ assignments, monthYear, assignedBy: req.user.id });
      for (const userId of result.userIds) emitToUser(userId, 'shiftAssignment:updated', { userId, monthYear });
      emitToAdmins('shiftAssignment:updated', { userIds: result.userIds, monthYear });
      auditFromReq(req, { action: 'SHIFT_ASSIGN_UPSERT', entity: 'ShiftAssignment', entityId: monthYear, summary: `Phân ca tháng ${monthYear} cho ${result.results.length} NV`, metadata: { monthYear, userIds: result.userIds } });
      res.json({ message: `Đã cập nhật phân ca cho ${result.results.length} nhân viên`, results: result.results });
    } catch (err) {
      req.log.error({ tag: '[SHIFT_ASSIGN_UPSERT]', err });
      res.status(500).json({ error: err.message });
    }
  }

  async function deleteShiftAssignmentsBulk(req, res) {
    try {
      const { monthYear } = req.body || {};
      if (!monthYear || typeof monthYear !== 'string' || !/^\d{2}\/\d{4}$/.test(monthYear)) {
        return res.status(400).json({ error: 'monthYear (định dạng MM/YYYY) là bắt buộc khi xóa phân ca', code: 'MISSING_MONTH_YEAR' });
      }
      await svc.deleteShiftAssignmentsBulk(monthYear);
      auditFromReq(req, { action: 'SHIFT_ASSIGN_DELETE_BULK', entity: 'ShiftAssignment', entityId: monthYear, summary: `Xóa toàn bộ phân ca tháng ${monthYear}`, metadata: { monthYear } });
      res.json({ message: `Đã xóa phân ca tháng ${monthYear}` });
    } catch (err) {
      req.log.error({ tag: '[SHIFT_ASSIGN_DEL_BULK]', err });
      res.status(500).json({ error: err.message });
    }
  }

  async function deleteShiftAssignment(req, res) {
    try {
      await svc.deleteShiftAssignment(parseInt(req.params.id, 10));
      auditFromReq(req, { action: 'SHIFT_ASSIGN_DELETE', entity: 'ShiftAssignment', entityId: req.params.id, summary: `Xóa phân ca #${req.params.id}` });
      res.json({ message: 'Đã xóa phân ca' });
    } catch (err) {
      req.log.error({ tag: '[SHIFT_ASSIGN_DEL]', err });
      res.status(500).json({ error: err.message });
    }
  }

  async function getMyRequests(req, res) {
    try {
      const data = await svc.getMyRequests(req.user.id);
      res.json(data);
    } catch (err) {
      req.log.error({ tag: '[REQUESTS_MY]', err });
      res.status(500).json({ error: err.message });
    }
  }

  async function createRequest(req, res) {
    try {
      const { requestType, title, description, requestDate } = req.body;
      await svc.createRequest({ userId: req.user.id, requestType, title, description, requestDate });
      res.json({ message: 'Đã tạo yêu cầu' });
    } catch (err) {
      req.log.error({ tag: '[REQUEST_CREATE]', err });
      res.status(500).json({ error: err.message });
    }
  }

  return { syncDefaultTemplates, getTemplates, createTemplate, updateTemplate, deleteTemplate, getShiftAssignments, getMyShiftAssignment, getMyShifts, upsertShiftAssignments, deleteShiftAssignmentsBulk, deleteShiftAssignment, getMyRequests, createRequest };
};
