'use strict';

const logger = require('../../../../utils/logger');
const { auditFromReq } = require('../../../audit/audit');

module.exports = function createSalaryDeductionsController(svc) {
  return {
    list: async (req, res) => {
      try {
        const { status, page, limit } = req.query;
        const result = await svc.list({
          role:   req.user.role,
          userId: req.user.id,
          status,
          page:   page  ? parseInt(page, 10)  : 1,
          limit:  limit ? parseInt(limit, 10) : 20,
        });
        res.json(result);
      } catch (e) {
        logger.error({ tag: '[SALARY_DEDUCTIONS] list', err: e });
        res.status(500).json({ error: e.message });
      }
    },

    getById: async (req, res) => {
      try {
        const result = await svc.getById(parseInt(req.params.id, 10), {
          role:   req.user.role,
          userId: req.user.id,
        });
        if (result.notFound)  return res.status(404).json({ error: 'Không tìm thấy đề xuất khấu trừ' });
        if (result.forbidden) return res.status(403).json({ error: 'Bạn không có quyền xem thông tin này' });
        res.json(result.deduction);
      } catch (e) {
        logger.error({ tag: '[SALARY_DEDUCTIONS] getById', err: e });
        res.status(500).json({ error: e.message });
      }
    },

    propose: async (req, res) => {
      try {
        const result = await svc.propose({
          workItemId:     req.body.workItemId,
          employeeId:     req.body.employeeId,
          reason:         req.body.reason,
          proposedAmount: req.body.proposedAmount,
          proposedBy:     req.user.id,
        });
        if (result.notFound)        return res.status(404).json({ error: 'Công việc không tồn tại' });
        if (result.invalidStatus)   return res.status(409).json({ error: `Công việc có trạng thái "${result.currentStatus}" không đủ điều kiện khấu trừ` });
        if (result.employeeMismatch) return res.status(400).json({ error: 'Nhân viên không khớp với người được giao công việc' });
        if (result.alreadyExists)   return res.status(409).json({ error: 'Đã có đề xuất khấu trừ đang xử lý cho công việc này', existingId: result.existingId });
        auditFromReq(req, { action: 'DEDUCTION_PROPOSE', entity: 'SalaryDeduction', entityId: result.id, summary: `Đề xuất khấu trừ lương NV #${req.body.employeeId} — ${req.body.proposedAmount}`, metadata: { workItemId: req.body.workItemId, employeeId: req.body.employeeId, proposedAmount: req.body.proposedAmount, reason: req.body.reason } });
        res.status(201).json({ id: result.id });
      } catch (e) {
        logger.error({ tag: '[SALARY_DEDUCTIONS] propose', err: e });
        res.status(500).json({ error: e.message });
      }
    },

    respond: async (req, res) => {
      try {
        const result = await svc.respond(parseInt(req.params.id, 10), {
          employeeId: req.user.id,
          response:   req.body.response,
        });
        if (result.notFound)          return res.status(404).json({ error: 'Không tìm thấy đề xuất khấu trừ' });
        if (result.forbidden)         return res.status(403).json({ error: 'Bạn không có quyền giải trình' });
        if (result.invalidTransition) return res.status(409).json({ error: `Không thể giải trình ở trạng thái ${result.from}` });
        auditFromReq(req, { action: 'DEDUCTION_RESPOND', entity: 'SalaryDeduction', entityId: req.params.id, summary: `NV giải trình khấu trừ #${req.params.id}`, metadata: { response: req.body.response } });
        res.json({ ok: true });
      } catch (e) {
        logger.error({ tag: '[SALARY_DEDUCTIONS] respond', err: e });
        res.status(500).json({ error: e.message });
      }
    },

    approve: async (req, res) => {
      try {
        const result = await svc.approve(parseInt(req.params.id, 10), {
          adminId:     req.user.id,
          finalAmount: req.body.finalAmount,
        });
        if (result.notFound)          return res.status(404).json({ error: 'Không tìm thấy đề xuất khấu trừ' });
        if (result.invalidTransition) return res.status(409).json({ error: `Không thể duyệt ở trạng thái ${result.from}` });
        auditFromReq(req, { action: 'DEDUCTION_APPROVE', entity: 'SalaryDeduction', entityId: req.params.id, summary: `Duyệt khấu trừ #${req.params.id} — ${req.body.finalAmount}`, metadata: { finalAmount: req.body.finalAmount } });
        res.json({ ok: true });
      } catch (e) {
        logger.error({ tag: '[SALARY_DEDUCTIONS] approve', err: e });
        res.status(500).json({ error: e.message });
      }
    },

    reject: async (req, res) => {
      try {
        const result = await svc.reject(parseInt(req.params.id, 10), {
          adminId:         req.user.id,
          rejectionReason: req.body.rejectionReason,
        });
        if (result.notFound)          return res.status(404).json({ error: 'Không tìm thấy đề xuất khấu trừ' });
        if (result.invalidTransition) return res.status(409).json({ error: `Không thể từ chối ở trạng thái ${result.from}` });
        auditFromReq(req, { action: 'DEDUCTION_REJECT', entity: 'SalaryDeduction', entityId: req.params.id, summary: `Từ chối khấu trừ #${req.params.id}`, metadata: { rejectionReason: req.body.rejectionReason } });
        res.json({ ok: true });
      } catch (e) {
        logger.error({ tag: '[SALARY_DEDUCTIONS] reject', err: e });
        res.status(500).json({ error: e.message });
      }
    },
  };
};
