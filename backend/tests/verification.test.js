const test = require('node:test');
const assert = require('node:assert/strict');

const {
  FACE_API_MAX_DISTANCE,
  serializeEmbedding,
  verifyFaceEmbedding,
} = require('../utils/faceEmbedding');
const { parseGeminiResult } = require('../utils/geminiAntiSpoof');
const { evaluateLiveness } = require('../utils/attendanceVerification');

function descriptor(first = 0) {
  const values = new Array(128).fill(0);
  values[0] = first;
  return values;
}

function face(yaw, embedding = descriptor(0)) {
  return {
    ok: true,
    pose: { yaw, roll: 0 },
    embedding,
  };
}

test('face-api matching rejects legacy histogram embeddings', () => {
  const legacy = Buffer.from(JSON.stringify(descriptor(0)), 'utf8');
  const result = verifyFaceEmbedding(legacy, descriptor(0), 'face-api-ssd-v1');
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'legacy_embedding_requires_enrollment');
});

test('face-api matching accepts distance at threshold and rejects above it', () => {
  const stored = serializeEmbedding(descriptor(0), 'face-api-ssd-v1');
  const accepted = verifyFaceEmbedding(stored, descriptor(FACE_API_MAX_DISTANCE), 'face-api-ssd-v1');
  const rejected = verifyFaceEmbedding(stored, descriptor(FACE_API_MAX_DISTANCE + 0.01), 'face-api-ssd-v1');
  assert.equal(accepted.ok, true);
  assert.equal(rejected.ok, false);
});

test('Gemini parser fails closed for invalid JSON and spoof types', () => {
  assert.equal(parseGeminiResult('not-json').isRealPerson, false);
  assert.equal(parseGeminiResult(JSON.stringify({
    isRealPerson: false,
    type: 'SCREEN_PHOTO',
    confidence: 99,
    reason: 'screen bezel',
  })).isRealPerson, false);
});

test('Gemini parser accepts only consistent REAL_PERSON result', () => {
  const result = parseGeminiResult(JSON.stringify({
    isRealPerson: true,
    type: 'REAL_PERSON',
    confidence: 95,
    reason: 'live depth cues',
  }));
  assert.equal(result.isRealPerson, true);
  assert.equal(result.type, 'REAL_PERSON');
});

test('liveness requires requested direction and the same identity', () => {
  const neutral = face(0);
  assert.equal(evaluateLiveness(neutral, face(0.2), 'TURN_LEFT').ok, true);
  assert.equal(evaluateLiveness(neutral, face(-0.2), 'TURN_LEFT').ok, false);
  assert.equal(evaluateLiveness(neutral, face(-0.2), 'TURN_RIGHT').ok, true);
  assert.equal(evaluateLiveness(neutral, face(0.2, descriptor(0.5)), 'TURN_LEFT').ok, false);
});
