const {
  FACE_STRICT_DISTANCE,
  FACE_GRAY_ZONE_DISTANCE,
  FACE_MIN_COSINE,
  FACE_MIN_CONFIDENCE,
  verifyFaceEmbedding,
} = require('./faceEmbedding');

const GEMINI_MIN_REAL_CONFIDENCE = 80;

// Fake-type set — UNKNOWN is excluded so a transient Gemini error does not hard-block check-in.
// UNKNOWN submissions are logged but not gated; the face-detection and matching layers still apply.
const GEMINI_FAKE_TYPES = new Set(['SCREEN_PHOTO', 'PRINTED_PHOTO', 'AI_GENERATED']);

function calculateVerificationScore({ gpsVerified, faceAnalysis, faceMatch, geminiResult }) {
  let score = 0;
  if (gpsVerified) score += 20;
  if (faceAnalysis?.ok) {
    score += 15;
    score += Math.min(10, Math.max(0, (faceAnalysis.faceConfidence - 0.9) * 100));
  }
  if (faceMatch?.ok) {
    // cosineScore (actual dot-product similarity) is more semantically meaningful than
    // the linear 1-distance approximation, so prefer it when available.
    const faceSignal = faceMatch.cosineScore ?? faceMatch.similarity;
    score += Math.min(35, 25 + (faceSignal * 10));
  }
  if (geminiResult?.isRealPerson && geminiResult.confidence >= GEMINI_MIN_REAL_CONFIDENCE) {
    score += Math.min(20, geminiResult.confidence / 5);
  }
  return Number(Math.min(100, score).toFixed(2));
}

function buildVerificationResult({
  gpsVerified,
  neutralAnalysis,
  storedEmbedding,
  geminiResult,
}) {
  const faceMatch = neutralAnalysis?.ok
    ? verifyFaceEmbedding(
        storedEmbedding,
        neutralAnalysis.embedding,
        neutralAnalysis.model,
        { faceConfidence: neutralAnalysis.faceConfidence ?? 1.0 },
      )
    : { ok: false, distance: null, similarity: 0, retake: false, reason: neutralAnalysis?.reason || 'INVALID_FACE' };

  const geminiExplicitFake = GEMINI_FAKE_TYPES.has(geminiResult?.type);

  const verificationScore = calculateVerificationScore({
    gpsVerified,
    faceAnalysis: neutralAnalysis,
    faceMatch,
    geminiResult,
  });

  const failures = [];
  if (!gpsVerified) failures.push('GPS_OUTSIDE_GEOFENCE');
  if (!neutralAnalysis?.ok) failures.push(neutralAnalysis?.reason || 'FACE_ANALYSIS_FAILED');
  if (!faceMatch.ok) failures.push(faceMatch.reason || 'FACE_MISMATCH');
  if (geminiExplicitFake) failures.push(geminiResult.type);

  return {
    ok: failures.length === 0,
    failures,
    faceMatch,
    geminiResult,
    verificationScore,
    thresholds: {
      faceStrictDistance: FACE_STRICT_DISTANCE,
      faceGrayZoneDistance: FACE_GRAY_ZONE_DISTANCE,
      faceMinCosine: FACE_MIN_COSINE,
      faceMinConfidence: FACE_MIN_CONFIDENCE,
      geminiMinRealConfidence: GEMINI_MIN_REAL_CONFIDENCE,
    },
  };
}

module.exports = {
  GEMINI_MIN_REAL_CONFIDENCE,
  GEMINI_FAKE_TYPES,
  calculateVerificationScore,
  buildVerificationResult,
};
