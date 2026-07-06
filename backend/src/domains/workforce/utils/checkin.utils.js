const path   = require('path');
const fs     = require('fs');
const logger = require('../../../../utils/logger');

const { sql, getPool }                                       = require('../../../database/connection');
const { uploadDir, resolveUploadAbsolutePath, toUploadRelativePath } = require('../../../middleware/upload');
const { analyzeFacePhoto, bufferFromPhotoInput }             = require('../../../../utils/faceRecognition');
const { verifyBestEmbedding }                                = require('../../../../utils/faceEmbedding');
const { analyzeAntiSpoof }                                   = require('../../../../utils/geminiAntiSpoof');
const { buildVerificationResult, GEMINI_FAKE_TYPES }         = require('../../../../utils/attendanceVerification');
const { addWatermark }                                       = require('../../../../utils/watermark');

// ── Geo ────────────────────────────────────────────────────────────────────────

function calculateDistance(lat1, lon1, lat2, lon2) {
  const R  = 6371000;
  const φ1 = (lat1 * Math.PI) / 180;
  const φ2 = (lat2 * Math.PI) / 180;
  const Δφ = ((lat2 - lat1) * Math.PI) / 180;
  const Δλ = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
    Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// ── Target lookup ──────────────────────────────────────────────────────────────

async function resolveTargetInfo(poolRef, targetId) {
  if (typeof targetId === 'string') {
    const result = await poolRef.request()
      .input('code', sql.NVarChar, targetId)
      .query('SELECT id, name, latitude, longitude, radiusMeters FROM Targets WHERE targetCode = @code');
    return result.recordset[0] || null;
  }
  if (typeof targetId === 'number') {
    const result = await poolRef.request()
      .input('id', sql.Int, targetId)
      .query('SELECT id, name, latitude, longitude, radiusMeters FROM Targets WHERE id = @id');
    return result.recordset[0] || null;
  }
  return null;
}

// ── Face quality messages (check-in variant) ──────────────────────────────────

const FACE_QUALITY_MESSAGES = {
  NO_FACE:              'Không phát hiện khuôn mặt. Đảm bảo khuôn mặt nằm trong khung hình.',
  MULTIPLE_FACES:       'Phát hiện nhiều hơn một khuôn mặt. Chỉ để một người trong khung hình.',
  LOW_FACE_CONFIDENCE:  'Không nhận diện được khuôn mặt rõ. Vui lòng chụp lại.',
  FACE_TOO_SMALL:       'Khuôn mặt quá nhỏ. Đưa khuôn mặt lại gần camera hơn.',
  IMAGE_TOO_DARK:       'Ảnh quá tối. Vui lòng chụp ở nơi có đủ ánh sáng.',
  IMAGE_OVEREXPOSED:    'Ảnh quá sáng. Tránh ánh đèn hoặc nắng chiếu thẳng vào mặt.',
  IMAGE_TOO_BLURRY:     'Ảnh bị mờ. Giữ tay cố định và chụp lại.',
  FACE_YAW_TOO_HIGH:    'Vui lòng nhìn thẳng vào camera, không quay đầu sang ngang.',
  FACE_ROLL_TOO_HIGH:   'Vui lòng giữ đầu thẳng đứng, không nghiêng đầu.',
  FACE_POSSIBLY_OCCLUDED: 'Khuôn mặt bị che khuất. Bỏ kính, khẩu trang hoặc vật cản nếu có.',
  INVALID_IMAGE:        'Ảnh không hợp lệ. Vui lòng thử lại.',
};

function getFaceQualityMessage(code) {
  return FACE_QUALITY_MESSAGES[code] || `Ảnh không đạt chất lượng (${code}). Vui lòng chụp lại.`;
}

// ── Attendance verification log ────────────────────────────────────────────────

function writeAttendanceVerificationLog({
  userId, checkType, targetId,
  gpsDistance, neutralAnalysis, faceMatch, geminiResult,
  verificationScore, accepted, failure,
}) {
  logger.info({
    tag:               '[ATTENDANCE_VERIFICATION]',
    userId,
    checkType,
    targetId,
    accepted,
    failure:           failure || null,
    gpsDistance:       Number.isFinite(gpsDistance) ? Number(gpsDistance.toFixed(2)) : null,
    faceCount:         neutralAnalysis?.faceCount ?? null,
    faceConfidence:    neutralAnalysis?.faceConfidence ?? null,
    embeddingDistance: faceMatch?.distance ?? null,
    similarityScore:   faceMatch?.similarity ?? null,
    geminiResult:      geminiResult || null,
    verificationScore: verificationScore ?? 0,
  });
}

// ── Core attendance verifier ───────────────────────────────────────────────────

async function verifyAttendancePayload({ pool: poolRef, userId, body }) {
  const { targetId, checkType, lat, lng, photoUri } = body;

  const normalizedType = String(checkType || '').toLowerCase();
  if (!['checkin', 'checkout'].includes(normalizedType)) {
    return { ok: false, status: 400, error: 'Loại chấm công không hợp lệ.', code: 'INVALID_CHECK_TYPE' };
  }

  // Guard: no duplicate checkin; no checkout without prior checkin today
  const lastCheckRes = await poolRef.request()
    .input('userId', sql.Int, userId)
    .query(`SELECT TOP 1 checkType FROM CheckIns
            WHERE userId = @userId AND isDeleted = 0
              AND CAST(checkTime AS DATE) = CAST(SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00') AS DATE)
            ORDER BY checkTime DESC, id DESC`);
  const lastCheckType = (lastCheckRes.recordset[0]?.checkType || '').toLowerCase();

  if (normalizedType === 'checkin' && lastCheckType === 'checkin') {
    return { ok: false, status: 409, error: 'Bạn đã chấm công vào ca rồi. Vui lòng chấm công ra ca trước.', code: 'ALREADY_CHECKED_IN' };
  }
  if (normalizedType === 'checkout' && lastCheckType !== 'checkin') {
    const msg = lastCheckType === 'checkout'
      ? 'Bạn đã chấm công ra ca rồi.'
      : 'Chưa có chấm công vào ca hôm nay.';
    return { ok: false, status: 409, error: msg, code: 'CHECKOUT_WITHOUT_CHECKIN' };
  }

  const latitude  = Number(lat);
  const longitude = Number(lng);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return { ok: false, status: 400, error: 'Tọa độ GPS không hợp lệ.', code: 'INVALID_GPS' };
  }

  const targetInfo = await resolveTargetInfo(poolRef, targetId);
  if (!targetInfo) {
    return { ok: false, status: 400, error: 'Không tìm thấy mục tiêu.', code: 'TARGET_NOT_FOUND' };
  }
  if (targetInfo.latitude == null || targetInfo.longitude == null) {
    return { ok: false, status: 409, error: 'Mục tiêu chưa cấu hình GPS.', code: 'TARGET_GPS_NOT_CONFIGURED' };
  }

  const gpsDistance   = calculateDistance(latitude, longitude, Number(targetInfo.latitude), Number(targetInfo.longitude));
  const allowedRadius = Number(targetInfo.radiusMeters || 50);

  logger.info({
    tag:            '[GPS_VALIDATE]',
    userId,
    checkType:       normalizedType,
    userLat:         latitude,
    userLng:         longitude,
    targetId:        targetInfo.id,
    targetName:      targetInfo.name,
    targetLat:       Number(targetInfo.latitude),
    targetLng:       Number(targetInfo.longitude),
    radiusMeters:    allowedRadius,
    distanceMeters:  Number.isFinite(gpsDistance) ? Number(gpsDistance.toFixed(2)) : null,
    isInside:        Number.isFinite(gpsDistance) && gpsDistance <= allowedRadius,
    rejectReason:    (!Number.isFinite(gpsDistance) || gpsDistance > allowedRadius) ? 'GPS_OUTSIDE_GEOFENCE' : null,
  });

  if (!Number.isFinite(gpsDistance) || gpsDistance > allowedRadius) {
    writeAttendanceVerificationLog({ userId, checkType: normalizedType, targetId: targetInfo.id, gpsDistance, accepted: false, failure: 'GPS_OUTSIDE_GEOFENCE' });
    return {
      ok: false,
      status: 403,
      error: `Bạn đang ngoài phạm vi chấm công (${Math.round(gpsDistance)}m / ${allowedRadius}m).`,
      code: 'GPS_OUTSIDE_GEOFENCE',
      gpsDistance,
    };
  }

  if (!photoUri) {
    return { ok: false, status: 400, error: 'Thiếu ảnh chấm công.', code: 'PHOTO_REQUIRED' };
  }

  const faceRows = await poolRef.request()
    .input('userId', sql.Int, userId)
    .query('SELECT id, faceEmbedding FROM FaceData WHERE userId = @userId AND faceEmbedding IS NOT NULL ORDER BY updatedAt DESC');
  if (!faceRows.recordset.length) {
    writeAttendanceVerificationLog({ userId, checkType: normalizedType, targetId: targetInfo.id, gpsDistance, accepted: false, failure: 'FACE_ENROLLMENT_REQUIRED' });
    return {
      ok: false,
      status: 409,
      error: 'Chưa có dữ liệu khuôn mặt hợp lệ. Vui lòng đăng ký lại khuôn mặt.',
      code: 'FACE_ENROLLMENT_REQUIRED',
    };
  }

  // Start Gemini anti-spoof in parallel with TF face analysis
  const neutralBuffer = bufferFromPhotoInput(photoUri, uploadDir);
  const geminiPromise = neutralBuffer?.length
    ? analyzeAntiSpoof(neutralBuffer).catch(() => ({ isRealPerson: false, type: 'UNKNOWN', confidence: 0, reason: 'GEMINI_ERROR', isTransient: true }))
    : Promise.resolve({ isRealPerson: false, type: 'UNKNOWN', confidence: 0, reason: 'INVALID_IMAGE' });

  const neutralAnalysis = await analyzeFacePhoto(photoUri, uploadDir);
  if (!neutralAnalysis?.ok) {
    writeAttendanceVerificationLog({ userId, checkType: normalizedType, targetId: targetInfo.id, gpsDistance, neutralAnalysis, accepted: false, failure: neutralAnalysis?.reason || 'FACE_ANALYSIS_FAILED' });
    return {
      ok: false,
      status: 422,
      error: getFaceQualityMessage(neutralAnalysis?.reason),
      code: neutralAnalysis?.reason || 'FACE_ANALYSIS_FAILED',
      faceQuality: neutralAnalysis?.quality || null,
      faceCount:   neutralAnalysis?.faceCount ?? 0,
    };
  }

  const storedRaws = faceRows.recordset.map((r) => r.faceEmbedding);
  const faceMatch  = verifyBestEmbedding(
    storedRaws,
    neutralAnalysis.embedding,
    neutralAnalysis.model,
    { faceConfidence: neutralAnalysis.faceConfidence ?? 1.0, userId },
  );
  if (!faceMatch.ok) {
    writeAttendanceVerificationLog({ userId, checkType: normalizedType, targetId: targetInfo.id, gpsDistance, neutralAnalysis, faceMatch, accepted: false, failure: faceMatch.reason });
    if (faceMatch.retake) {
      return {
        ok: false,
        status: 422,
        error: 'Khuôn mặt chưa đủ rõ nét. Vui lòng chụp lại ở nơi đủ sáng, nhìn thẳng vào camera.',
        code: 'LOW_CONFIDENCE_MATCH',
        retake: true,
        faceDistance: faceMatch.distance,
        faceZone:     faceMatch.zone,
      };
    }
    return {
      ok: false,
      status: 403,
      error: faceMatch.reason === 'legacy_embedding_requires_enrollment'
        ? 'Dữ liệu khuôn mặt cũ không còn đạt chuẩn. Vui lòng đăng ký lại khuôn mặt.'
        : 'Khuôn mặt không khớp với nhân viên.',
      code:           faceMatch.reason,
      faceDistance:   faceMatch.distance,
      faceSimilarity: faceMatch.similarity,
    };
  }

  const geminiResult  = await geminiPromise;
  const verification  = buildVerificationResult({
    gpsVerified:           true,
    neutralAnalysis,
    storedEmbeddings:      storedRaws,
    precomputedFaceMatch:  faceMatch,
    geminiResult,
  });

  writeAttendanceVerificationLog({
    userId,
    checkType: normalizedType,
    targetId:          targetInfo.id,
    gpsDistance,
    neutralAnalysis,
    faceMatch:         verification.faceMatch,
    geminiResult,
    verificationScore: verification.verificationScore,
    accepted:          verification.ok,
    failure:           verification.failures[0],
  });

  if (!verification.ok) {
    return {
      ok: false,
      status: 403,
      error: 'Xác thực không đạt. Vui lòng chụp lại bằng khuôn mặt thật, nhìn thẳng vào camera.',
      code: verification.failures[0],
      verification: {
        faceDistance:      verification.faceMatch.distance,
        faceSimilarity:    verification.faceMatch.similarity,
        geminiResult,
        verificationScore: verification.verificationScore,
      },
    };
  }

  return {
    ok: true,
    targetInfo,
    checkType: normalizedType,
    latitude,
    longitude,
    gpsDistance,
    verification,
  };
}

