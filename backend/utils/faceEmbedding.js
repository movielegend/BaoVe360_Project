// Thresholds are read from env vars so they can be tuned without code changes.
// Run `node scripts/benchmark-face-matching.js` to compute recommended values
// from your real data, then copy the output into .env.
const FACE_STRICT_DISTANCE = parseFloat(process.env.FACE_STRICT_DISTANCE || '0.45');
const FACE_GRAY_ZONE_DISTANCE = parseFloat(process.env.FACE_GRAY_ZONE_DISTANCE || '0.50');
const FACE_MIN_COSINE = parseFloat(process.env.FACE_MIN_COSINE || '0.88');
// Face detection confidence gate: even if distance/cosine pass, low detection
// confidence (blurry, dark, partial) sends the match to the gray zone.
const FACE_MIN_CONFIDENCE = parseFloat(process.env.FACE_MIN_CONFIDENCE || '0.90');

// Backward-compat aliases for callers that imported the old names.
const FACE_API_MAX_DISTANCE = FACE_STRICT_DISTANCE;
const FACE_API_MIN_SIMILARITY = parseFloat((1 - FACE_STRICT_DISTANCE).toFixed(4));

function bytesToVector(bytes, bins = 128) {
  const v = new Array(bins).fill(0);
  for (let i = 0; i < bytes.length; i++) {
    v[i % bins] += bytes[i] / 255.0;
  }
  let norm = 0;
  for (let i = 0; i < v.length; i++) norm += v[i] * v[i];
  norm = Math.sqrt(norm);
  if (norm > 0) {
    for (let i = 0; i < v.length; i++) v[i] /= norm;
  }
  return v;
}

function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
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
    const delta = a[i] - b[i];
    sum += delta * delta;
  }
  return Math.sqrt(sum);
}

function distanceToSimilarity(distance) {
  if (!Number.isFinite(distance)) return 0;
  return Math.max(0, Math.min(1, 1 - distance));
}

function parseEmbeddingPayload(raw) {
  if (!raw) return null;
  try {
    let parsed = raw;
    if (Buffer.isBuffer(raw)) parsed = JSON.parse(raw.toString('utf8'));
    else if (typeof raw === 'string') parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return { embedding: parsed, model: 'histogram-legacy' };
    }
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

/**
 * Verify a live face embedding against the stored registration embedding.
 *
 * options.faceConfidence — detection score from face-api (0–1). When below
 * FACE_MIN_CONFIDENCE the match is demoted to LOW_CONFIDENCE even if
 * Euclidean/cosine gates pass, so the client can ask the user to retake
 * with a clearer photo rather than hard-rejecting.
 *
 * Returns:
 *   ok      — true only for HIGH_CONFIDENCE matches
 *   zone    — 'HIGH_CONFIDENCE' | 'LOW_CONFIDENCE' | 'COSINE_GATE_FAIL' | 'REJECT'
 *   retake  — true when the best action is to retake the photo (gray zone or poor quality)
 *   reason  — machine-readable failure code
 */
function verifyFaceEmbedding(storedRaw, liveEmbedding, liveModel, options = {}) {
  const { faceConfidence = 1.0 } = options;

  const stored = parseEmbeddingPayload(storedRaw);
  const liveArr = Array.isArray(liveEmbedding) ? liveEmbedding : null;
  if (!stored?.embedding || !liveArr) {
    console.warn('[FACE_MATCH] missing_embedding', {
      hasStored: !!stored?.embedding,
      hasLive: !!liveArr,
    });
    return { ok: false, distance: null, similarity: 0, retake: false, reason: 'missing_embedding' };
  }

  const model = liveModel || stored.model;
  if (!String(stored.model).startsWith('face-api') || !String(model).startsWith('face-api')) {
    console.warn('[FACE_MATCH] legacy_embedding_requires_enrollment', {
      storedModel: stored.model,
      liveModel: model,
    });
    return {
      ok: false,
      distance: null,
      similarity: 0,
      threshold: FACE_STRICT_DISTANCE,
      model,
      retake: false,
      reason: 'legacy_embedding_requires_enrollment',
    };
  }

  if (stored.embedding.length !== liveArr.length) {
    console.warn('[FACE_MATCH] descriptor_dimension_mismatch', {
      storedDims: stored.embedding.length,
      liveDims: liveArr.length,
    });
    return {
      ok: false,
      distance: null,
      similarity: 0,
      threshold: FACE_STRICT_DISTANCE,
      model,
      retake: false,
      reason: 'descriptor_dimension_mismatch',
    };
  }

  const distance = euclideanDistance(stored.embedding, liveArr);
  const cosineScore = cosineSimilarity(stored.embedding, liveArr);
  const similarity = distanceToSimilarity(distance);

  let ok, zone, reason, retake;

  if (distance > FACE_GRAY_ZONE_DISTANCE) {
    // Clearly a different person.
    ok = false; zone = 'REJECT'; reason = 'FACE_MISMATCH'; retake = false;
  } else if (distance > FACE_STRICT_DISTANCE) {
    // Distance is in the borderline band (FACE_STRICT_DISTANCE < d ≤ FACE_GRAY_ZONE_DISTANCE).
    // Could be the same person with a lower-quality photo — ask to retake, don't hard-reject.
    ok = false; zone = 'LOW_CONFIDENCE'; reason = 'LOW_CONFIDENCE_MATCH'; retake = true;
  } else if (cosineScore < FACE_MIN_COSINE) {
    // Euclidean distance is tight but cosine (independent formula) disagrees — genuine mismatch.
    ok = false; zone = 'COSINE_GATE_FAIL'; reason = 'COSINE_GATE_FAIL'; retake = false;
  } else if (faceConfidence < FACE_MIN_CONFIDENCE) {
    // Geometry and distance pass, but the detector isn't confident about the face
    // (blur, occlusion, lighting).  Ask for a clearer photo rather than outright reject.
    ok = false; zone = 'LOW_CONFIDENCE'; reason = 'LOW_CONFIDENCE_MATCH'; retake = true;
  } else {
    ok = true; zone = 'HIGH_CONFIDENCE'; reason = 'match'; retake = false;
  }

  console.info('[FACE_MATCH]', JSON.stringify({
    storedDims: stored.embedding.length,
    liveDims: liveArr.length,
    storedModel: stored.model,
    liveModel: model,
    distance: Number(distance.toFixed(4)),
    cosineScore: Number(cosineScore.toFixed(4)),
    similarity: Number(similarity.toFixed(4)),
    faceConfidence: Number(faceConfidence.toFixed(4)),
    strictDistance: FACE_STRICT_DISTANCE,
    grayZoneDistance: FACE_GRAY_ZONE_DISTANCE,
    minCosine: FACE_MIN_COSINE,
    minConfidence: FACE_MIN_CONFIDENCE,
    zone,
    ok,
    reason,
  }));

  return {
    ok,
    distance,
    cosineScore,
    similarity,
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

module.exports = {
  FACE_STRICT_DISTANCE,
  FACE_GRAY_ZONE_DISTANCE,
  FACE_MIN_COSINE,
  FACE_MIN_CONFIDENCE,
  // Backward-compat aliases
  FACE_API_MAX_DISTANCE,
  FACE_API_MIN_SIMILARITY,
  bytesToVector,
  cosineSimilarity,
  euclideanDistance,
  distanceToSimilarity,
  parseEmbeddingPayload,
  serializeEmbedding,
  verifyFaceEmbedding,
};
