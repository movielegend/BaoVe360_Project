const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { randomUUID } = require('crypto');

const uploadDir = path.join(__dirname, '../../uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const ALLOWED_UPLOAD_MIME = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const MAX_UPLOAD_SIZE_BYTES = 5 * 1024 * 1024;

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const rawExt = path.extname(file.originalname).toLowerCase();
    const safeExt = /^\.[a-z0-9]{1,10}$/.test(rawExt) ? rawExt : '.jpg';
    cb(null, `${Date.now()}_${randomUUID()}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_UPLOAD_SIZE_BYTES },
  fileFilter: (req, file, cb) => {
    if (ALLOWED_UPLOAD_MIME.has(file.mimetype)) return cb(null, true);
    const err = new Error('Chỉ chấp nhận ảnh JPEG, PNG hoặc WebP');
    err.code = 'INVALID_FILE_TYPE';
    cb(err);
  },
});

const uploadMemory = multer({ storage: multer.memoryStorage() });

function toUploadRelativePath(filePath) {
  if (!filePath) return null;
  const basename = path.basename(String(filePath));
  return basename ? `/uploads/${basename}` : null;
}

function resolveUploadAbsolutePath(filePath) {
  if (!filePath) return null;
  const trimmed = String(filePath).trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/uploads/')) {
    const basename = path.basename(trimmed);
    return basename ? path.join(uploadDir, basename) : null;
  }
  if (path.isAbsolute(trimmed)) return trimmed;
  return null;
}

function safeDeleteUploadFile(filePath) {
  const absPath = resolveUploadAbsolutePath(filePath);
  if (!absPath) return;
  try {
    if (fs.existsSync(absPath)) fs.unlinkSync(absPath);
  } catch {}
}

function saveBase64UploadPhoto(photoUri, userId, prefix = 'checkin') {
  if (!photoUri || !String(photoUri).startsWith('data:image')) {
    return {
      relativePath: photoUri || null,
      absolutePath: resolveUploadAbsolutePath(photoUri),
    };
  }

  const matches = String(photoUri).match(/^data:image\/([A-Za-z0-9.+-]+);base64,(.+)$/);
  if (!matches) {
    return {
      relativePath: photoUri,
      absolutePath: resolveUploadAbsolutePath(photoUri),
    };
  }

  const rawExt = matches[1].toLowerCase();
  const ext = rawExt === 'jpeg' ? 'jpg' : rawExt.replace(/[^a-z0-9]+/g, '') || 'jpg';
  const filename = `${prefix}_${Date.now()}_${userId}.${ext}`;
  const absolutePath = path.join(uploadDir, filename);
  fs.writeFileSync(absolutePath, Buffer.from(matches[2], 'base64'));

  return {
    relativePath: `/uploads/${filename}`,
    absolutePath,
  };
}

module.exports = {
  upload,
  uploadMemory,
  uploadDir,
  toUploadRelativePath,
  resolveUploadAbsolutePath,
  safeDeleteUploadFile,
  saveBase64UploadPhoto,
};
