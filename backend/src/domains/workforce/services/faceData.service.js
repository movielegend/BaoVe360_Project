'use strict';
const path = require('path');
const fs   = require('fs');
const {
  analyzeFacePhoto,
  analyzeFaceBuffer,
  preprocessBuffer,
  computeEmbeddingFromPhoto,
} = require('../../../../utils/faceRecognition');
const {
  parseEmbeddingPayload,
  serializeEmbedding,
  verifyBestEmbedding,
  cosineSimilarity,
} = require('../../../../utils/faceEmbedding');
const { analyzeAntiSpoof }    = require('../../../../utils/geminiAntiSpoof');
const { GEMINI_FAKE_TYPES }   = require('../../../../utils/attendanceVerification');
const { FACE_QUALITY_MSG, ANGLE_LABELS } = require('../utils/face.utils');
const { uploadDir }           = require('../../../middleware/upload');
const logger                  = require('../../../../utils/logger');

const MULTI_REG_ANGLES = [
  { field: 'photo_front', angle: 'front', allowTurnedFace: false },
  { field: 'photo_left',  angle: 'left',  allowTurnedFace: true  },
  { field: 'photo_right', angle: 'right', allowTurnedFace: true  },
];

function saveBase64FacePhoto(photoUri, userId, prefix = 'face') {
  if (!photoUri || !photoUri.startsWith('data:image')) return photoUri;
  const matches = photoUri.match(/^data:image\/([A-Za-z-+/]+);base64,(.+)$/);
  if (!matches) return photoUri;
  const ext      = matches[1] === 'jpeg' ? 'jpg' : matches[1];
  const filename = `${prefix}_${Date.now()}_${userId}.${ext}`;
  const filepath = path.join(uploadDir, filename);
  fs.writeFileSync(filepath, Buffer.from(matches[2], 'base64'));
  return `/uploads/${filename}`;
}

