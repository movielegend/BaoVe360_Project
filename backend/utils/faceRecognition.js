// ============================================================
// Face Recognition — BaoVe360
//
// Pipeline (same for registration AND check-in):
//   imageBuffer
//     → preprocessBuffer()        ← normalize size, apply EXIF rotation ONCE
//     → imageBufferToTensor()     ← convert to TF tensor
//     → face-api detectAllFaces   ← SSD MobileNetV1 + landmarks + descriptor
//     → measureFaceQuality()      ← brightness/blur/pose/size gates
//
// Keeping preprocessing identical between registration and check-in is
// critical — different scales produce different landmark positions which
// produce different embeddings even for the same person.
// ============================================================

const fs     = require('fs');
const path   = require('path');
const sharp  = require('sharp');
const logger = require('./logger');

const faceApiPackageDir = path.dirname(require.resolve('@vladmandic/face-api/package.json'));
const faceapi = require(path.join(faceApiPackageDir, 'dist', 'face-api.node-wasm.js'));

const MODEL_DIR = path.join(__dirname, '..', 'models', 'face-api');
const FACE_MODEL = 'face-api-ssd-v1';

// Quality thresholds
const MIN_FACE_CONFIDENCE  = 0.80;
const MIN_FACE_AREA_RATIO  = 0.08;
const MIN_FACE_SIDE_PX     = 100;
const MIN_BRIGHTNESS       = 30;
const MAX_BRIGHTNESS       = 240;
const MIN_BLUR_VARIANCE    = 18;
const MAX_NEUTRAL_YAW      = 0.32;
const MAX_ROLL_DEGREES     = 22;

// Preprocessing limits — both registration and check-in photos are normalized
// to the SAME range before face-api runs.
// Downscale large photos to reduce memory and stabilize landmark detection.
// Upscale very small photos so the face is large enough for the detector.
const PREPROCESS_MAX_DIM = 1280;
const PREPROCESS_MIN_DIM = 480;

let modelsPromise = null;

// ── Image I/O ────────────────────────────────────────────────────────────────

function bufferFromPhotoInput(photoUri, uploadDir) {
  if (!photoUri) return null;
  const value = String(photoUri).trim();
  if (value.startsWith('data:image')) {
    const match = value.match(/^data:image\/[A-Za-z0-9.+-]+;base64,(.+)$/);
    return match ? Buffer.from(match[1], 'base64') : null;
  }
  if (value.startsWith('/uploads/')) {
    const filePath = path.join(uploadDir, path.basename(value));
    return fs.existsSync(filePath) ? fs.readFileSync(filePath) : null;
  }
  return fs.existsSync(value) ? fs.readFileSync(value) : null;
}

// ── Model loading ─────────────────────────────────────────────────────────────

async function ensureModels() {
  if (!modelsPromise) {
    modelsPromise = (async () => {
      const required = [
        'ssd_mobilenetv1_model-weights_manifest.json',
        'face_landmark_68_model-weights_manifest.json',
        'face_recognition_model-weights_manifest.json',
      ];
      for (const filename of required) {
        if (!fs.existsSync(path.join(MODEL_DIR, filename))) {
          throw new Error(`Missing face model: ${filename}. Run npm run face-models.`);
        }
      }
      await faceapi.tf.setBackend('wasm');
      await faceapi.tf.ready();
      await Promise.all([
        faceapi.nets.ssdMobilenetv1.loadFromDisk(MODEL_DIR),
        faceapi.nets.faceLandmark68Net.loadFromDisk(MODEL_DIR),
        faceapi.nets.faceRecognitionNet.loadFromDisk(MODEL_DIR),
      ]);
    })().catch((error) => {
      modelsPromise = null;
      throw error;
    });
  }
  return modelsPromise;
}

// ── Preprocessing — normalize image ONCE before all downstream steps ──────────

/**
 * Normalize an incoming image buffer so that both registration and check-in
 * photos go through an identical pipeline before face-api sees them.
 *
 * - Auto-rotate using EXIF orientation tag (handles iPhone / Android differences)
 * - Remove alpha channel (face-api expects RGB)
 * - Downscale images larger than PREPROCESS_MAX_DIM (e.g., 12 MP camera)
 * - Upscale images smaller than PREPROCESS_MIN_DIM (e.g., thumbnail) to help
 *   the SSD detector find the face
 * - Re-encode as JPEG at quality 92 to remove double-compression artifacts
 *
 * Returns a new Buffer. The original buffer is not modified.
 */
