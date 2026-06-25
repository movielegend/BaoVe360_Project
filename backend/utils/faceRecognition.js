const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const faceApiPackageDir = path.dirname(require.resolve('@vladmandic/face-api/package.json'));
const faceapi = require(path.join(faceApiPackageDir, 'dist', 'face-api.node-wasm.js'));

const MODEL_DIR = path.join(__dirname, '..', 'models', 'face-api');
const FACE_MODEL = 'face-api-ssd-v1';
const MIN_FACE_CONFIDENCE = 0.80;
const MIN_FACE_AREA_RATIO = 0.08;
const MIN_FACE_SIDE_PX = 120;
const MIN_BRIGHTNESS = 35;
const MAX_BRIGHTNESS = 235;
const MIN_BLUR_VARIANCE = 22;
const MAX_NEUTRAL_YAW = 0.30;
const MAX_ROLL_DEGREES = 20;

let modelsPromise = null;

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

function averagePoint(points) {
  const total = points.reduce((acc, point) => ({ x: acc.x + point.x, y: acc.y + point.y }), { x: 0, y: 0 });
  return { x: total.x / points.length, y: total.y / points.length };
}

function calculatePose(landmarks) {
  const leftEye = averagePoint(landmarks.getLeftEye());
  const rightEye = averagePoint(landmarks.getRightEye());
  const nose = averagePoint(landmarks.getNose());
  const eyeMidX = (leftEye.x + rightEye.x) / 2;
  const eyeDistance = Math.max(1, Math.abs(rightEye.x - leftEye.x));
  const yaw = (nose.x - eyeMidX) / eyeDistance;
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
  const inside = important.every((point) =>
    point.x >= box.x &&
    point.x <= box.x + box.width &&
    point.y >= box.y &&
    point.y <= box.y + box.height
  );
  const leftEye = averagePoint(landmarks.getLeftEye());
  const rightEye = averagePoint(landmarks.getRightEye());
  const mouth = landmarks.getMouth();
  const eyeSeparationRatio = euclideanPointDistance(leftEye, rightEye) / Math.max(1, box.width);
  const mouthWidthRatio = euclideanPointDistance(mouth[0], mouth[6]) / Math.max(1, box.width);
  return inside && eyeSeparationRatio >= 0.22 && mouthWidthRatio >= 0.12;
}

function calculateLaplacianVariance(gray, width, height) {
  if (width < 3 || height < 3) return 0;
  let count = 0;
  let sum = 0;
  let sumSquares = 0;
  for (let y = 1; y < height - 1; y += 2) {
    for (let x = 1; x < width - 1; x += 2) {
      const index = y * width + x;
      const laplacian =
        (4 * gray[index]) -
        gray[index - 1] -
        gray[index + 1] -
        gray[index - width] -
        gray[index + width];
      sum += laplacian;
      sumSquares += laplacian * laplacian;
      count += 1;
    }
  }
  if (!count) return 0;
  const mean = sum / count;
  return (sumSquares / count) - (mean * mean);
}

async function imageBufferToTensor(imageBuffer) {
  const image = sharp(imageBuffer).rotate().removeAlpha();
  const metadata = await image.metadata();
  if (!metadata.width || !metadata.height) throw new Error('Invalid image dimensions');
  const { data, info } = await image.raw().toBuffer({ resolveWithObject: true });
  return {
    tensor: faceapi.tf.tensor3d(new Uint8Array(data), [info.height, info.width, info.channels], 'int32'),
    width: info.width,
    height: info.height,
  };
}