module.exports = function createFaceDataService({ getPool, sql }) {
  async function getMyFaceData(userId) {
    const pool   = await getPool();
    const result = await pool.request().input('userId', sql.Int, userId)
      .query(`SELECT TOP 1 photoUri, faceEmbedding FROM FaceData WHERE userId = @userId
              ORDER BY CASE WHEN faceEmbedding IS NOT NULL THEN 0 ELSE 1 END, updatedAt DESC`);
    const row     = result.recordset[0] || null;
    const payload = row?.faceEmbedding ? parseEmbeddingPayload(row.faceEmbedding) : null;
    return {
      photoUri:       row?.photoUri || null,
      hasEmbedding:   !!(payload?.embedding?.length),
      embeddingModel: payload?.model || null,
    };
  }

  async function computeEmbedding(photoUri) {
    const result = await computeEmbeddingFromPhoto(photoUri, uploadDir);
    if (!result?.embedding) return { failed: true };
    return { embedding: result.embedding, model: result.model };
  }

  async function verifyFace(userId, photoUri) {
    const pool = await getPool();
    const rows = await pool.request().input('userId', sql.Int, userId)
      .query('SELECT faceEmbedding FROM FaceData WHERE userId = @userId AND faceEmbedding IS NOT NULL ORDER BY updatedAt DESC');
    if (!rows.recordset.length) return { noData: true };
    const live = await computeEmbeddingFromPhoto(photoUri, uploadDir);
    if (!live?.embedding) return { noFace: true };
    const storedRaws = rows.recordset.map((r) => r.faceEmbedding);
    const verify     = verifyBestEmbedding(storedRaws, live.embedding, live.model, {
      faceConfidence: live.faceConfidence ?? 1.0,
      userId,
    });
    return { ok: verify.ok, score: verify.compositeScore ?? verify.score, threshold: verify.threshold, model: live.model, zone: verify.zone };
  }

  async function registerFace(userId, photoUri) {
    const savedPhotoPath = saveBase64FacePhoto(photoUri, userId, 'face_reg');
    const computed       = await computeEmbeddingFromPhoto(photoUri, uploadDir);
    if (!computed?.embedding?.length) return { noFace: true };
    const embeddingBuf = serializeEmbedding(computed.embedding, computed.model);
    if (!embeddingBuf) return { invalid: true };

    const pool     = await getPool();
    const existing = await pool.request().input('userId', sql.Int, userId)
      .query('SELECT TOP 1 id FROM FaceData WHERE userId = @userId');
    if (existing.recordset[0]) {
      await pool.request()
        .input('userId',        sql.Int,               userId)
        .input('photoUri',      sql.NVarChar,          savedPhotoPath)
        .input('faceEmbedding', sql.VarBinary(sql.MAX), embeddingBuf)
        .query(`UPDATE FaceData SET photoUri = @photoUri, faceEmbedding = @faceEmbedding, updatedAt = SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00') WHERE userId = @userId`);
    } else {
      await pool.request()
        .input('userId',        sql.Int,               userId)
        .input('photoUri',      sql.NVarChar,          savedPhotoPath)
        .input('faceEmbedding', sql.VarBinary(sql.MAX), embeddingBuf)
        .query(`INSERT INTO FaceData (userId, photoUri, faceEmbedding) VALUES (@userId, @photoUri, @faceEmbedding)`);
    }
    return { ok: true };
  }

  async function validatePhoto(photoUri, angle) {
    const allowTurnedFace = angle === 'left' || angle === 'right';
    const analysis        = await analyzeFacePhoto(photoUri, uploadDir, { allowTurnedFace });
    if (!analysis?.ok) {
      return {
        ok: false, reason: analysis?.reason || 'UNKNOWN',
        faceConfidence: analysis?.faceConfidence ?? 0,
        quality: analysis?.quality || null,
        error:   FACE_QUALITY_MSG[analysis?.reason] || 'Ảnh chưa đạt yêu cầu. Vui lòng chụp lại.',
      };
    }
    return { ok: true, faceConfidence: analysis.faceConfidence, quality: analysis.quality };
  }

  async function registerMultiFace(userId, files) {
    const results = [];
    for (const { field, angle, allowTurnedFace } of MULTI_REG_ANGLES) {
      const file = files?.[field]?.[0];
      if (!file?.buffer?.length) {
        return { failed: true, failedAngle: angle, error: `Thiếu ảnh ${ANGLE_LABELS[angle]}. Vui lòng chụp lại.` };
      }
      const analysis = await analyzeFaceBuffer(file.buffer, { allowTurnedFace });
      if (!analysis?.ok) {
        return {
          failed: true, failedAngle: angle, reason: analysis?.reason,
          error: `Ảnh ${ANGLE_LABELS[angle]}: ${FACE_QUALITY_MSG[analysis?.reason] || 'không đạt chất lượng. Vui lòng chụp lại.'}`,
        };
      }
      results.push({ angle, analysis, buffer: file.buffer });
    }

    const frontBuf = results.find((r) => r.angle === 'front')?.buffer;
    if (frontBuf) {
      const antiSpoof = await analyzeAntiSpoof(frontBuf).catch(() => null);
      if (antiSpoof && GEMINI_FAKE_TYPES.has(antiSpoof.type)) {
        return { failed: true, failedAngle: 'front', reason: antiSpoof.type, error: 'Ảnh nhìn thẳng không hợp lệ. Vui lòng chụp trực tiếp bằng camera, không dùng ảnh in hoặc ảnh màn hình.' };
      }
    }

    for (let i = 0; i < results.length; i++) {
      for (let j = i + 1; j < results.length; j++) {
        const sim = cosineSimilarity(results[i].analysis.embedding, results[j].analysis.embedding);
        if (sim > 0.998) {
          return {
            failed: true, failedAngle: results[j].angle, reason: 'DUPLICATE_PHOTO',
            error: `Ảnh "${ANGLE_LABELS[results[i].angle]}" và "${ANGLE_LABELS[results[j].angle]}" giống hệt nhau. Hãy chụp đúng góc yêu cầu.`,
          };
        }
      }
    }

    const pool = await getPool();
    await pool.request().input('userId', sql.Int, userId).query('DELETE FROM FaceData WHERE userId = @userId');

    for (const { angle, analysis, buffer } of results) {
      const preprocessed = await preprocessBuffer(buffer);
      const filename      = `face_${angle}_${Date.now()}_${userId}.jpg`;
      const filepath      = path.join(uploadDir, filename);
      fs.writeFileSync(filepath, preprocessed);
      const savedPath    = `/uploads/${filename}`;
      const embeddingBuf = serializeEmbedding(analysis.embedding, analysis.model);
      await pool.request()
        .input('userId',         sql.Int,               userId)
        .input('photoUri',       sql.NVarChar(500),     savedPath)
        .input('faceEmbedding',  sql.VarBinary(sql.MAX), embeddingBuf)
        .input('embeddingLabel', sql.NVarChar(20),      angle)
        .query(`INSERT INTO FaceData (userId, photoUri, faceEmbedding, embeddingLabel) VALUES (@userId, @photoUri, @faceEmbedding, @embeddingLabel)`);
    }
    logger.info({ tag: '[FACE_MULTI_REG]', msg: 'stored 3 embeddings (front/left/right)', userId });
    return { ok: true };
  }

  async function addEmbedding(userId, photoUri) {
    const computed = await computeEmbeddingFromPhoto(photoUri, uploadDir);
    if (!computed?.embedding?.length) return { noFace: true };
    const embeddingBuf = serializeEmbedding(computed.embedding, computed.model);
    if (!embeddingBuf) return { invalid: true };

    const pool     = await getPool();
    const countRow = await pool.request().input('userId', sql.Int, userId)
      .query('SELECT COUNT(*) AS cnt FROM FaceData WHERE userId = @userId');
    const count = countRow.recordset[0]?.cnt ?? 0;
    if (count >= 4) return { limitReached: true };

    const savedPhotoPath = saveBase64FacePhoto(photoUri, userId, 'face_extra');
    await pool.request()
      .input('userId',        sql.Int,               userId)
      .input('photoUri',      sql.NVarChar,          savedPhotoPath)
      .input('faceEmbedding', sql.VarBinary(sql.MAX), embeddingBuf)
      .query(`INSERT INTO FaceData (userId, photoUri, faceEmbedding) VALUES (@userId, @photoUri, @faceEmbedding)`);
    return { ok: true, totalEmbeddings: count + 1 };
  }

  async function syncEmbedding(userId) {
    const pool = await getPool();
    const rows = await pool.request().input('userId', sql.Int, userId)
      .query('SELECT id, photoUri FROM FaceData WHERE userId = @userId AND photoUri IS NOT NULL ORDER BY updatedAt DESC');
    if (!rows.recordset.length) return { noData: true };

    let synced = 0;
    let failed = 0;
    for (const row of rows.recordset) {
      const computed = await computeEmbeddingFromPhoto(row.photoUri, uploadDir);
      if (!computed?.embedding?.length) {
        logger.warn({ tag: '[FACE_SYNC]', msg: 'could not re-compute embedding', userId, photoUri: row.photoUri });
        failed++;
        continue;
      }
      const embeddingBuf = serializeEmbedding(computed.embedding, computed.model);
      if (!embeddingBuf) { failed++; continue; }
      await pool.request()
        .input('id',            sql.Int,               row.id)
        .input('faceEmbedding', sql.VarBinary(sql.MAX), embeddingBuf)
        .query(`UPDATE FaceData SET faceEmbedding = @faceEmbedding, updatedAt = SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00') WHERE id = @id`);
      synced++;
    }
    if (!synced) return { syncFailed: true, failed, total: rows.recordset.length };
    return { ok: true, synced, failed, total: rows.recordset.length };
  }

  return { getMyFaceData, computeEmbedding, verifyFace, registerFace, validatePhoto, registerMultiFace, addEmbedding, syncEmbedding };
};
