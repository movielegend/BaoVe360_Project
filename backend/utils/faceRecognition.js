/**
 * Embedding khuôn mặt từ ảnh JPEG (RGB center-crop 128×128).
 * Không cần native module — chạy được trên Windows.
 * Có thể nâng cấp FaceNet bằng face-api khi deploy Linux + npm run face-models.
 */
const fs = require('fs');
const path = require('path');
const jpeg = require('jpeg-js');
const { bytesToVector } = require('./faceEmbedding');

const FACE_SIZE = 128;
const FACE_MATCH_THRESHOLD = 0.96;

function decodeJpeg(buffer) {
  try {
    return jpeg.decode(buffer, { useTArray: true });
  } catch {
    return null;
  }
}

/** Trích vùng giữa ảnh (giả định mặt ở trung tâm khi chụp selfie) → vector 128 chiều */
function rgbCenterCropEmbedding(imageBuffer) {
  const img = decodeJpeg(imageBuffer);
  if (!img) return bytesToVector(new Uint8Array(imageBuffer), 128);

  const { width, height, data } = img;
  const crop = Math.min(width, height, FACE_SIZE * 2);
  const left = Math.floor((width - crop) / 2);
  const top = Math.floor((height - crop) / 2);
  const features = new Array(FACE_SIZE).fill(0);

  for (let y = 0; y < FACE_SIZE; y++) {
    for (let x = 0; x < FACE_SIZE; x++) {
      const sx = left + Math.floor((x * crop) / FACE_SIZE);
      const sy = top + Math.floor((y * crop) / FACE_SIZE);
      const idx = (sy * width + sx) * 4;
      const r = data[idx] / 255;
      const g = data[idx + 1] / 255;
      const b = data[idx + 2] / 255;
      const gray = 0.299 * r + 0.587 * g + 0.114 * b;
      const bin = (y * FACE_SIZE + x) % FACE_SIZE;
      features[bin] += gray;
    }
  }

  let norm = 0;
  for (let i = 0; i < features.length; i++) norm += features[i] * features[i];
  norm = Math.sqrt(norm);
  if (norm > 0) {
    for (let i = 0; i < features.length; i++) features[i] /= norm;
  }
  return features;
}

function bufferFromPhotoInput(photoUri, uploadDir) {
  if (!photoUri) return null;
  const s = String(photoUri).trim();

  if (s.startsWith('data:image')) {
    const matches = s.match(/^data:image\/([A-Za-z-+/]+);base64,(.+)$/);
    if (matches) return Buffer.from(matches[2], 'base64');
    return null;
  }

  if (s.startsWith('/uploads/')) {
    const fp = path.join(uploadDir, path.basename(s));
    if (fs.existsSync(fp)) return fs.readFileSync(fp);
  }

  if (fs.existsSync(s)) return fs.readFileSync(s);

  return null;
}

async function computeEmbeddingFromBuffer(imageBuffer) {
  return {
    embedding: rgbCenterCropEmbedding(imageBuffer),
    model: 'rgb-center-v1',
  };
}

async function computeEmbeddingFromPhoto(photoUri, uploadDir) {
  const buf = bufferFromPhotoInput(photoUri, uploadDir);
  if (!buf || buf.length === 0) return null;
  return computeEmbeddingFromBuffer(buf);
}

module.exports = {
  FACE_MATCH_THRESHOLD,
  computeEmbeddingFromBuffer,
  computeEmbeddingFromPhoto,
};
