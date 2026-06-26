// ============================================================
// Face Embedding Utilities — BaoVe360
// ============================================================
//
// Scoring model (tunable via .env):
//   compositeScore = 40% cosine + 40% euclidean_normalized + 20% face_confidence
//
//   ACCEPT  : compositeScore >= FACE_COMPOSITE_ACCEPT  (default 0.72)
//   GRAY    : compositeScore >= FACE_COMPOSITE_GRAY    (default 0.55) → retake
//   REJECT  : compositeScore <  FACE_COMPOSITE_GRAY
//
// Hard security floors (applied before composite):
//   cosine   < FACE_COSINE_HARD_MIN (default 0.65) → always REJECT
//
// Run `node scripts/benchmark-face-matching.js` on real data to calibrate.
// ============================================================

const FACE_EUCLIDEAN_SCALE   = parseFloat(process.env.FACE_EUCLIDEAN_SCALE   || '0.90');
const FACE_COMPOSITE_ACCEPT  = parseFloat(process.env.FACE_COMPOSITE_ACCEPT  || '0.72');
const FACE_COMPOSITE_GRAY    = parseFloat(process.env.FACE_COMPOSITE_GRAY    || '0.55');
const FACE_COSINE_HARD_MIN   = parseFloat(process.env.FACE_COSINE_HARD_MIN   || '0.65');
const FACE_MIN_CONFIDENCE    = parseFloat(process.env.FACE_MIN_CONFIDENCE    || '0.82');

// Backward-compat aliases used by other modules / .env
const FACE_STRICT_DISTANCE    = parseFloat(process.env.FACE_STRICT_DISTANCE    || '0.45');
const FACE_GRAY_ZONE_DISTANCE = parseFloat(process.env.FACE_GRAY_ZONE_DISTANCE || '0.50');
const FACE_MIN_COSINE         = parseFloat(process.env.FACE_MIN_COSINE         || '0.88');
const FACE_API_MAX_DISTANCE   = FACE_STRICT_DISTANCE;
const FACE_API_MIN_SIMILARITY = parseFloat((1 - FACE_STRICT_DISTANCE).toFixed(4));

// ── Math helpers ─────────────────────────────────────────────────────────────

function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || a.length === 0) return 0;
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na  += a[i] * a[i];
    nb  += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom ? dot / denom : 0;
}

function euclideanDistance(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || a.length === 0) {
    return Number.POSITIVE_INFINITY;
  }
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    sum += d * d;
  }
  return Math.sqrt(sum);
}

function distanceToSimilarity(distance) {
  if (!Number.isFinite(distance)) return 0;
  return Math.max(0, Math.min(1, 1 - distance));
}

// Legacy histogram embedding (not used for face-api path)
function bytesToVector(bytes, bins = 128) {
  const v = new Array(bins).fill(0);
  for (let i = 0; i < bytes.length; i++) v[i % bins] += bytes[i] / 255.0;
  let norm = 0;
  for (let i = 0; i < v.length; i++) norm += v[i] * v[i];
  norm = Math.sqrt(norm);
  if (norm > 0) for (let i = 0; i < v.length; i++) v[i] /= norm;
  return v;
}

// ── Serialization ─────────────────────────────────────────────────────────────

function parseEmbeddingPayload(raw) {
  if (!raw) return null;
  try {
    let parsed = raw;
    if (Buffer.isBuffer(raw)) parsed = JSON.parse(raw.toString('utf8'));
    else if (typeof raw === 'string') parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return { embedding: parsed, model: 'histogram-legacy' };
    if (parsed && Array.isArray(parsed.embedding)) {
      return { embedding: parsed.embedding, model: parsed.model || 'unknown' };
    }
    return null;
  } catch {
    return null;
  }
}

function serializeEmbedding(vec, model = 'face-api-ssd-v1') {
  if (!Array.isArray(vec) || vec.length === 0) return null;
  return Buffer.from(JSON.stringify({ model, embedding: vec }), 'utf8');
}

// ── Composite score ───────────────────────────────────────────────────────────

/**
 * Compute weighted composite verification score.
 *
 * cosine       — cosine similarity between stored and live embedding (0-1)
 * distance     — Euclidean distance between stored and live embedding
 * faceConf     — face detector confidence from face-api (0-1)
 *
 * Returns { score, euclideanScore }
 */
function computeCompositeScore(cosine, distance, faceConf) {
  const euclideanScore = Math.max(0, 1 - distance / FACE_EUCLIDEAN_SCALE);
  const score = 0.40 * cosine + 0.40 * euclideanScore + 0.20 * faceConf;
  return { score: Math.min(1, score), euclideanScore };
}

