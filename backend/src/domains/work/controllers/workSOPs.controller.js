'use strict';

const logger = require('../../../../utils/logger');
const createWorkSOPsService = require('../services/workSOPs.service');
const { getPool, sql } = require('../../../database/connection');

const svc = createWorkSOPsService({ getPool, sql });

async function getSOP(req, res) {
  try {
    const workItemId = parseInt(req.params.id);
    if (isNaN(workItemId)) return res.status(400).json({ error: 'ID không hợp lệ' });
    const result = await svc.getSOP(workItemId);
    if (result.notFound) return res.status(404).json({ error: 'Không tìm thấy công việc' });
    res.json(result.sop);
  } catch (e) {
    logger.error({ tag: '[V2 GET /sop]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
}

async function createSOP(req, res) {
  try {
    const workItemId = parseInt(req.params.id);
    if (isNaN(workItemId)) return res.status(400).json({ error: 'ID không hợp lệ' });
    const { title, content } = req.body || {};
    const result = await svc.createSOP(workItemId, title, content, req.user.id);
    if (result.notFound)      return res.status(404).json({ error: 'Không tìm thấy công việc' });
    if (result.alreadyExists) return res.status(409).json({ error: 'SOP đã tồn tại. Dùng PATCH để cập nhật.' });
    res.status(201).json({ data: result.sop, message: 'Tạo SOP thành công' });
  } catch (e) {
    logger.error({ tag: '[V2 POST /sop]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
}

async function updateSOP(req, res) {
  try {
    const workItemId = parseInt(req.params.id);
    if (isNaN(workItemId)) return res.status(400).json({ error: 'ID không hợp lệ' });
    const { title, content } = req.body || {};
    const result = await svc.updateSOP(workItemId, title, content, req.user.id);
    if (result.notFound) return res.status(404).json({ error: 'Chưa có SOP. Dùng POST để tạo mới.' });
    res.json({ data: result.sop, message: `Cập nhật SOP thành công (v${result.newVersion})` });
  } catch (e) {
    logger.error({ tag: '[V2 PATCH /sop]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
}

async function deleteSOP(req, res) {
  try {
    const workItemId = parseInt(req.params.id);
    if (isNaN(workItemId)) return res.status(400).json({ error: 'ID không hợp lệ' });
    const result = await svc.deleteSOP(workItemId);
    if (result.notFound) return res.status(404).json({ error: 'Không tìm thấy SOP' });
    res.json({ message: 'Đã xóa SOP' });
  } catch (e) {
    logger.error({ tag: '[V2 DELETE /sop]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
}

module.exports = { getSOP, createSOP, updateSOP, deleteSOP };
