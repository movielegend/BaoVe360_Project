'use strict';
const logger = require('../../../../utils/logger');
const { auditFromReq } = require('../../../audit/audit');

module.exports = function createTimesheetController(svc) {
  return {
    generate: async (req, res) => {
      try {
        const { monthYear } = req.body;
        const result = await svc.generate(monthYear, { role: req.user.role, callerId: req.user.id });
        if (result.invalidMonth) return res.status(400).json({ error: 'monthYear không hợp lệ. Dạng MM/YYYY' });
        res.json({ message: `Đã sinh ${result.generated} dòng chấm công`, generated: result.generated, monthYear: result.monthYear });
      } catch (e) {
        logger.error({ tag: '[TIMESHEET] generate', err: e, requestId: req.id, userId: req.user?.id ?? null });
        res.status(500).json({ error: e.message });
      }
    },

    listSummary: async (req, res) => {
      try {
        const { month, departmentId } = req.query;
        const result = await svc.listSummary({ role: req.user.role, callerId: req.user.id, monthYear: month, departmentId });
        if (result.invalidMonth) return res.status(400).json({ error: 'month không hợp lệ. Dạng MM/YYYY' });
        res.json(result);
      } catch (e) {
        logger.error({ tag: '[TIMESHEET] listSummary', err: e, requestId: req.id, userId: req.user?.id ?? null });
        res.status(500).json({ error: e.message });
      }
    },

    getUserMonth: async (req, res) => {
      try {
        const { month } = req.query;
        const result = await svc.getUserMonth(parseInt(req.params.userId, 10), month, { role: req.user.role, callerId: req.user.id });
        if (result.invalidMonth) return res.status(400).json({ error: 'month không hợp lệ. Dạng MM/YYYY' });
        if (result.forbidden)    return res.status(403).json({ error: 'Không có quyền xem chấm công của nhân viên này' });
        res.json(result);
      } catch (e) {
        logger.error({ tag: '[TIMESHEET] getUserMonth', err: e, requestId: req.id, userId: req.user?.id ?? null });
        res.status(500).json({ error: e.message });
      }
    },

    adjust: async (req, res) => {
      try {
        const { adjustedMinutes, reason } = req.body;
        const result = await svc.adjust(parseInt(req.params.id, 10), {
          adjustedMinutes, reason, by: req.user.id, role: req.user.role, callerId: req.user.id,
        });
        if (result.notFound)  return res.status(404).json({ error: 'Không tìm thấy dòng chấm công' });
        if (result.locked)    return res.status(409).json({ error: 'Dòng chấm công đã bị khóa, không thể điều chỉnh', code: 'TIMESHEET_LOCKED' });
        if (result.forbidden) return res.status(403).json({ error: 'Không có quyền điều chỉnh chấm công của nhân viên này' });
        auditFromReq(req, { action: 'TIMESHEET_ADJUST', entity: 'Timesheet', entityId: req.params.id, summary: `Điều chỉnh chấm công dòng #${req.params.id}`, metadata: { adjustedMinutes, reason: reason || null } });
        res.json({ message: 'Đã điều chỉnh chấm công' });
      } catch (e) {
        logger.error({ tag: '[TIMESHEET] adjust', err: e, requestId: req.id, userId: req.user?.id ?? null });
        res.status(500).json({ error: e.message });
      }
    },

    approve: async (req, res) => {
      try {
        const { userId, monthYear } = req.body;
        const result = await svc.approve({ userId, monthYear, by: req.user.id, role: req.user.role, callerId: req.user.id });
        if (result.invalidMonth) return res.status(400).json({ error: 'monthYear không hợp lệ. Dạng MM/YYYY' });
        if (result.forbidden)    return res.status(403).json({ error: 'Không có quyền duyệt chấm công của nhân viên này' });
        if (result.noDraftRows)  return res.status(409).json({ error: 'Không có dòng chấm công nào đang chờ duyệt cho tháng này', code: 'NO_DRAFT_ROWS' });
        auditFromReq(req, { action: 'TIMESHEET_APPROVE', entity: 'Timesheet', entityId: `${userId}@${monthYear}`, summary: `Duyệt chấm công NV #${userId} tháng ${monthYear} (${result.count} ngày)`, metadata: { userId, monthYear, count: result.count } });
        res.json({ message: `Đã duyệt ${result.count} ngày công` });
      } catch (e) {
        logger.error({ tag: '[TIMESHEET] approve', err: e, requestId: req.id, userId: req.user?.id ?? null });
        res.status(500).json({ error: e.message });
      }
    },

    lock: async (req, res) => {
      try {
        const { monthYear, userId } = req.body;
        const result = await svc.lock({ monthYear, userId: userId || null, by: req.user.id });
        if (result.invalidMonth)   return res.status(400).json({ error: 'monthYear không hợp lệ. Dạng MM/YYYY' });
        if (result.noApprovedRows) return res.status(409).json({ error: 'Không có dòng chấm công nào đã duyệt để khóa', code: 'NO_APPROVED_ROWS' });
        auditFromReq(req, { action: 'TIMESHEET_LOCK', entity: 'Timesheet', entityId: `${userId || 'ALL'}@${monthYear}`, summary: `Khóa chấm công tháng ${monthYear}${userId ? ` (NV #${userId})` : ' (toàn bộ)'} — ${result.count} ngày`, metadata: { monthYear, userId: userId || null, count: result.count } });
        res.json({ message: `Đã khóa ${result.count} ngày công` });
      } catch (e) {
        logger.error({ tag: '[TIMESHEET] lock', err: e, requestId: req.id, userId: req.user?.id ?? null });
        res.status(500).json({ error: e.message });
      }
    },

    unlock: async (req, res) => {
      try {
        const { monthYear, userId } = req.body;
        const result = await svc.unlock({ monthYear, userId, by: req.user.id });
        if (result.invalidMonth) return res.status(400).json({ error: 'monthYear không hợp lệ. Dạng MM/YYYY' });
        if (result.alreadyPaid)  return res.status(409).json({ error: 'Bảng lương tháng này đã thanh toán, không thể mở khóa chấm công', code: 'PAYROLL_ALREADY_PAID' });
        auditFromReq(req, { action: 'TIMESHEET_UNLOCK', entity: 'Timesheet', entityId: `${userId || 'ALL'}@${monthYear}`, summary: `Mở khóa chấm công tháng ${monthYear}${userId ? ` (NV #${userId})` : ' (toàn bộ)'} — ${result.count} ngày`, metadata: { monthYear, userId: userId || null, count: result.count } });
        res.json({ message: `Đã mở khóa ${result.count} ngày công` });
      } catch (e) {
        logger.error({ tag: '[TIMESHEET] unlock', err: e, requestId: req.id, userId: req.user?.id ?? null });
        res.status(500).json({ error: e.message });
      }
    },
  };
};
