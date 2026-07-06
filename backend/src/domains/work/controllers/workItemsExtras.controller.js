'use strict';

const logger = require('../../../../utils/logger');
const createWorkItemsExtrasService = require('../services/workItemsExtras.service');
const { getPool, sql } = require('../../../database/connection');

const svc = createWorkItemsExtrasService({ getPool, sql });

// ── Comments ────────────────────────────────────────────────────────

async function getComments(req, res) {
  try {
    const itemId = parseInt(req.params.id);
    if (isNaN(itemId)) return res.status(400).json({ error: 'ID khong hop le' });
    const result = await svc.getComments(itemId, req.user.id, req.user.role);
    if (result.notFound)  return res.status(404).json({ error: 'Khong tim thay cong viec' });
    if (result.forbidden) return res.status(403).json({ error: 'Khong co quyen' });
    res.json(result.comments);
  } catch (e) {
    logger.error({ tag: '[V2 GET /work/items/:id/comments]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
}

async function createComment(req, res) {
  try {
    const itemId = parseInt(req.params.id);
    if (isNaN(itemId)) return res.status(400).json({ error: 'ID khong hop le' });
    const { content, parentId } = req.body || {};
    if (!content || !String(content).trim()) return res.status(400).json({ error: 'Noi dung binh luan khong duoc de trong' });
    const result = await svc.createComment(itemId, req.user.id, req.user.role, content, parentId);
    if (result.notFound)  return res.status(404).json({ error: 'Khong tim thay cong viec' });
    if (result.forbidden) return res.status(403).json({ error: 'Khong co quyen' });
    res.status(201).json(result.comment);
  } catch (e) {
    logger.error({ tag: '[V2 POST /work/items/:id/comments]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
}

async function updateComment(req, res) {
  try {
    const itemId    = parseInt(req.params.id);
    const commentId = parseInt(req.params.cid);
    const { content } = req.body || {};
    if (!content || !String(content).trim()) return res.status(400).json({ error: 'Noi dung khong duoc de trong' });
    const result = await svc.updateComment(itemId, commentId, req.user.id, req.user.role, content);
    if (result.notFound)  return res.status(404).json({ error: 'Khong tim thay binh luan' });
    if (result.forbidden) return res.status(403).json({ error: 'Chi co the sua binh luan cua chinh minh' });
    res.json({ ok: true });
  } catch (e) {
    logger.error({ tag: '[V2 PUT /work/items/:id/comments/:cid]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(e.statusCode || 500).json({ error: e.message });
  }
}

async function deleteComment(req, res) {
  try {
    const itemId    = parseInt(req.params.id);
    const commentId = parseInt(req.params.cid);
    const result = await svc.deleteComment(itemId, commentId, req.user.id, req.user.role);
    if (result.notFound)  return res.status(404).json({ error: 'Khong tim thay binh luan' });
    if (result.forbidden) return res.status(403).json({ error: 'Khong co quyen xoa binh luan nay' });
    res.json({ ok: true });
  } catch (e) {
    logger.error({ tag: '[V2 DELETE /work/items/:id/comments/:cid]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(e.statusCode || 500).json({ error: e.message });
  }
}

// ── Checklists ──────────────────────────────────────────────────────

async function getChecklists(req, res) {
  try {
    const itemId = parseInt(req.params.id);
    if (isNaN(itemId)) return res.status(400).json({ error: 'ID khong hop le' });
    const result = await svc.getChecklists(itemId, req.user.id, req.user.role);
    if (result.notFound)  return res.status(404).json({ error: 'Khong tim thay cong viec' });
    if (result.forbidden) return res.status(403).json({ error: 'Khong co quyen' });
    res.json(result.checklists);
  } catch (e) {
    logger.error({ tag: '[V2 GET /work/items/:id/checklists]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(e.statusCode || 500).json({ error: e.message });
  }
}

async function createChecklist(req, res) {
  try {
    const itemId = parseInt(req.params.id);
    if (isNaN(itemId)) return res.status(400).json({ error: 'ID khong hop le' });
    const { title } = req.body || {};
    if (!title || !String(title).trim()) return res.status(400).json({ error: 'Ten checklist khong duoc de trong' });
    const result = await svc.createChecklist(itemId, req.user.id, req.user.role, title);
    if (result.notFound)  return res.status(404).json({ error: 'Khong tim thay cong viec' });
    if (result.forbidden) return res.status(403).json({ error: 'Khong co quyen' });
    res.status(201).json(result.checklist);
  } catch (e) {
    logger.error({ tag: '[V2 POST /work/items/:id/checklists]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(e.statusCode || 500).json({ error: e.message });
  }
}

async function updateChecklist(req, res) {
  try {
    const clId = parseInt(req.params.cid);
    const { title } = req.body || {};
    if (!title || !String(title).trim()) return res.status(400).json({ error: 'Ten khong duoc de trong' });
    const result = await svc.updateChecklist(clId, req.user.id, req.user.role, title);
    if (result.notFound)  return res.status(404).json({ error: 'Khong tim thay checklist' });
    if (result.forbidden) return res.status(403).json({ error: 'Khong co quyen' });
    res.json({ ok: true });
  } catch (e) {
    logger.error({ tag: '[V2 PUT /work/items/:id/checklists/:cid]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
}

async function deleteChecklist(req, res) {
  try {
    const clId = parseInt(req.params.cid);
    const result = await svc.deleteChecklist(clId, req.user.id, req.user.role);
    if (result.notFound)  return res.status(404).json({ error: 'Khong tim thay checklist' });
    if (result.forbidden) return res.status(403).json({ error: 'Khong co quyen' });
    res.json({ ok: true });
  } catch (e) {
    logger.error({ tag: '[V2 DELETE /work/items/:id/checklists/:cid]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
}

async function createChecklistItem(req, res) {
  try {
    const itemId = parseInt(req.params.id);
    const clId   = parseInt(req.params.cid);
    const { title } = req.body || {};
    if (!title || !String(title).trim()) return res.status(400).json({ error: 'Noi dung muc khong duoc de trong' });
    const result = await svc.createChecklistItem(itemId, clId, req.user.id, req.user.role, title);
    if (result.notFound || result.clNotFound) return res.status(404).json({ error: 'Khong tim thay checklist' });
    if (result.forbidden) return res.status(403).json({ error: 'Khong co quyen' });
    res.status(201).json(result.item);
  } catch (e) {
    logger.error({ tag: '[V2 POST /work/items/:id/checklists/:cid/items]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(e.statusCode || 500).json({ error: e.message });
  }
}

async function updateChecklistItem(req, res) {
  try {
    const iid = parseInt(req.params.iid);
    const { isChecked, title } = req.body || {};
    const result = await svc.updateChecklistItem(iid, req.user.id, req.user.role, { isChecked, title });
    if (result.forbidden) return res.status(403).json({ error: 'Khong co quyen' });
    if (result.noChanges) return res.status(400).json({ error: 'Khong co gi de cap nhat' });
    if (result.notFound)  return res.status(404).json({ error: 'Khong tim thay muc' });
    res.json({ ok: true });
  } catch (e) {
    logger.error({ tag: '[V2 PUT /work/items/:id/checklists/:cid/items/:iid]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
}

async function deleteChecklistItem(req, res) {
  try {
    const iid = parseInt(req.params.iid);
    const result = await svc.deleteChecklistItem(iid, req.user.id, req.user.role);
    if (result.notFound)  return res.status(404).json({ error: 'Khong tim thay muc' });
    if (result.forbidden) return res.status(403).json({ error: 'Khong co quyen' });
    res.json({ ok: true });
  } catch (e) {
    logger.error({ tag: '[V2 DELETE /work/items/:id/checklists/:cid/items/:iid]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
}

module.exports = {
  getComments, createComment, updateComment, deleteComment,
  getChecklists, createChecklist, updateChecklist, deleteChecklist,
  createChecklistItem, updateChecklistItem, deleteChecklistItem,
};
