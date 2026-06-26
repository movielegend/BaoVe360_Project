const {
  FACE_STRICT_DISTANCE,
  FACE_GRAY_ZONE_DISTANCE,
  FACE_MIN_COSINE,
  FACE_MIN_CONFIDENCE,
  FACE_COMPOSITE_ACCEPT,
  FACE_COMPOSITE_GRAY,
  verifyBestEmbedding,
} = require('./faceEmbedding');

const GEMINI_MIN_REAL_CONFIDENCE = 80;

// Fake-type set — UNKNOWN is excluded so a transient Gemini error does not hard-block check-in.
const GEMINI_FAKE_TYPES = new Set(['SCREEN_PHOTO', 'PRINTED_PHOTO', 'AI_GENERATED']);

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
    const raws = storedEmbeddings?.length
      ? storedEmbeddings
      : storedEmbedding ? [storedEmbedding] : [];

    faceMatch = raws.length
      ? verifyBestEmbedding(raws, neutralAnalysis.embedding, neutralAnalysis.model, {
          faceConfidence: neutralAnalysis.faceConfidence ?? 1.0,
        })
      : { ok: false, distance: null, similarity: 0, compositeScore: 0, retake: false, reason: 'missing_embedding' };
  }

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
};
