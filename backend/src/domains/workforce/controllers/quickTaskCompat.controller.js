'use strict';
const logger = require('../../../../utils/logger');

function sendTransition(result, res) {
  if (result.notFound)          return res.status(404).json({ error: 'Không tìm thấy công việc' });
  if (result.forbidden)         return res.status(403).json({ error: 'Bạn không có quyền thực hiện hành động này' });
  if (result.invalidTransition) return res.status(409).json({ error: `Không thể chuyển trạng thái từ ${result.from} sang ${result.to}` });
  return null;
}

module.exports = function createQuickTaskCompatController(qtSvc) {
  return {
    // ── Employee ─────────────────────────────────────────────────────
    getMyTasks: async (req, res) => {
      try { res.json(await qtSvc.getMyTasks(req.user.id)); }
      catch (e) { logger.error({ tag: '[TASKS] getMyTasks', err: e }); res.status(500).json({ error: e.message }); }
    },

    getTaskDetail: async (req, res) => {
      try {
        const result = await qtSvc.getTaskDetail(parseInt(req.params.id), req.user.id, req.user.role);
        if (result.notFound)  return res.status(404).json({ error: 'Không tìm thấy công việc' });
        if (result.forbidden) return res.status(403).json({ error: 'Bạn không có quyền xem công việc này' });
        res.json(result.task);
      } catch (e) { logger.error({ tag: '[TASKS] getTaskDetail', err: e }); res.status(500).json({ error: e.message }); }
    },

    start: async (req, res) => {
      try {
        const r = await qtSvc.start(parseInt(req.params.id), req.user.id, req.user.role);
        if (sendTransition(r, res)) return;
        res.json({ message: 'Đã bắt đầu công việc' });
      } catch (e) { res.status(500).json({ error: e.message }); }
    },

    pause: async (req, res) => {
      try {
        const r = await qtSvc.pause(parseInt(req.params.id), req.user.id, req.user.role, req.body.note);
        if (sendTransition(r, res)) return;
        res.json({ message: 'Đã tạm dừng công việc' });
      } catch (e) { res.status(500).json({ error: e.message }); }
    },

    complete: async (req, res) => {
      try {
        const r = await qtSvc.complete(parseInt(req.params.id), req.user.id, req.user.role, req.body.note);
        if (sendTransition(r, res)) return;
        res.json({ message: 'Đã gửi xem xét hoàn thành' });
      } catch (e) { res.status(500).json({ error: e.message }); }
    },

    cancel: async (req, res) => {
      try {
        const r = await qtSvc.cancel(parseInt(req.params.id), req.user.id, req.user.role, req.body.note);
        if (sendTransition(r, res)) return;
        res.json({ message: 'Đã hủy công việc' });
      } catch (e) { res.status(500).json({ error: e.message }); }
    },

    // ── Admin ─────────────────────────────────────────────────────────
    listAdminTasks: async (req, res) => {
      try { res.json(await qtSvc.getAdminTasks(req.query)); }
      catch (e) { logger.error({ tag: '[TASKS] listAdminTasks', err: e }); res.status(500).json({ error: e.message }); }
    },

    getAdminTaskDetail: async (req, res) => {
      try {
        const result = await qtSvc.getTaskDetail(parseInt(req.params.id), req.user.id, req.user.role);
        if (result.notFound)  return res.status(404).json({ error: 'Không tìm thấy' });
        if (result.forbidden) return res.status(403).json({ error: 'Không có quyền' });
        res.json(result.task);
      } catch (e) { res.status(500).json({ error: e.message }); }
    },

    createTask: async (req, res) => {
      try {
        const result = await qtSvc.create(req.body, req.user.id, req.user.role);
        if (result.badTitle)    return res.status(400).json({ error: 'Tiêu đề không được để trống' });
        if (result.badAssignee) return res.status(400).json({ error: 'Người được giao không hợp lệ' });
        if (result.wrongDept)   return res.status(403).json({ error: 'Chỉ có thể giao cho nhân viên trong phòng ban' });
        res.status(201).json(result.item);
      } catch (e) { logger.error({ tag: '[TASKS] createTask', err: e }); res.status(500).json({ error: e.message }); }
    },

    updateTask: async (req, res) => {
      try {
        const result = await qtSvc.updateTask(parseInt(req.params.id), req.body, req.user.id, req.user.role);
        if (result.notFound)  return res.status(404).json({ error: 'Không tìm thấy' });
        if (result.forbidden) return res.status(403).json({ error: 'Không có quyền chỉnh sửa' });
        if (result.terminal)  return res.status(400).json({ error: 'Không thể chỉnh sửa công việc đã kết thúc' });
        if (result.noChanges) return res.status(400).json({ error: 'Không có thay đổi' });
        res.json({ ok: true });
      } catch (e) { res.status(500).json({ error: e.message }); }
    },

    softDelete: async (req, res) => {
      try {
        const result = await qtSvc.softDelete(parseInt(req.params.id), req.user.id);
        if (result.notFound) return res.status(404).json({ error: 'Không tìm thấy' });
        res.json({ ok: true });
      } catch (e) { res.status(500).json({ error: e.message }); }
    },

    // ── Leader ─────────────────────────────────────────────────────────
    getLeaderMyTasks: async (req, res) => {
      try { res.json(await qtSvc.getLeaderMyTasks(req.user.id)); }
      catch (e) { logger.error({ tag: '[TASKS] getLeaderMyTasks', err: e }); res.status(500).json({ error: e.message }); }
    },

    getLeaderTeamTasks: async (req, res) => {
      try { res.json(await qtSvc.getLeaderTeamTasks(req.user.id)); }
      catch (e) { logger.error({ tag: '[TASKS] getLeaderTeamTasks', err: e }); res.status(500).json({ error: e.message }); }
    },

    acceptTask: async (req, res) => {
      try {
        const r = await qtSvc.accept(parseInt(req.params.id), req.user.id, req.user.role);
        if (sendTransition(r, res)) return;
        res.json({ message: 'Đã tiếp nhận công việc' });
      } catch (e) { res.status(500).json({ error: e.message }); }
    },
  };
};