async function preprocessBuffer(imageBuffer) {
  const image = sharp(imageBuffer).rotate().removeAlpha();
  const meta  = await image.metadata();
  const w = meta.width  || 0;
  const h = meta.height || 0;

  const maxDim = Math.max(w, h);
  const minDim = Math.min(w, h);

  let pipeline = image;

  if (maxDim > PREPROCESS_MAX_DIM) {
    // Large photo (e.g., 4000×3000 registration shot) → scale down
    pipeline = image.resize({
      width:  PREPROCESS_MAX_DIM,
      height: PREPROCESS_MAX_DIM,
      fit:    'inside',
      withoutEnlargement: true,
    });
  } else if (minDim > 0 && minDim < PREPROCESS_MIN_DIM) {
    // Tiny photo — upscale so face is big enough for the detector
    const scale = PREPROCESS_MIN_DIM / minDim;
    pipeline = image.resize(Math.round(w * scale), Math.round(h * scale));
  }

  return pipeline.jpeg({ quality: 92 }).toBuffer();
}

// ── Tensor creation ──────────────────────────────────────────────────────────

/**
 * Convert a preprocessed buffer (already EXIF-rotated, normalized size, RGB JPEG)
 * to a TensorFlow tensor suitable for face-api.
 */
async function imageBufferToTensor(preprocessedBuffer) {
  // Buffer from preprocessBuffer() is already a clean RGB JPEG; just decode.
  const { data, info } = await sharp(preprocessedBuffer)
    .raw()
    .toBuffer({ resolveWithObject: true });

  if (!info.width || !info.height) throw new Error('Invalid image dimensions after preprocessing');

  return {
    tensor: faceapi.tf.tensor3d(
      new Uint8Array(data),
      [info.height, info.width, info.channels],
      'int32',
    ),
    width:  info.width,
    height: info.height,
  };
}

// ── Landmark / pose helpers ───────────────────────────────────────────────────

function averagePoint(points) {
  const total = points.reduce((acc, p) => ({ x: acc.x + p.x, y: acc.y + p.y }), { x: 0, y: 0 });
  return { x: total.x / points.length, y: total.y / points.length };
}

function calculatePose(landmarks) {
  const leftEye  = averagePoint(landmarks.getLeftEye());
  const rightEye = averagePoint(landmarks.getRightEye());
  const nose     = averagePoint(landmarks.getNose());
  const eyeMidX  = (leftEye.x + rightEye.x) / 2;
  const eyeDist  = Math.max(1, Math.abs(rightEye.x - leftEye.x));
  const yaw  = (nose.x - eyeMidX) / eyeDist;
  const roll = Math.atan2(rightEye.y - leftEye.y, rightEye.x - leftEye.x) * (180 / Math.PI);
  return { yaw, roll };
}

function euclideanPointDistance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function hasReliableVisibleLandmarks(landmarks, box) {
  const positions = landmarks.positions;
  if (!Array.isArray(positions) || positions.length !== 68) return false;
  const important = positions.slice(36, 68);
  const inside = important.every((p) =>
    p.x >= box.x && p.x <= box.x + box.width &&
    p.y >= box.y && p.y <= box.y + box.height
  );
  const leftEye  = averagePoint(landmarks.getLeftEye());
  const rightEye = averagePoint(landmarks.getRightEye());
  const mouth    = landmarks.getMouth();
  const eyeSep   = euclideanPointDistance(leftEye, rightEye) / Math.max(1, box.width);
  const mouthW   = euclideanPointDistance(mouth[0], mouth[6]) / Math.max(1, box.width);
  return inside && eyeSep >= 0.22 && mouthW >= 0.12;
}

// ── Blur detection ────────────────────────────────────────────────────────────

function calculateLaplacianVariance(gray, width, height) {
  if (width < 3 || height < 3) return 0;
  let count = 0, sum = 0, sumSq = 0;
  for (let y = 1; y < height - 1; y += 2) {
    for (let x = 1; x < width - 1; x += 2) {
      const idx = y * width + x;
      const lap = (4 * gray[idx]) - gray[idx - 1] - gray[idx + 1] - gray[idx - width] - gray[idx + width];
      sum  += lap;
      sumSq += lap * lap;
      count++;
    }
  }
  if (!count) return 0;
  const mean = sum / count;
  return (sumSq / count) - (mean * mean);
}

// ── Quality measurement ───────────────────────────────────────────────────────

