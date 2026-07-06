'use strict';
const { saveBase64UploadPhoto, resolveUploadAbsolutePath, safeDeleteUploadFile } = require('../../../middleware/upload');
const { verifyAttendancePayload, createCheckInWatermarkRecord }                   = require('../utils/checkin.utils');

module.exports = function createCheckinService({ getPool, sql }) {
  async function submitCheckin({ userId, body }) {
    const pool           = await getPool();
    const finalCheckTime = new Date();
    const verified       = await verifyAttendancePayload({ pool, userId, body });
    if (!verified.ok) {
      return {
        verifyFailed: true,
        status:          verified.status,
        error:           verified.error,
        code:            verified.code,
        gpsDistance:     verified.gpsDistance,
        faceCount:       verified.faceCount,
        faceQuality:     verified.faceQuality,
        faceDistance:    verified.faceDistance,
        faceSimilarity:  verified.faceSimilarity,
        verification:    verified.verification,
      };
    }

    const savedPhotoPath = saveBase64UploadPhoto(body.photoUri, userId, 'checkin').relativePath;
    if (!resolveUploadAbsolutePath(savedPhotoPath)) {
      return { photoSaveFailed: true };
    }

    const { checkInId, conflict } = await createCheckInWatermarkRecord({
      pool,
      userId,
      targetId:         verified.targetInfo.id,
      shiftId:          body.shiftId,
      checkType:        verified.checkType,
      checkTime:        finalCheckTime,
      lat:              verified.latitude,
      lng:              verified.longitude,
      distanceMeters:   verified.gpsDistance,
      originalPhotoUri: savedPhotoPath,
      faceVerified:     true,
      isInside:         true,
      isOfflineSync:    false,
      targetName:       verified.targetInfo.name || 'Chua xac dinh',
      faceDistance:     verified.verification.faceMatch.distance,
      faceSimilarity:   verified.verification.faceMatch.similarity,
      geminiResult:     verified.verification.geminiResult,
      livenessResult:   verified.verification.liveness ?? null,
      verificationScore: verified.verification.verificationScore,
    });
    if (conflict) {
      safeDeleteUploadFile(savedPhotoPath);
      return { conflict: true };
    }

    const checkInResult = await pool.request().input('id', sql.Int, checkInId)
      .query(`SELECT TOP 1 c.*, t.name as targetName, u.fullName, u.userCode
              FROM CheckIns c JOIN Targets t ON c.targetId = t.id JOIN Users u ON c.userId = u.id
              WHERE c.id = @id`);
    const newCheckIn = checkInResult.recordset[0] || null;

    const checkType = verified.checkType;
    if (checkType === 'checkout') {
      await pool.request().input('userId', sql.Int, userId)
        .query(`
          ;WITH latest AS (
            SELECT TOP 1 id FROM LocationTracking WHERE userId = @userId ORDER BY recordedAt DESC, id DESC
          )
          UPDATE LocationTracking SET isOnline = 0, recordedAt = SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00') WHERE id IN (SELECT id FROM latest)
        `);
    } else if (checkType === 'checkin') {
      await pool.request()
        .input('userId',   sql.Int,          userId)
        .input('lat',      sql.Decimal(10,7), verified.latitude)
        .input('lng',      sql.Decimal(10,7), verified.longitude)
        .input('accuracy', sql.Decimal(8,2),  null)
        .query(`INSERT INTO LocationTracking (userId, latitude, longitude, accuracy, isOnline, recordedAt)
                VALUES (@userId, @lat, @lng, @accuracy, 1, SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00'))`);
    }

    return {
      ok: true,
      checkInId,
      newCheckIn,
      checkType,
      lat: verified.latitude,
      lng: verified.longitude,
      verificationScore: verified.verification.verificationScore,
    };
  }

  async function getTodayStatus(userId) {
    const pool   = await getPool();
    const result = await pool.request().input('userId', sql.Int, userId)
      .query(`
        SELECT TOP 1 checkType, checkTime
        FROM CheckIns
        WHERE userId = @userId AND isDeleted = 0 AND CAST(checkTime AS DATE) = CAST(SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00') AS DATE)
        ORDER BY checkTime DESC, id DESC
      `);
    const row = result.recordset[0];
    if (!row) return { status: 'none', lastCheckType: null, lastCheckTime: null };
    const t      = String(row.checkType || '').toLowerCase();
    const status = t === 'checkin' ? 'checkedin' : t === 'checkout' ? 'checkedout' : 'none';
    return { status, lastCheckType: row.checkType, lastCheckTime: row.checkTime };
  }

  async function getMyHistory(userId, monthYear) {
    const pool     = await getPool();
    const reqCheck = pool.request().input('userId', sql.Int, userId);
    let checkQuery = `SELECT c.*, t.name as targetName FROM CheckIns c LEFT JOIN Targets t ON c.targetId = t.id WHERE c.userId = @userId AND c.isDeleted = 0`;
    if (monthYear) {
      const parts = (monthYear + '').split('/');
      const m     = parseInt(parts[0], 10);
      const y     = parseInt(parts[1], 10);
      if (m && y) { checkQuery += ` AND MONTH(c.checkTime) = @m AND YEAR(c.checkTime) = @y`; reqCheck.input('m', sql.Int, m).input('y', sql.Int, y); }
    }
    checkQuery += ` ORDER BY c.checkTime DESC`;
    const r = await reqCheck.query(checkQuery);
    return r.recordset;
  }

  async function getUserHistory({ userId, targetUserId, monthYear, role }) {
    const pool     = await getPool();
    const reqCheck = pool.request().input('userId', sql.Int, targetUserId);
    const reqLeave = pool.request().input('userId', sql.Int, targetUserId);

    let checkQuery = `SELECT c.*, t.name as targetName FROM CheckIns c LEFT JOIN Targets t ON c.targetId = t.id WHERE c.userId = @userId AND c.isDeleted = 0`;
    let leaveQuery = `SELECT requestDate FROM Requests WHERE userId = @userId AND requestType = 'leave' AND status = 'approved' AND requestDate IS NOT NULL`;

    if (monthYear) {
      const parts = (monthYear + '').split('/');
      const m     = parseInt(parts[0], 10);
      const y     = parseInt(parts[1], 10);
      if (m && y) {
        checkQuery += ` AND MONTH(c.checkTime) = @m AND YEAR(c.checkTime) = @y`;
        leaveQuery += ` AND MONTH(requestDate) = @m AND YEAR(requestDate) = @y`;
        reqCheck.input('m', sql.Int, m).input('y', sql.Int, y);
        reqLeave.input('m', sql.Int, m).input('y', sql.Int, y);
      }
    }
    checkQuery += ` ORDER BY c.checkTime DESC`;
    const checkResult = await reqCheck.query(checkQuery);
    const leaveResult = await reqLeave.query(leaveQuery);

    const approvedLeaveDates = [...new Set(leaveResult.recordset.map((r) => {
      const d = r.requestDate;
      if (!d) return null;
      if (d instanceof Date) {
        const yr = d.getUTCFullYear();
        const mo = String(d.getUTCMonth() + 1).padStart(2, '0');
        const da = String(d.getUTCDate()).padStart(2, '0');
        return `${yr}-${mo}-${da}`;
      }
      return String(d).slice(0, 10);
    }).filter(Boolean))];

    return { checkIns: checkResult.recordset, approvedLeaveDates };
  }

  async function getAdminHistory(monthYear) {
    const pool  = await getPool();
    const req_  = pool.request();
    let where   = 'WHERE c.isDeleted = 0';
    if (monthYear && typeof monthYear === 'string' && /^\d{2}\/\d{4}$/.test(monthYear)) {
      req_.input('monthYear', sql.NVarChar, monthYear);
      where += ` AND FORMAT(c.checkTime, 'MM/yyyy') = @monthYear`;
    }
    const result = await req_.query(`
      SELECT TOP 500 c.*, t.name as targetName, u.fullName, u.userCode
      FROM CheckIns c JOIN Targets t ON c.targetId = t.id JOIN Users u ON c.userId = u.id
      ${where}
      ORDER BY c.checkTime DESC
    `);
    return result.recordset;
  }

  async function deleteCheckin(id, deletedBy) {
    const pool     = await getPool();
    const existing = await pool.request().input('id', sql.Int, id)
      .query('SELECT TOP 1 userId, checkType, checkTime FROM CheckIns WHERE id = @id AND isDeleted = 0');
    const row = existing.recordset[0];
    if (!row) return { notFound: true };
    // M-03: soft-delete — giữ hàng + ảnh để đối soát tranh chấp / khôi phục; KHÔNG xóa cứng.
    await pool.request().input('id', sql.Int, id).input('by', sql.Int, deletedBy ?? null)
      .query('UPDATE CheckIns SET isDeleted = 1, deletedAt = SYSDATETIME(), deletedBy = @by WHERE id = @id AND isDeleted = 0');
    // Trả thông tin bản ghi đã xóa để ghi Audit Log (H-01).
    return { ok: true, deleted: { userId: row.userId, checkType: row.checkType, checkTime: row.checkTime } };
  }

  return { submitCheckin, getTodayStatus, getMyHistory, getUserHistory, getAdminHistory, deleteCheckin };
};