// ── Single-pair verification ──────────────────────────────────────────────────

/**
 * Verify one live embedding against one stored embedding.
 *
 * options.faceConfidence — detection score 0-1 (default 1.0)
 * options.userId        — logged in debug output only
 * options.embeddingIdx  — index when called from verifyBestEmbedding (for logging)
 *
 * Returns:
 *   ok             true only for ACCEPT
 *   zone           'HIGH_CONFIDENCE' | 'LOW_CONFIDENCE' | 'REJECT'
 *   reason         machine-readable failure code
 *   retake         true = image quality issue, ask user to retake
 *   compositeScore weighted score (0-1)
 */
function verifyFaceEmbedding(storedRaw, liveEmbedding, liveModel, options = {}) {
  const { faceConfidence = 1.0, userId = null, embeddingIdx = 0 } = options;

  const stored  = parseEmbeddingPayload(storedRaw);
  const liveArr = Array.isArray(liveEmbedding) ? liveEmbedding : null;

  if (!stored?.embedding || !liveArr) {
    console.warn('[FACE_MATCH] missing_embedding', { hasStored: !!stored?.embedding, hasLive: !!liveArr });
    return { ok: false, distance: null, cosineScore: 0, similarity: 0, compositeScore: 0, retake: false, reason: 'missing_embedding', zone: 'REJECT' };
  }

  const model = liveModel || stored.model;

  if (!String(stored.model).startsWith('face-api') || !String(model).startsWith('face-api')) {
    return {
      ok: false, distance: null, cosineScore: 0, similarity: 0, compositeScore: 0,
      retake: false, reason: 'legacy_embedding_requires_enrollment', zone: 'REJECT',
      threshold: FACE_STRICT_DISTANCE, model,
    };
  }

  if (stored.embedding.length !== liveArr.length) {
    console.warn('[FACE_MATCH] descriptor_dimension_mismatch', { storedDims: stored.embedding.length, liveDims: liveArr.length });
    return {
      ok: false, distance: null, cosineScore: 0, similarity: 0, compositeScore: 0,
      retake: false, reason: 'descriptor_dimension_mismatch', zone: 'REJECT',
      threshold: FACE_STRICT_DISTANCE, model,
    };
  }

  const distance    = euclideanDistance(stored.embedding, liveArr);
  const cosineScore = cosineSimilarity(stored.embedding, liveArr);
  const similarity  = distanceToSimilarity(distance);
  const { score: compositeScore, euclideanScore } = computeCompositeScore(cosineScore, distance, faceConfidence);

  let ok, zone, reason, retake, rejectReason;

  // ── Decision logic ──────────────────────────────────────────────────────────
  if (cosineScore < FACE_COSINE_HARD_MIN) {
    // Hard floor: cosine this low = clearly different person, no matter what else says
    ok = false; zone = 'REJECT'; reason = 'FACE_MISMATCH'; retake = false;
    rejectReason = `cosine_hard_floor: ${cosineScore.toFixed(4)} < ${FACE_COSINE_HARD_MIN}`;
  } else if (faceConfidence < FACE_MIN_CONFIDENCE) {
    // Face detected but image quality is too poor to trust the embedding
    ok = false; zone = 'LOW_CONFIDENCE'; reason = 'LOW_CONFIDENCE_MATCH'; retake = true;
    rejectReason = `low_face_confidence: ${faceConfidence.toFixed(4)} < ${FACE_MIN_CONFIDENCE}`;
  } else if (compositeScore >= FACE_COMPOSITE_ACCEPT) {
    ok = true; zone = 'HIGH_CONFIDENCE'; reason = 'match'; retake = false;
    rejectReason = null;
  } else if (compositeScore >= FACE_COMPOSITE_GRAY) {
    // Borderline — likely same person under difficult conditions; ask for a clearer photo
    ok = false; zone = 'LOW_CONFIDENCE'; reason = 'LOW_CONFIDENCE_MATCH'; retake = true;
    rejectReason = `composite_gray_zone: ${compositeScore.toFixed(4)} (need >= ${FACE_COMPOSITE_ACCEPT})`;
  } else {
    ok = false; zone = 'REJECT'; reason = 'FACE_MISMATCH'; retake = false;
    rejectReason = `composite_too_low: ${compositeScore.toFixed(4)} < ${FACE_COMPOSITE_GRAY}`;
  }

  // ── Debug log ───────────────────────────────────────────────────────────────
  console.info([
    '===== FACE DEBUG =====',
    `User ID              : ${userId ?? 'N/A'}`,
    `Embedding Index      : ${embeddingIdx}`,
    `Stored Model         : ${stored.model}`,
    `Live Model           : ${model}`,
    `Stored Embedding Dims: ${stored.embedding.length}`,
    `Live Embedding Dims  : ${liveArr.length}`,
    `Euclidean Distance   : ${distance.toFixed(4)}`,
    `Euclidean Score      : ${euclideanScore.toFixed(4)}  (scale=${FACE_EUCLIDEAN_SCALE})`,
    `Cosine Similarity    : ${cosineScore.toFixed(4)}     (hard_min=${FACE_COSINE_HARD_MIN})`,
    `Face Confidence      : ${faceConfidence.toFixed(4)}  (min=${FACE_MIN_CONFIDENCE})`,
    `Composite Score      : ${compositeScore.toFixed(4)}  (accept>=${FACE_COMPOSITE_ACCEPT}, gray>=${FACE_COMPOSITE_GRAY})`,
    `  Breakdown          : 40%×${cosineScore.toFixed(4)} + 40%×${euclideanScore.toFixed(4)} + 20%×${faceConfidence.toFixed(4)}`,
    `Decision             : ${zone} (ok=${ok})`,
    `Reject Reason        : ${rejectReason ?? 'none'}`,
    '===== END =====',
  ].join('\n'));

  return {
    ok,
    distance,
    cosineScore,
    euclideanScore,
    similarity,
    compositeScore,
    // Legacy fields used by existing callers
    score: similarity,
    threshold: FACE_STRICT_DISTANCE,
    grayZoneThreshold: FACE_GRAY_ZONE_DISTANCE,
    similarityThreshold: FACE_API_MIN_SIMILARITY,
    model,
    zone,
    reason,
    retake,
  };
}