/**
 * @param {Buffer} preprocessedBuffer  already normalized buffer (no extra rotate needed)
 */
async function measureFaceQuality(preprocessedBuffer, detection, pose, imageWidth, imageHeight, options = {}) {
  const box   = detection.detection.box;
  const left  = Math.max(0, Math.floor(box.x));
  const top   = Math.max(0, Math.floor(box.y));
  const width  = Math.max(1, Math.min(imageWidth  - left, Math.floor(box.width)));
  const height = Math.max(1, Math.min(imageHeight - top,  Math.floor(box.height)));

  const faceAreaRatio = (box.width * box.height) / (imageWidth * imageHeight);

  // Buffer already rotated — no second .rotate() call needed
  const { data, info } = await sharp(preprocessedBuffer)
    .extract({ left, top, width, height })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });

  let brightness = 0;
  for (const v of data) brightness += v;
  brightness = data.length ? brightness / data.length : 0;

  const blurVariance = calculateLaplacianVariance(data, info.width, info.height);

  const effectiveMinConf = options.allowTurnedFace ? 0.70 : MIN_FACE_CONFIDENCE;
  const effectiveMinArea = options.allowTurnedFace ? MIN_FACE_AREA_RATIO * 0.5  : MIN_FACE_AREA_RATIO;
  const effectiveMinSide = options.allowTurnedFace ? Math.round(MIN_FACE_SIDE_PX * 0.65) : MIN_FACE_SIDE_PX;
  const effectiveMaxRoll = options.allowTurnedFace ? MAX_ROLL_DEGREES * 1.5 : MAX_ROLL_DEGREES;

  const failures = [];
  if (detection.detection.score < effectiveMinConf) failures.push('LOW_FACE_CONFIDENCE');
  if (faceAreaRatio < effectiveMinArea || box.width < effectiveMinSide || box.height < effectiveMinSide) {
    failures.push('FACE_TOO_SMALL');
  }
  if (brightness < MIN_BRIGHTNESS)   failures.push('IMAGE_TOO_DARK');
  if (brightness > MAX_BRIGHTNESS)   failures.push('IMAGE_OVEREXPOSED');
  if (blurVariance < MIN_BLUR_VARIANCE) failures.push('IMAGE_TOO_BLURRY');
  if (Math.abs(pose.roll) > effectiveMaxRoll) failures.push('FACE_ROLL_TOO_HIGH');
  if (!hasReliableVisibleLandmarks(detection.landmarks, box)) failures.push('FACE_POSSIBLY_OCCLUDED');

  return {
    ok: failures.length === 0,
    failures,
    faceAreaRatio,
    brightness,
    blurVariance,
    yaw:  pose.yaw,
    roll: pose.roll,
  };
}

// ── Main analysis entry-points ────────────────────────────────────────────────

/**
 * Analyze a face in an image buffer.
 * Returns { ok, embedding, model, faceConfidence, pose, quality, reason, ... }
 *
 * options.allowTurnedFace — relax yaw/size constraints (e.g., for profile shots)
 */
async function analyzeFaceBuffer(imageBuffer, options = {}) {
  await ensureModels();

  // Step 1 — normalize (apply EXIF rotation, resize to consistent scale)
  const preprocessedBuffer = await preprocessBuffer(imageBuffer);

  // Step 2 — decode to tensor
  const { tensor, width, height } = await imageBufferToTensor(preprocessedBuffer);

  try {
    // Step 3 — face detection + landmark detection + descriptor (embedding)
    const detections = await faceapi
      .detectAllFaces(tensor, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.5 }))
      .withFaceLandmarks()
      .withFaceDescriptors();

    if (detections.length !== 1) {
      const reason = detections.length === 0 ? 'NO_FACE' : 'MULTIPLE_FACES';
      logger.info({
        tag:            '[FACE_QUALITY_REJECT]',
        rejectReason:   reason,
        faceCount:      detections.length,
        faceConfidence: Number((detections[0]?.detection?.score || 0).toFixed(4)),
        imageSize:      `${width}×${height}`,
      });
      return { ok: false, faceCount: detections.length, faceConfidence: detections[0]?.detection?.score || 0, reason };
    }

    const detection = detections[0];
    const pose      = calculatePose(detection.landmarks);

    // Step 4 — quality gates (brightness, blur, pose)
    // Pass preprocessedBuffer so measureFaceQuality reuses the same pixels
    const quality = await measureFaceQuality(preprocessedBuffer, detection, pose, width, height, options);

    // Yaw gate (frontal-only mode)
    if (!options.allowTurnedFace && Math.abs(pose.yaw) > MAX_NEUTRAL_YAW) {
      quality.ok = false;
      if (!quality.failures.includes('FACE_YAW_TOO_HIGH')) quality.failures.push('FACE_YAW_TOO_HIGH');
    }

    if (!quality.ok) {
      logger.info({
        tag:            '[FACE_QUALITY_REJECT]',
        rejectReason:   quality.failures[0],
        allFailures:    quality.failures,
        faceCount:      1,
        faceConfidence: Number(detection.detection.score.toFixed(4)),
        faceArea:       Number(quality.faceAreaRatio.toFixed(4)),
        brightness:     Number(quality.brightness.toFixed(1)),
        blurVariance:   Number(quality.blurVariance.toFixed(1)),
        yaw:            Number(quality.yaw.toFixed(4)),
        roll:           Number(quality.roll.toFixed(2)),
        imageSize:      `${width}×${height}`,
      });
    }

    return {
      ok:             quality.ok,
      faceCount:      1,
      faceConfidence: detection.detection.score,
      embedding:      Array.from(detection.descriptor),
      model:          FACE_MODEL,
      pose,
      quality,
      reason:         quality.ok ? 'OK' : quality.failures[0],
    };
  } finally {
    tensor.dispose();
  }
}

