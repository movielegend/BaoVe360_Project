const {
  FACE_STRICT_DISTANCE,
  FACE_GRAY_ZONE_DISTANCE,
  FACE_MIN_COSINE,
  FACE_MIN_CONFIDENCE,
  FACE_COMPOSITE_ACCEPT,
  FACE_COMPOSITE_GRAY,
  FACE_API_MAX_DISTANCE,
  euclideanDistance,
  verifyBestEmbedding,
} = require('./faceEmbedding');

const GEMINI_MIN_REAL_CONFIDENCE = 80;

// Fake-type set — UNKNOWN is excluded so a transient Gemini error does not hard-block check-in.
const GEMINI_FAKE_TYPES = new Set(['SCREEN_PHOTO', 'PRINTED_PHOTO', 'AI_GENERATED']);

// Minimum yaw delta (radians) that counts as a deliberate head turn in liveness check.
const LIVENESS_MIN_YAW_DELTA = 0.1;

/**
 * Evaluate a head-turn liveness challenge.
 *
 * @param {{ embedding: number[], pose: { yaw: number } }} neutralFace  — captured before challenge
 * @param {{ embedding: number[], pose: { yaw: number } }} liveFace     — captured after challenge
 * @param {'TURN_LEFT'|'TURN_RIGHT'} direction                         — requested direction
 * @returns {{ ok: boolean, reason?: string }}
 */
function evaluateLiveness(neutralFace, liveFace, direction) {
  // Identity check: embedding distance must be within the strict threshold
  const identityDist = euclideanDistance(
    neutralFace.embedding || [],
    liveFace.embedding    || [],
  );
  if (identityDist > FACE_API_MAX_DISTANCE) {
    return { ok: false, reason: 'IDENTITY_MISMATCH' };
  }

  // Direction check: yaw must shift in the requested direction by a minimum amount
  const yawDelta = (liveFace.pose?.yaw ?? 0) - (neutralFace.pose?.yaw ?? 0);
  if (direction === 'TURN_LEFT')  return yawDelta >  LIVENESS_MIN_YAW_DELTA ? { ok: true } : { ok: false, reason: 'INSUFFICIENT_YAW' };
  if (direction === 'TURN_RIGHT') return yawDelta < -LIVENESS_MIN_YAW_DELTA ? { ok: true } : { ok: false, reason: 'INSUFFICIENT_YAW' };
  return { ok: false, reason: 'UNKNOWN_DIRECTION' };
}

function calculateVerificationScore({ gpsVerified, faceAnalysis, faceMatch, geminiResult }) {
  let score = 0;
  if (gpsVerified) score += 20;
  if (faceAnalysis?.ok) {
    score += 15;
    score += Math.min(10, Math.max(0, (faceAnalysis.faceConfidence - 0.9) * 100));
  }
  if (faceMatch?.ok) {
    // Use compositeScore if available (new engine), fallback to cosineScore or similarity
    const faceSignal = faceMatch.compositeScore ?? faceMatch.cosineScore ?? faceMatch.similarity ?? 0;
    score += Math.min(35, 25 + (faceSignal * 10));
  }
  if (geminiResult?.isRealPerson && geminiResult.confidence >= GEMINI_MIN_REAL_CONFIDENCE) {
    score += Math.min(20, geminiResult.confidence / 5);
  }
  return Number(Math.min(100, score).toFixed(2));
}

/**
 * Build final verification result.
 *
 * Accepts either:
 *   storedEmbeddings: Buffer[]  — all stored embeddings (uses verifyBestEmbedding)
 *   precomputedFaceMatch: object — already-computed result from verifyBestEmbedding
 *     (use this to avoid re-computing when the check was done upstream)
 */
