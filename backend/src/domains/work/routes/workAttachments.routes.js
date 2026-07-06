'use strict';

const path    = require('path');
const fs      = require('fs');
const multer  = require('multer');
const { randomUUID } = require('crypto');

const { validate }       = require('../../../validation/middleware');
const { idParams }       = require('../../../validation/common.schema');
const { attachIdParams } = require('../../../validation/workDashboard.schema');
const ctrl = require('../controllers/workAttachments.controller');

const ALLOWED_MIME = new Set([
  'image/jpeg','image/jpg','image/png','image/webp','image/gif',
  'video/mp4','video/mov','video/mpeg','video/quicktime',
  'audio/mpeg','audio/mp4','audio/aac','audio/wav','audio/m4a',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain',
]);
const MAX_SIZE = 50 * 1024 * 1024;

module.exports = function registerWorkAttachments(app, { authMiddleware }) {
  const uploadDir = path.join(__dirname, '../../uploads');
  if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadDir),
    filename: (_req, file, cb) => {
      const rawExt = path.extname(file.originalname).toLowerCase();
      const safeExt = /^\.[a-z0-9]{1,10}$/.test(rawExt) ? rawExt : '';
      cb(null, `attach_${Date.now()}_${randomUUID()}${safeExt}`);
    },
  });

  const upload = multer({
    storage,
    limits: { fileSize: MAX_SIZE },
    fileFilter: (_req, file, cb) => {
      if (ALLOWED_MIME.has(file.mimetype)) return cb(null, true);
      const err = new Error('Định dạng file không được hỗ trợ');
      err.code = 'INVALID_FILE_TYPE';
      cb(err);
    },
  });

  app.get('/api/v2/work/items/:id/attachments',   authMiddleware, validate({ params: idParams }),     ctrl.listAttachments);
  app.post('/api/v2/work/items/:id/attachments',  authMiddleware, validate({ params: idParams }), upload.single('file'), ctrl.createAttachment);
  app.delete('/api/v2/work/attachments/:attachId', authMiddleware, validate({ params: attachIdParams }), ctrl.deleteAttachment);
};