async function analyzeFacePhoto(photoUri, uploadDir, options) {
  const buffer = bufferFromPhotoInput(photoUri, uploadDir);
  if (!buffer?.length) return { ok: false, faceCount: 0, reason: 'INVALID_IMAGE' };
  return analyzeFaceBuffer(buffer, options);
}

/**
 * Like analyzeFaceBuffer but skips the preprocessing step — caller must have
 * already called preprocessBuffer(). Use when preprocessing multiple images
 * in parallel before sequential TF inference.
 */
async function analyzePreprocessedFaceBuffer(preprocessedBuffer, options = {}) {
  await ensureModels();
  const { tensor, width, height } = await imageBufferToTensor(preprocessedBuffer);
  try {
    const detections = await faceapi
      .detectAllFaces(tensor, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.5 }))
      .withFaceLandmarks()
      .withFaceDescriptors();

    if (detections.length !== 1) {
      const reason = detections.length === 0 ? 'NO_FACE' : 'MULTIPLE_FACES';
      return { ok: false, faceCount: detections.length, faceConfidence: detections[0]?.detection?.score || 0, reason };
    }

    const detection = detections[0];
    const pose      = calculatePose(detection.landmarks);
    const quality   = await measureFaceQuality(preprocessedBuffer, detection, pose, width, height, options);

    if (!options.allowTurnedFace && Math.abs(pose.yaw) > MAX_NEUTRAL_YAW) {
      quality.ok = false;
      if (!quality.failures.includes('FACE_YAW_TOO_HIGH')) quality.failures.push('FACE_YAW_TOO_HIGH');
    }

    return {
      ok:             quality.ok,
      faceCount:      1,
      faceConfidence: detection.detection.score,
      embedding:      Array.from(detection.descriptor),
      model:          FACE_MODEL,
      pose,
      quality,
      reason:         quality.ok ? 'OK' : quality.failures[0],
    };
  } finally {
    tensor.dispose();
  }
}

async function computeEmbeddingFromBuffer(imageBuffer, options = {}) {
  const analysis = await analyzeFaceBuffer(imageBuffer, options);
  return analysis.ok ? analysis : null;
}

async function computeEmbeddingFromPhoto(photoUri, uploadDir, options = {}) {
  const analysis = await analyzeFacePhoto(photoUri, uploadDir, options);
  return analysis.ok ? analysis : null;
}

module.exports = {
  FACE_MODEL,
  MIN_FACE_CONFIDENCE,
  MIN_FACE_AREA_RATIO,
  MIN_FACE_SIDE_PX,
  MIN_BRIGHTNESS,
  MAX_BRIGHTNESS,
  MIN_BLUR_VARIANCE,
  MAX_NEUTRAL_YAW,
  MAX_ROLL_DEGREES,
  preprocessBuffer,
  analyzeFaceBuffer,
  analyzePreprocessedFaceBuffer,
  analyzeFacePhoto,
  computeEmbeddingFromBuffer,
  computeEmbeddingFromPhoto,
  bufferFromPhotoInput,
};