function buildVerificationResult({
  gpsVerified,
  neutralAnalysis,
  storedEmbeddings,    // Buffer[] — preferred; replaces storedEmbedding
  storedEmbedding,     // Buffer  — legacy single-embedding path (fallback)
  geminiResult,
  precomputedFaceMatch, // already-computed face match to skip re-verification
}) {
  let faceMatch;

  if (!neutralAnalysis?.ok) {
    faceMatch = {
      ok: false, distance: null, similarity: 0, compositeScore: 0,
      retake: false, reason: neutralAnalysis?.reason || 'INVALID_FACE',
    };
  } else if (precomputedFaceMatch) {
    // Reuse the result already computed by verifyBestEmbedding upstream.
    // This ensures consistency: the same result that passed the gate is also used here.
    faceMatch = precomputedFaceMatch;
  } else {
    // Fresh computation — prefer multi-embedding if provided
    // storedEmbedding (singular) is deprecated; prefer storedEmbeddings[]
    const raws = storedEmbeddings?.length
      ? storedEmbeddings
      : storedEmbedding ? [storedEmbedding] : [];

    faceMatch = raws.length
      ? verifyBestEmbedding(raws, neutralAnalysis.embedding, neutralAnalysis.model, {
          faceConfidence: neutralAnalysis.faceConfidence ?? 1.0,
        })
      : { ok: false, distance: null, similarity: 0, compositeScore: 0, retake: false, reason: 'missing_embedding' };
  }

  // ── M-01: liveness / anti-spoof gating ──────────────────────────────────────
  const geminiExplicitFake  = GEMINI_FAKE_TYPES.has(geminiResult?.type);
  const geminiRealConfirmed = geminiResult?.isRealPerson === true
    && geminiResult?.type === 'REAL_PERSON'
    && (geminiResult?.confidence ?? 0) >= GEMINI_MIN_REAL_CONFIDENCE;
  // Lỗi hạ tầng (API down/timeout/rate-limit) → degrade: cho qua nhưng có cờ, vì face-embedding
  // + GPS vẫn được thực thi. Tránh khóa toàn bộ lực lượng khi Gemini tạm gián đoạn.
  const geminiTransient = geminiResult?.isTransient === true;

  // Bản tóm tắt liveness lưu vào CheckIns.livenessResult (trước đây luôn null).
  const liveness = {
    isRealPerson: geminiResult?.isRealPerson ?? null,
    type:         geminiResult?.type ?? null,
    confidence:   geminiResult?.confidence ?? null,
    confirmed:    geminiRealConfirmed,
    degraded:     geminiTransient && !geminiRealConfirmed,
    reason:       geminiResult?.reason ?? null,
  };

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
  // Siết: yêu cầu liveness được XÁC NHẬN (REAL_PERSON + đủ tin cậy). Ảnh giả rõ → chặn theo type;
  // ảnh nghi ngờ/điểm thấp (UNKNOWN không-transient) → chặn LIVENESS_NOT_CONFIRMED;
  // chỉ bỏ qua khi Gemini lỗi hạ tầng (transient).
  if (geminiExplicitFake) failures.push(geminiResult.type);
  else if (!geminiRealConfirmed && !geminiTransient) failures.push('LIVENESS_NOT_CONFIRMED');

  return {
    ok: failures.length === 0,
    failures,
    faceMatch,
    geminiResult,
    liveness,
    verificationScore,
    thresholds: {
      faceCompositeAccept:  FACE_COMPOSITE_ACCEPT,
      faceCompositeGray:    FACE_COMPOSITE_GRAY,
      faceStrictDistance:   FACE_STRICT_DISTANCE,
      faceGrayZoneDistance: FACE_GRAY_ZONE_DISTANCE,
      faceMinCosine:        FACE_MIN_COSINE,
      faceMinConfidence:    FACE_MIN_CONFIDENCE,
      geminiMinRealConfidence: GEMINI_MIN_REAL_CONFIDENCE,
    },
  };
}

module.exports = {
  GEMINI_MIN_REAL_CONFIDENCE,
  GEMINI_FAKE_TYPES,
  calculateVerificationScore,
  buildVerificationResult,
  evaluateLiveness,
};
