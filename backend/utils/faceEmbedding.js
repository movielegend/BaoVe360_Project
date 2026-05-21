const FACE_MATCH_THRESHOLD_HISTOGRAM = 0.96;
const FACE_MATCH_THRESHOLD_FACEAPI = 0.6;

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
  if (!Array.isArray(a) || !Array.isArray(b) || a.length === 0 || b.length === 0) return 0;
  const n = Math.min(a.length, b.length);
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < n; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom ? dot / denom : 0;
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
      return { embedding: parsed.embedding, model: parsed.model || 'histogram' };
    }
    return null;
  } catch {
    return null;
  }
}

function serializeEmbedding(vec, model = 'histogram') {
  if (!Array.isArray(vec) || vec.length === 0) return null;
  const payload = model.startsWith('face-api') ? { model, embedding: vec } : vec;
  return Buffer.from(JSON.stringify(payload), 'utf8');
}

function thresholdForModel(model) {
  const m = String(model || '');
  if (m.startsWith('face-api')) return FACE_MATCH_THRESHOLD_FACEAPI;
  if (m.startsWith('rgb-center')) return FACE_MATCH_THRESHOLD_HISTOGRAM;
  return FACE_MATCH_THRESHOLD_HISTOGRAM;
}

function verifyFaceEmbedding(storedRaw, liveEmbedding, liveModel) {
  const stored = parseEmbeddingPayload(storedRaw);
  const liveArr = Array.isArray(liveEmbedding) ? liveEmbedding : null;
  if (!stored?.embedding || !liveArr || stored.embedding.length === 0 || liveArr.length === 0) {
    return { ok: false, score: 0, reason: 'missing_embedding' };
  }
  const model = liveModel || stored.model;
  const threshold = thresholdForModel(model);
  const score = cosineSimilarity(stored.embedding, liveArr);
  return {
    ok: score >= threshold,
    score,
    threshold,
    model,
    reason: score >= threshold ? 'match' : 'mismatch',
  };
}

module.exports = {
  FACE_MATCH_THRESHOLD_HISTOGRAM,
  FACE_MATCH_THRESHOLD_FACEAPI,
  bytesToVector,
  cosineSimilarity,
  parseEmbeddingPayload,
  serializeEmbedding,
  thresholdForModel,
  verifyFaceEmbedding,
};
