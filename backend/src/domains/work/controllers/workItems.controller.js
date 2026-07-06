'use strict';

const logger = require('../../../../utils/logger');
const createWorkItemsService = require('../services/workItems.service');
const { getPool, sql } = require('../../../database/connection');
const { auditFromReq } = require('../../../audit/audit');

module.exports = function createWorkItemsController({ broadcastNotification }) {
  const svc = createWorkItemsService({ getPool, sql, broadcastNotification });

  async function listItems(req, res) {
    try {
      const items = await svc.listItems(req.user.id, req.user.role, req.query);
      res.json(items);
    } catch (e) {
      logger.error({ tag: '[V2 GET /work/items]', err: e, requestId: req.id, userId: req.user?.id ?? null });
      res.status(500).json({ error: e.message });
    }
  }

  async function createItem(req, res) {
    try {
      const result = await svc.createItem(req.body, req.user.id, req.user.role);
      if (result.badTitle)   return res.status(400).json({ error: 'Tiêu đề không được để trống' });
      if (result.badType)    return res.status(400).json({ error: 'Loại công việc không hợp lệ' });
      if (result.forbidden)  return res.status(403).json({ error: 'Không có quyền tạo loại công việc này' });
      if (result.badAssignee)return res.status(400).json({ error: 'Người được giao không hợp lệ cho loại công việc này' });
      if (result.wrongDept)  return res.status(403).json({ error: 'Chỉ có thể giao việc cho nhân viên trong phòng ban của bạn' });
      auditFromReq(req, { action: 'WORKITEM_CREATE', entity: 'WorkItem', entityId: result.item?.id, summary: `Tạo ${result.item?.itemType || 'công việc'} ${result.item?.itemCode || ''} — ${result.item?.title || ''}`.trim(), metadata: { itemType: result.item?.itemType, assignedTo: result.item?.assignedTo ?? null } });
      res.status(201).json(result.item);
    } catch (e) {
      logger.error({ tag: '[V2 POST /work/items]', err: e, requestId: req.id, userId: req.user?.id ?? null });
      res.status(500).json({ error: e.message });
    }
  }

  async function getItemById(req, res) {
    try {
      const itemId = parseInt(req.params.id);
      if (isNaN(itemId)) return res.status(400).json({ error: 'ID không hợp lệ' });
      const result = await svc.getItemById(itemId, req.user.id, req.user.role);
      if (result.notFound)  return res.status(404).json({ error: 'Không tìm thấy công việc' });
      if (result.forbidden) return res.status(403).json({ error: 'Không có quyền' });
      res.json(result.item);
    } catch (e) {
      logger.error({ tag: '[V2 GET /work/items/:id]', err: e, requestId: req.id, userId: req.user?.id ?? null });
      res.status(500).json({ error: e.message });
    }
  }

  async function updateItem(req, res) {
    try {
      const itemId = parseInt(req.params.id);
      if (isNaN(itemId)) return res.status(400).json({ error: 'ID không hợp lệ' });
      const result = await svc.updateItem(itemId, req.body, req.user.id, req.user.role);
      if (result.notFound)    return res.status(404).json({ error: 'Không tìm thấy' });
      if (result.forbidden)   return res.status(403).json({ error: 'Không có quyền chỉnh sửa' });
      if (result.terminal)    return res.status(400).json({ error: 'Không thể chỉnh sửa công việc đã kết thúc' });
      if (result.badPriority) return res.status(400).json({ error: 'Priority không hợp lệ' });
      if (result.noChanges)   return res.status(400).json({ error: 'Không có thông tin cần cập nhật' });
      res.json({ ok: true });
    } catch (e) {
      logger.error({ tag: '[V2 PUT /work/items/:id]', err: e, requestId: req.id, userId: req.user?.id ?? null });
      res.status(500).json({ error: e.message });
    }
  }

  async function deleteItem(req, res) {
    try {
      const itemId = parseInt(req.params.id);
      if (isNaN(itemId)) return res.status(400).json({ error: 'ID không hợp lệ' });
      const result = await svc.deleteItem(itemId, req.user.id);
      if (result.notFound) return res.status(404).json({ error: 'Không tìm thấy' });
      auditFromReq(req, { action: 'WORKITEM_DELETE', entity: 'WorkItem', entityId: itemId, summary: `Xóa công việc #${itemId}` });
      res.json({ ok: true });
    } catch (e) {
      logger.error({ tag: '[V2 DELETE /work/items/:id]', err: e, requestId: req.id, userId: req.user?.id ?? null });
      res.status(500).json({ error: e.message });
    }
  }

  // ── Status transitions ─────────────────────────────────────────────

  function _handleTransition(result, res) {
    if (result.notFound)        return res.status(404).json({ error: 'Không tìm thấy công việc' });
    if (result.forbidden)       return res.status(403).json({ error: 'Bạn không được giao công việc này' });
    if (result.invalidTransition) return res.status(400).json({ error: `Không thể chuyển trạng thái từ ${result.from} sang ${result.to}` });
    return null;
  }

  async function acceptItem(req, res) {
    try {
      const r = await svc.accept(parseInt(req.params.id), req.user.id, req.user.role);
      if (_handleTransition(r, res)) return;
      res.json({ ok: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
  }

  async function startItem(req, res) {
    try {
      const r = await svc.start(parseInt(req.params.id), req.user.id, req.user.role);
      if (_handleTransition(r, res)) return;
      res.json({ ok: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
  }

  async function pauseItem(req, res) {
    try {
      const { note } = req.body || {};
      const r = await svc.pause(parseInt(req.params.id), req.user.id, req.user.role, note);
      if (_handleTransition(r, res)) return;
      res.json({ ok: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
  }

  async function resumeItem(req, res) {
    try {
      const r = await svc.resume(parseInt(req.params.id), req.user.id, req.user.role);
      if (_handleTransition(r, res)) return;
      res.json({ ok: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
  }

  async function submitItem(req, res) {
    try {
      const { note } = req.body || {};
      const r = await svc.submit(parseInt(req.params.id), req.user.id, req.user.role, note);
      if (_handleTransition(r, res)) return;
      res.json({ ok: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
  }

  async function requestRework(req, res) {
    try {
      const { note } = req.body || {};
      const r = await svc.requestRework(parseInt(req.params.id), req.user.id, req.user.role, note);
      if (_handleTransition(r, res)) return;
      res.json({ ok: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
  }

  async function reviewItem(req, res) {
    try {
      const { score, note } = req.body || {};
      const scoreVal = score !== undefined ? parseInt(score) : null;
      if (scoreVal !== null && (scoreVal < 1 || scoreVal > 5)) return res.status(400).json({ error: 'Điểm đánh giá phải từ 1 đến 5' });
      const r = await svc.reviewItem(parseInt(req.params.id), req.user.id, req.user.role, score, note);
      if (_handleTransition(r, res)) return;
      if (r.badScore) return res.status(400).json({ error: 'Điểm đánh giá phải từ 1 đến 5' });
      auditFromReq(req, { action: 'WORKITEM_REVIEW', entity: 'WorkItem', entityId: req.params.id, summary: `Nghiệm thu công việc #${req.params.id}`, metadata: { score: scoreVal } });
      res.json({ ok: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
  }

  async function closeItem(req, res) {
    try {
      const r = await svc.close(parseInt(req.params.id), req.user.id, req.user.role);
      if (_handleTransition(r, res)) return;
      auditFromReq(req, { action: 'WORKITEM_CLOSE', entity: 'WorkItem', entityId: req.params.id, summary: `Đóng công việc #${req.params.id}` });
      res.json({ ok: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
  }

  async function cancelItem(req, res) {
    try {
      const { note } = req.body || {};
      const r = await svc.cancel(parseInt(req.params.id), req.user.id, req.user.role, note);
      if (_handleTransition(r, res)) return;
      auditFromReq(req, { action: 'WORKITEM_CANCEL', entity: 'WorkItem', entityId: req.params.id, summary: `Hủy công việc #${req.params.id}`, metadata: { note: note || null } });
      res.json({ ok: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
  }

  async function createQuickTask(req, res) {
    try {
      const result = await svc.createQuickTask(req.body, req.user.id, req.user.role);
      if (result.badTitle)    return res.status(400).json({ error: 'Tiêu đề không được để trống' });
      if (result.forbidden)   return res.status(403).json({ error: 'Không có quyền thực hiện hành động này' });
      if (result.badAssignee) return res.status(400).json({ error: 'Người được giao không hợp lệ' });
      if (result.wrongDept)   return res.status(403).json({ error: 'Chỉ có thể giao nhiệm vụ cho nhân viên trong phòng ban của bạn' });
      res.status(201).json(result.item);
    } catch (e) {
      logger.error({ tag: '[V2 POST /work/items/quick-task]', err: e, requestId: req.id, userId: req.user?.id ?? null });
      res.status(500).json({ error: e.message });
    }
  }

  async function declineItem(req, res) {
    try {
      const { note } = req.body || {};
      const r = await svc.decline(parseInt(req.params.id), req.user.id, req.user.role, note);
      if (_handleTransition(r, res)) return;
      res.json({ ok: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
  }

  async function reassignItem(req, res) {
    try {
      const itemId = parseInt(req.params.id);
      const { assignedTo } = req.body || {};
      if (!assignedTo) return res.status(400).json({ error: 'Thiếu assignedTo' });
      const result = await svc.reassign(itemId, assignedTo, req.user.id, req.user.role);
      if (result.notFound)     return res.status(404).json({ error: 'Không tìm thấy' });
      if (result.terminal)     return res.status(400).json({ error: 'Không thể giao lại công việc đã kết thúc' });
      if (result.userNotFound) return res.status(404).json({ error: 'Người dùng không tồn tại' });
      if (result.forbidden)    return res.status(403).json({ error: 'Không có quyền giao lại công việc này' });
      if (result.wrongDept)    return res.status(403).json({ error: 'Chỉ có thể giao cho nhân viên trong phòng ban của bạn' });
      auditFromReq(req, { action: 'WORKITEM_REASSIGN', entity: 'WorkItem', entityId: itemId, summary: `Giao lại công việc #${itemId} cho NV #${assignedTo}`, metadata: { assignedTo } });
      res.json({ ok: true });
    } catch (e) {
      logger.error({ tag: '[V2 POST /work/items/:id/reassign]', err: e, requestId: req.id, userId: req.user?.id ?? null });
      res.status(500).json({ error: e.message });
    }
  }

  async function assignItem(req, res) {
    try {
      const itemId = parseInt(req.params.id);
      const { assignedTo } = req.body || {};
      if (!assignedTo) return res.status(400).json({ error: 'Thiếu assignedTo' });
      const result = await svc.assignItem(itemId, req.user.id, req.user.role, assignedTo);
      if (result.notFound)     return res.status(404).json({ error: 'Không tìm thấy' });
      if (result.userNotFound) return res.status(404).json({ error: 'Người dùng không tồn tại' });
      if (result.forbidden)    return res.status(403).json({ error: 'Không có quyền giao công việc này' });
      if (result.wrongDept)    return res.status(403).json({ error: 'Chỉ có thể giao cho nhân viên trong phòng ban của bạn' });
      auditFromReq(req, { action: 'WORKITEM_ASSIGN', entity: 'WorkItem', entityId: itemId, summary: `Giao công việc #${itemId} cho NV #${assignedTo}`, metadata: { assignedTo } });
      res.json({ ok: true });
    } catch (e) {
      logger.error({ tag: '[V2 POST /work/items/:id/assign]', err: e, requestId: req.id, userId: req.user?.id ?? null });
      res.status(500).json({ error: e.message });
    }
  }

  async function updateProgress(req, res) {
    try {
      const itemId = parseInt(req.params.id);
      const pct = parseInt(req.body?.progress);
      if (isNaN(pct) || pct < 0 || pct > 100) return res.status(400).json({ error: 'Tiến độ phải từ 0 đến 100' });
      const result = await svc.updateProgress(itemId, req.user.id, req.user.role, pct);
      if (result.notFound)  return res.status(404).json({ error: 'Không tìm thấy' });
      if (result.forbidden) return res.status(403).json({ error: 'Không có quyền cập nhật tiến độ' });
      res.json({ ok: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
  }

  async function getHistory(req, res) {
    try {
      const result = await svc.getHistory(parseInt(req.params.id), req.user.id, req.user.role);
      if (result.notFound)  return res.status(404).json({ error: 'Không tìm thấy công việc' });
      if (result.forbidden) return res.status(403).json({ error: 'Không có quyền' });
      res.json(result.records);
    } catch (e) { res.status(500).json({ error: e.message }); }
  }

  async function getExtensions(req, res) {
    try {
      const result = await svc.getExtensions(parseInt(req.params.id), req.user.id, req.user.role);
      if (result.notFound)  return res.status(404).json({ error: 'Không tìm thấy công việc' });
      if (result.forbidden) return res.status(403).json({ error: 'Không có quyền' });
      res.json(result.records);
    } catch (e) { res.status(500).json({ error: e.message }); }
  }

  async function requestExtension(req, res) {
    try {
      const itemId = parseInt(req.params.id);
      const { reason, newDeadline } = req.body || {};
      if (!reason || !String(reason).trim()) return res.status(400).json({ error: 'Thiếu lý do gia hạn' });
      if (!newDeadline) return res.status(400).json({ error: 'Thiếu hạn mới' });
      const nd = new Date(newDeadline);
      if (isNaN(nd.getTime())) return res.status(400).json({ error: 'Hạn mới không hợp lệ' });
      const result = await svc.requestExtension(itemId, req.user.id, req.user.role, reason, newDeadline);
      if (result.notFound)  return res.status(404).json({ error: 'Không tìm thấy' });
      if (result.terminal)  return res.status(409).json({ error: `Không thể gia hạn công việc đã ${result.status === 'CANCELLED' ? 'bị hủy' : result.status === 'COMPLETED' ? 'hoàn thành' : 'đóng'}.`, code: 'WORK_ITEM_TERMINAL_STATE' });
      if (result.forbidden) return res.status(403).json({ error: 'Không có quyền yêu cầu gia hạn' });
      res.json({ ok: true });
    } catch (e) {
      logger.error({ tag: '[V2 POST /work/items/:id/extensions]', err: e, requestId: req.id, userId: req.user?.id ?? null });
      res.status(500).json({ error: e.message });
    }
  }

  async function reviewExtension(req, res) {
    try {
      const itemId = parseInt(req.params.id);
      const extId  = parseInt(req.params.eid);
      const { action, note } = req.body || {};
      if (!['APPROVE','REJECT'].includes(action)) return res.status(400).json({ error: 'action phải là APPROVE hoặc REJECT' });
      const result = await svc.reviewExtension(itemId, extId, req.user.id, req.user.role, action, note);
      if (result.notFound) return res.status(404).json({ error: 'Không tìm thấy yêu cầu gia hạn' });
      auditFromReq(req, { action: action === 'APPROVE' ? 'WORKITEM_EXTENSION_APPROVE' : 'WORKITEM_EXTENSION_REJECT', entity: 'WorkItem', entityId: itemId, summary: `${action === 'APPROVE' ? 'Duyệt' : 'Từ chối'} gia hạn công việc #${itemId} (ext #${extId})`, metadata: { extId, action } });
      res.json({ ok: true });
    } catch (e) {
      logger.error({ tag: '[V2 PUT /work/items/:id/extensions/:eid]', err: e, requestId: req.id, userId: req.user?.id ?? null });
      res.status(500).json({ error: e.message });
    }
  }

  async function listAssignableUsers(req, res) {
    try {
      const users = await svc.listAssignableUsers(req.user.id, req.user.role);
      res.json(users);
    } catch (e) {
      logger.error({ tag: '[V2 GET /work/assignable-users]', err: e, requestId: req.id, userId: req.user?.id ?? null });
      res.status(500).json({ error: e.message });
    }
  }

  return {
    listItems, createItem, createQuickTask, getItemById, updateItem, deleteItem,
    acceptItem, startItem, pauseItem, resumeItem, submitItem, requestRework, reviewItem, closeItem, cancelItem,
    declineItem, reassignItem,
    assignItem, updateProgress, getHistory, getExtensions, requestExtension, reviewExtension,
    listAssignableUsers,
  };
};
