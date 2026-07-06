'use strict';

const logger = require('../../../../utils/logger');
const createWorkTemplatesService = require('../services/workTemplates.service');
const { getPool, sql } = require('../../../database/connection');

const svc = createWorkTemplatesService({ getPool, sql });

async function listTemplates(req, res) {
  try {
    const result = await svc.listTemplates(req.user.id, req.user.role, req.query);
    res.json(result);
  } catch (e) {
    logger.error({ tag: '[V2 GET /templates]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
}

async function createTemplate(req, res) {
  try {
    const result = await svc.createTemplate(req.body || {}, req.user.id);
    if (result.badTitle) return res.status(400).json({ error: 'Tiêu đề không được trống' });
    if (result.badType)  return res.status(400).json({ error: 'Loại task không hợp lệ' });
    res.status(201).json({ data: result.template, message: 'Tạo template thành công' });
  } catch (e) {
    logger.error({ tag: '[V2 POST /templates]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
}

async function getTemplateById(req, res) {
  try {
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: 'ID không hợp lệ' });
    const result = await svc.getTemplateById(id);
    if (result.notFound) return res.status(404).json({ error: 'Không tìm thấy template' });
    res.json(result.template);
  } catch (e) {
    logger.error({ tag: '[V2 GET /templates/:id]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
}

async function updateTemplate(req, res) {
  try {
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: 'ID không hợp lệ' });
    const result = await svc.updateTemplate(id, req.body || {});
    if (result.notFound)  return res.status(404).json({ error: 'Không tìm thấy template' });
    if (result.badTitle)  return res.status(400).json({ error: 'Tiêu đề không được trống' });
    res.json({ message: 'Cập nhật template thành công' });
  } catch (e) {
    logger.error({ tag: '[V2 PUT /templates/:id]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
}

async function deleteTemplate(req, res) {
  try {
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: 'ID không hợp lệ' });
    const result = await svc.deleteTemplate(id);
    if (result.notFound) return res.status(404).json({ error: 'Không tìm thấy template' });
    res.json({ message: 'Đã xóa template' });
  } catch (e) {
    logger.error({ tag: '[V2 DELETE /templates/:id]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
}

async function applyTemplate(req, res) {
  try {
    const templateId = parseInt(req.params.id);
    if (isNaN(templateId)) return res.status(400).json({ error: 'ID không hợp lệ' });
    const { assignedTo, deadline } = req.body || {};
    if (!assignedTo) return res.status(400).json({ error: 'Cần chỉ định người thực hiện' });
    if (!deadline)   return res.status(400).json({ error: 'Cần chỉ định deadline' });
    const result = await svc.applyTemplate(templateId, req.body || {}, req.user.id);
    if (result.notFound) return res.status(404).json({ error: 'Không tìm thấy template' });
    res.status(201).json({ data: result.workItem, message: 'Tạo công việc từ template thành công' });
  } catch (e) {
    logger.error({ tag: '[V2 POST /templates/:id/apply]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
}

module.exports = { listTemplates, createTemplate, getTemplateById, updateTemplate, deleteTemplate, applyTemplate };