// ── Multi-embedding verification ──────────────────────────────────────────────

/**
 * Verify a live embedding against ALL stored embeddings for a user.
 * Returns the result with the best composite score.
 * If any embedding yields ACCEPT, that result is returned immediately.
 * If all embeddings yield GRAY, the best GRAY is returned.
 * Only returns REJECT when ALL embeddings reject.
 *
 * @param {Buffer[]} storedRaws  - Array of raw faceEmbedding buffers from FaceData rows
 * @param {number[]} liveEmbedding
 * @param {string}   liveModel
 * @param {object}   options  - { faceConfidence, userId }
 */
function verifyBestEmbedding(storedRaws, liveEmbedding, liveModel, options = {}) {
  if (!Array.isArray(storedRaws) || storedRaws.length === 0) {
    return {
      ok: false, distance: null, cosineScore: 0, similarity: 0, compositeScore: 0,
      retake: false, reason: 'missing_embedding', zone: 'REJECT',
    };
  }

  let bestResult = null;

  for (let i = 0; i < storedRaws.length; i++) {
    const result = verifyFaceEmbedding(storedRaws[i], liveEmbedding, liveModel, {
      ...options,
      embeddingIdx: i,
    });

    const isBetter = !bestResult || (result.compositeScore ?? 0) > (bestResult.compositeScore ?? 0);
    if (isBetter) bestResult = result;

    // Short-circuit: found a clear ACCEPT, no need to check more
    if (result.ok) break;
  }

  if (storedRaws.length > 1) {
    console.info(`[FACE_MATCH] checked ${storedRaws.length} stored embeddings ` +
      `→ best compositeScore=${bestResult?.compositeScore?.toFixed(4)}, zone=${bestResult?.zone}`);
  }

  return bestResult;
}

module.exports = {
  // Config constants
  FACE_EUCLIDEAN_SCALE,
  FACE_COMPOSITE_ACCEPT,
  FACE_COMPOSITE_GRAY,
  FACE_COSINE_HARD_MIN,
  FACE_MIN_CONFIDENCE,
  // Backward-compat
  FACE_STRICT_DISTANCE,
  FACE_GRAY_ZONE_DISTANCE,
  FACE_MIN_COSINE,
  FACE_API_MAX_DISTANCE,
  FACE_API_MIN_SIMILARITY,
  // Math helpers
  bytesToVector,
  cosineSimilarity,
  euclideanDistance,
  distanceToSimilarity,
  computeCompositeScore,
  // Serialization
  parseEmbeddingPayload,
  serializeEmbedding,
  // Verification
  verifyFaceEmbedding,
  verifyBestEmbedding,
};