// ── Watermark + CheckIn record ────────────────────────────────────────────────

async function createCheckInWatermarkRecord({
  pool: poolRef,
  userId,
  targetId,
  shiftId,
  checkType,
  checkTime,
  lat,
  lng,
  distanceMeters,
  originalPhotoUri,
  faceVerified,
  isInside,
  isOfflineSync,
  targetName,
  faceDistance,
  faceSimilarity,
  geminiResult,
  livenessResult,
  verificationScore,
}) {
  // SERIALIZABLE tx: re-check for duplicate just before INSERT to close the race window
  // between verifyAttendancePayload and here (face verification takes several seconds)
  const tx = new sql.Transaction(poolRef);
  await tx.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
  let checkInId;
  try {
    const recheck = await tx.request()
      .input('userId',    sql.Int,      userId)
      .input('checkType', sql.NVarChar, checkType)
      .query(`SELECT TOP 1 id FROM CheckIns
              WHERE userId = @userId AND isDeleted = 0
                AND checkType = @checkType
                AND CAST(checkTime AS DATE) = CAST(SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00') AS DATE)`);
    if (recheck.recordset[0]) {
      await tx.rollback();
      return { checkInId: null, displayPhotoUri: null, watermarkCreated: 0, conflict: true };
    }

    const insertResult = await tx.request()
      .input('userId',           sql.Int,                  userId)
      .input('targetId',         sql.Int,                  targetId)
      .input('shiftId',          sql.Int,                  shiftId || null)
      .input('checkType',        sql.NVarChar,             checkType)
      .input('checkTime',        sql.DateTime2,            checkTime)
      .input('lat',              sql.Decimal(10, 7),       lat)
      .input('lng',              sql.Decimal(10, 7),       lng)
      .input('distance',         sql.Int,                  Math.round(distanceMeters || 0))
      .input('photo',            sql.NVarChar,             originalPhotoUri)
      .input('originalPhotoUri', sql.NVarChar,             originalPhotoUri)
      .input('faceVerified',     sql.Bit,                  faceVerified ? 1 : 0)
      .input('isInside',         sql.Bit,                  isInside ? 1 : 0)
      .input('isOfflineSync',    sql.Bit,                  isOfflineSync ? 1 : 0)
      .input('faceDistance',     sql.Decimal(10, 6),       faceDistance)
      .input('faceSimilarity',   sql.Decimal(10, 6),       faceSimilarity)
      .input('geminiResult',     sql.NVarChar(sql.MAX),    JSON.stringify(geminiResult))
      .input('livenessResult',   sql.NVarChar(sql.MAX),    JSON.stringify(livenessResult))
      .input('verificationScore', sql.Decimal(5, 2),       verificationScore)
      .query(`
        INSERT INTO CheckIns (
          userId, targetId, shiftId, checkType, checkTime,
          latitude, longitude, distanceMeters,
          photoUri, originalPhotoUri, displayPhotoUri, watermarkCreated,
          faceVerified, faceDistance, faceSimilarity,
          geminiResult, livenessResult, verificationScore,
          isInsideGeofence, isOfflineSync, syncedAt
        )
        VALUES (
          @userId, @targetId, @shiftId, @checkType, @checkTime,
          @lat, @lng, @distance,
          @photo, @originalPhotoUri, NULL, 0,
          @faceVerified, @faceDistance, @faceSimilarity,
          @geminiResult, @livenessResult, @verificationScore,
          @isInside, @isOfflineSync, SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00')
        );
        SELECT CAST(SCOPE_IDENTITY() AS INT) AS id;
      `);
    checkInId = insertResult.recordset[0]?.id;
    await tx.commit();
  } catch (txErr) {
    await tx.rollback();
    throw txErr;
  }

  if (!checkInId || !originalPhotoUri) {
    return { checkInId, displayPhotoUri: null, watermarkCreated: 0 };
  }

  const originalAbsolutePath = resolveUploadAbsolutePath(originalPhotoUri);
  if (!originalAbsolutePath) {
    return { checkInId, displayPhotoUri: null, watermarkCreated: 0 };
  }

  const watermarkedPath = await addWatermark(originalAbsolutePath, {
    checkInId,
    timestamp:   checkTime,
    gps:         { lat, lng },
    targetName,
    faceVerified,
    gpsVerified: isInside,
  });

  if (!watermarkedPath) {
    return { checkInId, displayPhotoUri: null, watermarkCreated: 0 };
  }

  const displayPhotoUri = toUploadRelativePath(watermarkedPath);
  await poolRef.request()
    .input('id',             sql.Int,      checkInId)
    .input('displayPhotoUri', sql.NVarChar, displayPhotoUri)
    .query(`UPDATE CheckIns SET displayPhotoUri = @displayPhotoUri, watermarkCreated = 1 WHERE id = @id`);

  return { checkInId, displayPhotoUri, watermarkCreated: 1 };
}

module.exports = {
  calculateDistance,
  resolveTargetInfo,
  getFaceQualityMessage,
  writeAttendanceVerificationLog,
  verifyAttendancePayload,
  createCheckInWatermarkRecord,
};