async function measureFaceQuality(imageBuffer, detection, pose, imageWidth, imageHeight, options = {}) {
  const box = detection.detection.box;
  const left = Math.max(0, Math.floor(box.x));
  const top = Math.max(0, Math.floor(box.y));
  const width = Math.max(1, Math.min(imageWidth - left, Math.floor(box.width)));
  const height = Math.max(1, Math.min(imageHeight - top, Math.floor(box.height)));
  const faceAreaRatio = (box.width * box.height) / (imageWidth * imageHeight);
  const crop = sharp(imageBuffer).rotate().extract({ left, top, width, height }).greyscale();
  const { data, info } = await crop.raw().toBuffer({ resolveWithObject: true });
  let brightness = 0;
  for (const value of data) brightness += value;
  brightness = data.length ? brightness / data.length : 0;
  const blurVariance = calculateLaplacianVariance(data, info.width, info.height);

  const effectiveMinArea = options.allowTurnedFace ? MIN_FACE_AREA_RATIO * 0.5 : MIN_FACE_AREA_RATIO;
  const effectiveMinSide = options.allowTurnedFace ? Math.round(MIN_FACE_SIDE_PX * 0.65) : MIN_FACE_SIDE_PX;
  const effectiveMaxRoll = options.allowTurnedFace ? MAX_ROLL_DEGREES * 1.5 : MAX_ROLL_DEGREES;

  const failures = [];
  if (detection.detection.score < MIN_FACE_CONFIDENCE) failures.push('LOW_FACE_CONFIDENCE');
  if (faceAreaRatio < effectiveMinArea || box.width < effectiveMinSide || box.height < effectiveMinSide) {
    failures.push('FACE_TOO_SMALL');
  }
  if (brightness < MIN_BRIGHTNESS) failures.push('IMAGE_TOO_DARK');
  if (brightness > MAX_BRIGHTNESS) failures.push('IMAGE_OVEREXPOSED');
  if (blurVariance < MIN_BLUR_VARIANCE) failures.push('IMAGE_TOO_BLURRY');
  if (Math.abs(pose.roll) > effectiveMaxRoll) failures.push('FACE_ROLL_TOO_HIGH');
  if (!hasReliableVisibleLandmarks(detection.landmarks, box)) failures.push('FACE_POSSIBLY_OCCLUDED');

  return {
    ok: failures.length === 0,
    failures,
    faceAreaRatio,
    brightness,
    blurVariance,
    yaw: pose.yaw,
    roll: pose.roll,
  };
}

async function analyzeFaceBuffer(imageBuffer, options = {}) {
  await ensureModels();
  const { tensor, width, height } = await imageBufferToTensor(imageBuffer);
  try {
    const detections = await faceapi
      .detectAllFaces(tensor, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.5 }))
      .withFaceLandmarks()
      .withFaceDescriptors();

    if (detections.length !== 1) {
      const reason = detections.length === 0 ? 'NO_FACE' : 'MULTIPLE_FACES';
      console.info('[FACE_QUALITY_REJECT]', JSON.stringify({
        rejectReason: reason,
        faceCount: detections.length,
        faceConfidence: Number((detections[0]?.detection?.score || 0).toFixed(4)),
      }));
      return {
        ok: false,
        faceCount: detections.length,
        faceConfidence: detections[0]?.detection?.score || 0,
        reason,
      };
    }

    const detection = detections[0];
    const pose = calculatePose(detection.landmarks);
    const quality = await measureFaceQuality(imageBuffer, detection, pose, width, height, options);
    if (!options.allowTurnedFace && Math.abs(pose.yaw) > MAX_NEUTRAL_YAW) {
      quality.ok = false;
      quality.failures.push('FACE_YAW_TOO_HIGH');
    }

    if (!quality.ok) {
      console.info('[FACE_QUALITY_REJECT]', JSON.stringify({
        rejectReason: quality.failures[0],
        allFailures: quality.failures,
        faceCount: 1,
        faceConfidence: Number(detection.detection.score.toFixed(4)),
        faceArea: Number(quality.faceAreaRatio.toFixed(4)),
        brightness: Number(quality.brightness.toFixed(1)),
        blurVariance: Number(quality.blurVariance.toFixed(1)),
        yaw: Number(quality.yaw.toFixed(4)),
        roll: Number(quality.roll.toFixed(2)),
      }));
    }

    return {
      ok: quality.ok,
      faceCount: 1,
      faceConfidence: detection.detection.score,
      embedding: Array.from(detection.descriptor),
      model: FACE_MODEL,
      pose,
      quality,
      reason: quality.ok ? 'OK' : quality.failures[0],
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

async function computeEmbeddingFromBuffer(imageBuffer) {
  const analysis = await analyzeFaceBuffer(imageBuffer);
  return analysis.ok ? analysis : null;
}

async function computeEmbeddingFromPhoto(photoUri, uploadDir) {
  const analysis = await analyzeFacePhoto(photoUri, uploadDir);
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
  analyzeFaceBuffer,
  analyzeFacePhoto,
  computeEmbeddingFromBuffer,
  computeEmbeddingFromPhoto,
  bufferFromPhotoInput,
};
