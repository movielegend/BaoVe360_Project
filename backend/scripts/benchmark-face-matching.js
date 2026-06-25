/**
 * Face Matching Benchmark
 * Run: node scripts/benchmark-face-matching.js
 *
 * Loads registered face embeddings and real check-in photos from the DB,
 * computes intra-person (same person) and inter-person (different persons)
 * Euclidean distance + cosine similarity, then outputs statistics and
 * proposes environment-variable-based thresholds.
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const path = require('path');
const sql = require('mssql');
const {
  parseEmbeddingPayload,
  euclideanDistance,
  cosineSimilarity,
} = require('../utils/faceEmbedding');
const { analyzeFaceBuffer, bufferFromPhotoInput } = require('../utils/faceRecognition');

const uploadDir = path.join(__dirname, '..', 'uploads');

const dbConfig = {
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  server: process.env.DB_SERVER || 'localhost',
  database: process.env.DB_NAME || 'BaoVe360',
  options: { trustServerCertificate: true, enableArithAbort: true },
};

function computeStats(arr) {
  if (!arr.length) return null;
  const sorted = [...arr].sort((a, b) => a - b);
  const n = sorted.length;
  const avg = arr.reduce((s, v) => s + v, 0) / n;
  const variance = arr.reduce((s, v) => s + (v - avg) ** 2, 0) / n;
  const std = Math.sqrt(variance);
  const pct = (p) => {
    if (n === 1) return sorted[0];
    const idx = (p / 100) * (n - 1);
    const lo = Math.floor(idx);
    const hi = Math.ceil(idx);
    return lo === hi ? sorted[lo] : sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
  };
  return { count: n, min: sorted[0], max: sorted[n - 1], avg, median: pct(50), p5: pct(5), p90: pct(90), p95: pct(95), p99: pct(99), std };
}

const f = (v) => (v == null ? '—' : Number(v).toFixed(4));
const LINE = '='.repeat(64);
const line = '-'.repeat(64);

function printStats(label, s) {
  if (!s) { console.log(`  ${label}: no data`); return; }
  console.log(`  ${label} (n=${s.count}):`);
  console.log(`    Min:    ${f(s.min)}  |  Max:   ${f(s.max)}`);
  console.log(`    Avg:    ${f(s.avg)}  |  StdDev: ${f(s.std)}`);
  console.log(`    Median: ${f(s.median)}`);
  console.log(`    P5:     ${f(s.p5)}   |  P90:   ${f(s.p90)}`);
  console.log(`    P95:    ${f(s.p95)}  |  P99:   ${f(s.p99)}`);
}

async function analyzePhoto(photoUri) {
  const buf = bufferFromPhotoInput(photoUri, uploadDir);
  if (!buf?.length) return null;
  const res = await analyzeFaceBuffer(buf).catch(() => null);
  return res?.ok && res.embedding ? res : null;
}

async function main() {
  console.log(LINE);
  console.log('  BaoVe360 — Face Matching Benchmark');
  console.log(LINE);

  let pool;
  try {
    pool = await sql.connect(dbConfig);
  } catch (e) {
    console.error('DB connection failed:', e.message);
    process.exit(1);
  }

  // ── 1. Load all FaceData (latest per user) ──────────────────────────────
  const faceRows = await pool.request().query(`
    SELECT fd.userId, fd.faceEmbedding, fd.photoUri, u.fullName
    FROM FaceData fd
    JOIN Users u ON u.id = fd.userId
    WHERE fd.faceEmbedding IS NOT NULL
    ORDER BY fd.updatedAt DESC
  `);

  const byUser = new Map();
  for (const row of faceRows.recordset) {
    if (!byUser.has(row.userId)) byUser.set(row.userId, row);
  }

  const users = [...byUser.values()].map((row) => ({
    userId: row.userId,
    name: row.fullName,
    regPhotoUri: row.photoUri,
    embedding: parseEmbeddingPayload(row.faceEmbedding)?.embedding ?? null,
  })).filter((u) => u.embedding);

  console.log(`\nLoaded ${users.length} users with registered embeddings.\n`);
  if (users.length < 1) {
    console.error('No face data found. Register faces first.');
    await pool.close();
    return;
  }

  // ── 2. Intra-person: stored embedding vs real check-in photos ───────────
  console.log(LINE);
  console.log('  INTRA-PERSON (same person, varied photos)');
  console.log(LINE);

  const intraD = [];
  const intraC = [];

  for (const u of users) {
    // Registration photo (re-analysed fresh)
    const regAnalysis = u.regPhotoUri ? await analyzePhoto(u.regPhotoUri) : null;
    if (regAnalysis) {
      const d = euclideanDistance(u.embedding, regAnalysis.embedding);
      const c = cosineSimilarity(u.embedding, regAnalysis.embedding);
      if (isFinite(d)) {
        intraD.push(d); intraC.push(c);
        console.log(`  ${u.name} | reg_photo       | dist=${f(d)} | cosine=${f(c)}`);
      }
    }

    // Check-in photos (last 10 successful)
    const ciRows = await pool.request()
      .input('userId', sql.Int, u.userId)
      .query(`
        SELECT TOP 10 photoUri, createdAt
        FROM CheckIns
        WHERE userId = @userId AND faceVerified = 1 AND photoUri IS NOT NULL
        ORDER BY createdAt DESC
      `);

    for (const row of ciRows.recordset) {
      const analysis = await analyzePhoto(row.photoUri);
      if (!analysis) continue;
      const d = euclideanDistance(u.embedding, analysis.embedding);
      const c = cosineSimilarity(u.embedding, analysis.embedding);
      if (!isFinite(d)) continue;
      intraD.push(d); intraC.push(c);
      const ts = new Date(row.createdAt).toISOString().substring(0, 10);
      console.log(`  ${u.name} | checkin ${ts} | dist=${f(d)} | cosine=${f(c)}`);
    }
  }

  // ── 3. Inter-person: pairwise stored embeddings ──────────────────────────
  console.log('');
  console.log(LINE);
  console.log('  INTER-PERSON (different persons, stored embeddings)');
  console.log(LINE);

  const interD = [];
  const interC = [];

  for (let i = 0; i < users.length; i++) {
    for (let j = i + 1; j < users.length; j++) {
      const d = euclideanDistance(users[i].embedding, users[j].embedding);
      const c = cosineSimilarity(users[i].embedding, users[j].embedding);
      if (!isFinite(d)) continue;
      interD.push(d); interC.push(c);
      console.log(`  ${users[i].name} vs ${users[j].name} | dist=${f(d)} | cosine=${f(c)}`);
    }
  }

  // Also: intra-person check-in embeddings vs other users' stored embeddings
  // (impostor attacking with real check-in photo of different person)
  for (const u of users) {
    const ciRows = await pool.request()
      .input('userId', sql.Int, u.userId)
      .query(`
        SELECT TOP 5 photoUri FROM CheckIns
        WHERE userId = @userId AND faceVerified = 1 AND photoUri IS NOT NULL
        ORDER BY createdAt DESC
      `);
    for (const row of ciRows.recordset) {
      const analysis = await analyzePhoto(row.photoUri);
      if (!analysis) continue;
      for (const other of users) {
        if (other.userId === u.userId) continue;
        const d = euclideanDistance(other.embedding, analysis.embedding);
        const c = cosineSimilarity(other.embedding, analysis.embedding);
        if (!isFinite(d)) continue;
        interD.push(d); interC.push(c);
        console.log(`  [stored:${other.name}] vs [checkin:${u.name}] | dist=${f(d)} | cosine=${f(c)}`);
      }
    }
  }

  // ── 4. Statistics ────────────────────────────────────────────────────────
  const sIntraD = computeStats(intraD);
  const sInterD = computeStats(interD);
  const sIntraC = computeStats(intraC);
  const sInterC = computeStats(interC);

  console.log('');
  console.log(LINE);
  console.log('  EUCLIDEAN DISTANCE STATISTICS');
  console.log(LINE);
  printStats('Intra-person (same person)', sIntraD);
  console.log('');
  printStats('Inter-person (diff person)', sInterD);

  console.log('');
  console.log(LINE);
  console.log('  COSINE SIMILARITY STATISTICS');
  console.log(LINE);
  printStats('Intra-person (same person)', sIntraC);
  console.log('');
  printStats('Inter-person (diff person)', sInterC);

  // ── 5. Threshold recommendation ──────────────────────────────────────────
  console.log('');
  console.log(LINE);
  console.log('  THRESHOLD RECOMMENDATION');
  console.log(LINE);

  if (!sIntraD) {
    console.log('  Not enough intra-person data for recommendation.');
    console.log('  Tip: Complete at least a few successful check-ins first,');
    console.log('       then rerun this script.');
    await pool.close();
    return;
  }

  const MARGIN = 0.02;
  const strictDist = parseFloat((sIntraD.p95 + MARGIN).toFixed(4));
  let grayUpper;
  if (sInterD && sInterD.min > strictDist) {
    // Safe separation: gray zone top = midpoint between intra P99 and inter min
    grayUpper = parseFloat(((sIntraD.p99 + sInterD.min) / 2).toFixed(4));
  } else {
    grayUpper = parseFloat((sIntraD.p99 + MARGIN).toFixed(4));
  }
  const minCosine = parseFloat((sIntraC ? Math.max(0, sIntraC.p5 - MARGIN) : 0.88).toFixed(4));

  console.log(`  Intra P95 (distance): ${f(sIntraD.p95)}`);
  console.log(`  Intra P99 (distance): ${f(sIntraD.p99)}`);
  if (sInterD) console.log(`  Inter min (distance): ${f(sInterD.min)}`);
  console.log('');
  console.log(`  → FACE_STRICT_DISTANCE   = ${strictDist}`);
  console.log(`    Pass gate. Below this + cosine gate = HIGH_CONFIDENCE match.`);
  console.log(`    Formula: intra P95 + ${MARGIN} safety margin.`);
  console.log('');
  console.log(`  → FACE_GRAY_ZONE_DISTANCE = ${grayUpper}`);
  console.log(`    Above strict but below this = LOW_CONFIDENCE → ask for retake.`);
  if (sInterD) {
    console.log(`    Formula: midpoint(intra P99, inter min) = midpoint(${f(sIntraD.p99)}, ${f(sInterD.min)}).`);
  }
  console.log('');
  console.log(`  → FACE_MIN_COSINE        = ${minCosine}`);
  console.log(`    Second gate when distance ≤ FACE_STRICT_DISTANCE.`);
  console.log(`    Formula: intra cosine P5 − ${MARGIN}.`);
  console.log('');
  console.log(`  → FACE_MIN_CONFIDENCE    = 0.90`);
  console.log(`    Below this face detection confidence → demote to gray zone even if distance OK.`);
  console.log('');

  if (sInterD) {
    const overlap = sInterD.min < strictDist;
    if (overlap) {
      console.log(`  ⚠  WARNING: inter-person min (${f(sInterD.min)}) < strict threshold (${strictDist})`);
      console.log(`     Distribution OVERLAPS. An impostor could land below the pass gate.`);
      console.log(`     Mitigations:`);
      console.log(`       1. Rely more heavily on Gemini anti-spoof`);
      console.log(`       2. Lower gray zone upper until no overlap`);
      console.log(`       3. Collect more photos to re-run benchmark`);
    } else {
      const gap = (sInterD.min - strictDist).toFixed(4);
      console.log(`  ✓  CLEAR SEPARATION: inter min (${f(sInterD.min)}) > strict (${strictDist})`);
      console.log(`     Gap = ${gap}. Impostor cannot reach the pass zone.`);
    }
  } else {
    console.log(`  ℹ  Only 1 user — inter-person stats unavailable.`);
    console.log(`     Recommendation is based on intra-person spread only.`);
  }

  console.log('');
  console.log(line);
  console.log('  Copy these lines into backend/.env:');
  console.log(line);
  console.log(`  FACE_STRICT_DISTANCE=${strictDist}`);
  console.log(`  FACE_GRAY_ZONE_DISTANCE=${grayUpper}`);
  console.log(`  FACE_MIN_COSINE=${minCosine}`);
  console.log(`  FACE_MIN_CONFIDENCE=0.90`);
  console.log(LINE);

  await pool.close();
}

main().catch((e) => { console.error(e); process.exit(1); });
