'use strict';

const path   = require('path');
const fs     = require('fs');
const logger = require('../../../../utils/logger');
const createWorkAttachmentsService = require('../services/workAttachments.service');
const { getPool, sql } = require('../../../database/connection');

const svc = createWorkAttachmentsService({ getPool, sql });

function resolveFileType(mime) {
  if (!mime) return 'OTHER';
  if (mime.startsWith('image/'))  return 'IMAGE';
  if (mime.startsWith('video/'))  return 'VIDEO';
  if (mime.startsWith('audio/'))  return 'AUDIO';
  if (
    mime.includes('pdf') || mime.includes('word') ||
    mime.includes('excel') || mime.includes('spreadsheet') ||
    mime === 'text/plain'
  ) return 'DOC';
  return 'OTHER';
}

const uploadDir = path.join(__dirname, '../../uploads');

async function listAttachments(req, res) {
  try {
    const workItemId = parseInt(req.params.id);
    if (isNaN(workItemId)) return res.status(400).json({ error: 'ID không hợp lệ' });
    const result = await svc.listAttachments(workItemId);
    if (result.notFound) return res.status(404).json({ error: 'Không tìm thấy công việc' });
    res.json(result.attachments);
  } catch (e) {
    logger.error({ tag: '[V2 GET /attachments]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
}

async function createAttachment(req, res) {
  try {
    const workItemId = parseInt(req.params.id);
    if (isNaN(workItemId)) return res.status(400).json({ error: 'ID không hợp lệ' });
    if (!req.file) return res.status(400).json({ error: 'Không có file được gửi lên' });

    const fileType = resolveFileType(req.file.mimetype);
    const fileUri  = `/uploads/${req.file.filename}`;
    const file = {
      originalname: req.file.originalname,
      size:         req.file.size,
      mimetype:     req.file.mimetype,
      filename:     req.file.filename,
      path:         req.file.path,
      fileUri,
      fileType,
    };

    const result = await svc.createAttachment(workItemId, req.user.id, file, req.body || {});
    if (result.notFound) {
      fs.unlink(req.file.path, () => {});
      return res.status(404).json({ error: 'Không tìm thấy công việc' });
    }
    res.status(201).json({ data: result.attachment, message: 'Upload thành công' });
  } catch (e) {
    if (req.file?.path) fs.unlink(req.file.path, () => {});
    logger.error({ tag: '[V2 POST /attachments]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    if (e.code === 'INVALID_FILE_TYPE') return res.status(400).json({ error: e.message });
    if (e.code === 'LIMIT_FILE_SIZE')   return res.status(400).json({ error: 'File quá lớn (tối đa 50MB)' });
    res.status(500).json({ error: e.message });
  }
}

async function deleteAttachment(req, res) {
  try {
    const attachId = parseInt(req.params.attachId);
    if (isNaN(attachId)) return res.status(400).json({ error: 'ID không hợp lệ' });
    const result = await svc.deleteAttachment(attachId, req.user.id, req.user.role);
    if (result.notFound)  return res.status(404).json({ error: 'Không tìm thấy file' });
    if (result.forbidden) return res.status(403).json({ error: 'Bạn không có quyền xóa file này' });
    if (result.fileUri && result.fileUri.startsWith('/uploads/')) {
      const absPath = path.join(uploadDir, path.basename(result.fileUri));
      fs.unlink(absPath, () => {});
    }
    res.json({ message: 'Đã xóa file' });
  } catch (e) {
    logger.error({ tag: '[V2 DELETE /attachments]', err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
}

module.exports = { listAttachments, createAttachment, deleteAttachment };
