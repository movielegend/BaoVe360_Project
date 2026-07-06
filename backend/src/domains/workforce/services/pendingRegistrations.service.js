'use strict';
const { uploadDir }                  = require('../../../middleware/upload');
const { computeEmbeddingFromPhoto }  = require('../../../../utils/faceRecognition');
const { serializeEmbedding }         = require('../../../../utils/faceEmbedding');
const { normalizeEmail }             = require('../../../../utils/email');
const logger                         = require('../../../../utils/logger');

// Số embedding khuôn mặt tối thiểu tính được thì mới cho duyệt. Đặt = 3 để bắt buộc
// cả 3 ảnh (chính diện/trái/phải) đều dùng được — tránh tạo tài khoản không chấm công được (BUG-04).
const MIN_FACE_EMBEDDINGS = 3;

module.exports = function createPendingRegistrationsService({ getPool, sql }) {
  function parseDepartmentId(value) {
    const parsed = parseInt(value, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }

  async function _departmentExists(pool, departmentId) {
    if (!departmentId) return false;
    const r = await pool.request().input('departmentId', sql.Int, departmentId)
      .query('SELECT id FROM Departments WHERE id = @departmentId AND isActive = 1');
    return !!r.recordset[0];
  }

  async function listPending() {
    const pool   = await getPool();
    const result = await pool.request()
      .query(`SELECT id, fullName, phone, email, idCard,
        idCardFrontImage, idCardBackImage, facePhoto,
        facePhotoFront, facePhotoLeft, facePhotoRight,
        status, createdAt
        FROM PendingRegistrations WHERE status = 'pending' ORDER BY createdAt DESC`);
    return (result.recordset || []).map((row) => ({
      id:               row.id,
      fullName:         row.fullName,
      phone:            row.phone,
      email:            row.email,
      idCard:           row.idCard,
      idCardFrontImage: row.idCardFrontImage || null,
      idCardBackImage:  row.idCardBackImage  || null,
      facePhoto:        row.facePhoto        || null,
      facePhotoFront:   row.facePhotoFront   || null,
      facePhotoLeft:    row.facePhotoLeft    || null,
      facePhotoRight:   row.facePhotoRight   || null,
      status:           row.status,
      createdAt:        row.createdAt,
    }));
  }

  // Tính 3 embedding từ ảnh đăng ký — KHÔNG ghi DB. Dùng để kiểm tra trước khi tạo user.
  async function _computeFaceEmbeddings(reg) {
    const faceEntries = [
      { photoUri: reg.facePhotoFront, label: 'front', allowTurnedFace: false },
      { photoUri: reg.facePhotoLeft,  label: 'left',  allowTurnedFace: true  },
      { photoUri: reg.facePhotoRight, label: 'right', allowTurnedFace: true  },
    ];
    const entries = [];
    let usableCount = 0;
    for (const { photoUri, label, allowTurnedFace } of faceEntries) {
      const computed = await computeEmbeddingFromPhoto(photoUri, uploadDir, { allowTurnedFace });
      if (computed?.embedding?.length) {
        entries.push({ photoUri, label, embedding: computed.embedding, model: computed.model });
        usableCount++;
      } else {
        entries.push({ photoUri, label, embedding: null, model: null });
        logger.warn({ tag: '[APPROVE]', msg: 'embedding failed', label });
      }
    }
    return { entries, usableCount };
  }

  // Ghi FaceData từ các embedding ĐÃ tính sẵn (không tính lại).
  async function _persistFaceData(pool, targetUserId, entries) {
    let stored = 0;
    for (const { photoUri, label, embedding, model } of entries) {
      if (embedding?.length) {
        const embeddingBuf = serializeEmbedding(embedding, model);
        await pool.request()
          .input('userId',         sql.Int,               targetUserId)
          .input('photoUri',       sql.NVarChar(500),     photoUri)
          .input('faceEmbedding',  sql.VarBinary(sql.MAX), embeddingBuf)
          .input('embeddingLabel', sql.NVarChar(20),      label)
          .query(`INSERT INTO FaceData (userId, photoUri, faceEmbedding, embeddingLabel) VALUES (@userId, @photoUri, @faceEmbedding, @embeddingLabel)`);
        stored++;
      } else {
        await pool.request()
          .input('userId',         sql.Int,           targetUserId)
          .input('photoUri',       sql.NVarChar(500), photoUri)
          .input('embeddingLabel', sql.NVarChar(20),  label)
          .query(`INSERT INTO FaceData (userId, photoUri, embeddingLabel) VALUES (@userId, @photoUri, @embeddingLabel)`);
        logger.warn({ tag: '[APPROVE]', msg: 'stored empty face row', userId: targetUserId, label });
      }
    }
    return stored;
  }

  async function _markApproved(pool, id, adminId) {
    await pool.request()
      .input('id',      sql.Int, id)
      .input('adminId', sql.Int, adminId)
      .query(`UPDATE PendingRegistrations SET status = 'approved', reviewedBy = @adminId, reviewedAt = SWITCHOFFSET(SYSDATETIMEOFFSET(), '+07:00') WHERE id = @id`);
  }

  async function _insertUserNotif(pool, uid, msg) {
    const notifRes = await pool.request()
      .input('uid', sql.Int,      uid)
      .input('msg', sql.NVarChar, msg)
      .query(`INSERT INTO Notifications (userId, title, message, type, isRead, createdAt)
              OUTPUT INSERTED.*
              VALUES (@uid, N'Thông báo tài khoản', @msg, 'registration', 0, SYSDATETIME())`);
    return notifRes.recordset[0] || null;
  }

  async function _reactivate(pool, targetUserId, reg, id, adminId, faceEntries, departmentId) {
    await pool.request().input('uid', sql.Int, targetUserId)
      .query('DELETE FROM FaceData WHERE userId = @uid');
    await pool.request()
      .input('uid',    sql.Int,           targetUserId)
      .input('name',   sql.NVarChar(200), reg.fullName)
      .input('email',  sql.NVarChar(200), reg.email ? normalizeEmail(reg.email) : null)
      .input('phone',  sql.NVarChar(20),  reg.phone)
      .input('idCard', sql.NVarChar(20),  reg.idCard)
      .input('hash',   sql.NVarChar(500), reg.passwordHash)
      .input('front',  sql.NVarChar(500), reg.idCardFrontImage)
      .input('back',   sql.NVarChar(500), reg.idCardBackImage)
      .input('avatar', sql.NVarChar(500), reg.facePhoto || null)
      .input('deptId', sql.Int,           departmentId)
      .query(`UPDATE Users SET fullName=@name, email=@email, phone=@phone, idCard=@idCard, passwordHash=@hash,
              idCardFrontImage=@front, idCardBackImage=@back, avatar=@avatar,
              role='employee', title=N'Nhân viên bảo vệ', departmentId=@deptId,
              originalPhone=NULL, originalIdCard=NULL,
              isDeleted=0, deletedAt=NULL, isActive=1, status='approved', updatedAt=SYSDATETIME()
              WHERE id=@uid AND isDeleted=1`);
    const stored = await _persistFaceData(pool, targetUserId, faceEntries);
    logger.info({ tag: '[REACTIVATE]', msg: 'stored embeddings', userId: targetUserId, storedCount: stored, failedCount: 3 - stored });
    await _markApproved(pool, id, adminId);
    const notif = await _insertUserNotif(pool, targetUserId, 'Tài khoản của bạn đã được khôi phục thành công. Chào mừng trở lại!');
    logger.info({ tag: '[APPROVE]', msg: 'reactivate DONE', regId: id, targetUserId });
    return {
      ok: true, message: 'Khôi phục tài khoản thành công', notif,
      faceWarning: stored < 3 ? `Chỉ tính được ${stored}/3 embedding khuôn mặt — nhân viên có thể cần đăng ký lại khuôn mặt.` : null,
    };
  }

  async function approvePending(id, adminId, options = {}) {
    const resolution = options?.resolution;
    const departmentId = parseDepartmentId(options?.departmentId);
    const pool      = await getPool();
    const regResult = await pool.request().input('id', sql.Int, id)
      .query("SELECT * FROM PendingRegistrations WHERE id = @id AND status = 'pending'");
    const reg = regResult.recordset[0];
    if (!reg) return { notFound: true };

    if (!departmentId) {
      return { error: 'Vui lòng chọn phòng ban trước khi duyệt tài khoản.', status: 400 };
    }
    if (!(await _departmentExists(pool, departmentId))) {
      return { error: 'Phòng ban không hợp lệ hoặc chưa active.', status: 400 };
    }

    if (!reg.facePhotoFront || !reg.facePhotoLeft || !reg.facePhotoRight) {
      return { error: 'Không thể duyệt: tài khoản chưa có đủ 3 ảnh khuôn mặt đăng ký.', status: 400 };
    }
    if (!reg.facePhoto) {
      return { error: 'Không thể duyệt: tài khoản chưa có ảnh cá nhân (đại diện).', status: 400 };
    }

    // ── HARD BLOCK (BUG-04): tính embedding TRƯỚC khi tạo/khôi phục user. Nếu không đủ
    // MIN_FACE_EMBEDDINGS embedding dùng được → chặn duyệt, KHÔNG tạo/đổi user, đơn giữ 'pending'. ──
    const { entries: faceEntries, usableCount } = await _computeFaceEmbeddings(reg);
    if (usableCount < MIN_FACE_EMBEDDINGS) {
      logger.warn({ tag: '[APPROVE]', msg: 'blocked_insufficient_embeddings', regId: id, usableCount });
      return {
        error: `Không thể duyệt: chỉ nhận diện được ${usableCount}/3 khuôn mặt từ ảnh đăng ký. Yêu cầu nhân viên chụp lại đủ 3 ảnh khuôn mặt rõ nét (chính diện, nghiêng trái, nghiêng phải) rồi duyệt lại.`,
        status: 400,
      };
    }

    // ── REACTIVATION: explicit "khôi phục tài khoản" flow (user chose recovery, not a fresh signup) ──
    if (reg.reactivateUserId) {
      logger.info({ tag: '[APPROVE]', msg: 'reactivate path', regId: id, reactivateUserId: reg.reactivateUserId });
      const targetUser = await pool.request().input('uid', sql.Int, reg.reactivateUserId)
        .query('SELECT id FROM Users WHERE id = @uid AND isDeleted = 1');
      if (targetUser.recordset.length > 0) {
        return _reactivate(pool, reg.reactivateUserId, reg, id, adminId, faceEntries, departmentId);
      }
    }

    // Detect (but do NOT auto-act on) an ordinary registration that happens to reuse the
    // phone/idCard of a previously deleted account. Admin must explicitly pick restore-or-new.
    const conflictRes = await pool.request()
      .input('phone',  sql.NVarChar, reg.phone)
      .input('idCard', sql.NVarChar, reg.idCard)
      .query(`SELECT TOP 1 id, fullName, userCode, deletedAt FROM Users
              WHERE (originalPhone = @phone OR originalIdCard = @idCard) AND isDeleted = 1
              ORDER BY deletedAt DESC`);
    const conflict = conflictRes.recordset[0] || null;

    if (conflict && !resolution) {
      return {
        conflict: true,
        deletedUser: { id: conflict.id, fullName: conflict.fullName, userCode: conflict.userCode, deletedAt: conflict.deletedAt },
      };
    }
    if (conflict && resolution === 'restore') {
      return _reactivate(pool, conflict.id, reg, id, adminId, faceEntries, departmentId);
    }
    // resolution === 'new', or no conflict at all → fall through to a genuinely fresh account.
    // Safe now: deleteUser() tombstones the old row's live phone/idCard, so they no longer collide.

    // ── NEW USER: Standard duplicate checks ───────────────────────────────────
    logger.info({ tag: '[APPROVE]', msg: 'new user checks', regId: id });
    const checkIdCard = await pool.request().input('idCard', sql.NVarChar, reg.idCard)
      .query('SELECT id FROM Users WHERE idCard=@idCard AND isDeleted=0');
    if (checkIdCard.recordset.length > 0) {
      await pool.request().input('id', sql.Int, id).input('adminId', sql.Int, adminId)
        .query(`UPDATE PendingRegistrations SET status='rejected', rejectionReason=N'CCCD đã được đăng ký', reviewedBy=@adminId, reviewedAt=SWITCHOFFSET(SYSDATETIMEOFFSET(),'+07:00') WHERE id=@id`);
      return { error: 'Số CCCD đã được đăng ký trước đó', status: 400 };
    }
    const checkPhone = await pool.request().input('phone', sql.NVarChar, reg.phone)
      .query('SELECT id FROM Users WHERE phone=@phone AND isDeleted=0');
    if (checkPhone.recordset.length > 0) {
      await pool.request().input('id', sql.Int, id).input('adminId', sql.Int, adminId)
        .query(`UPDATE PendingRegistrations SET status='rejected', rejectionReason=N'Số điện thoại đã được đăng ký', reviewedBy=@adminId, reviewedAt=SWITCHOFFSET(SYSDATETIMEOFFSET(),'+07:00') WHERE id=@id`);
      return { error: 'Số điện thoại đã được đăng ký trước đó', status: 400 };
    }

    const codeResult = await pool.request().query(`
      SELECT ISNULL(MAX(TRY_CAST(SUBSTRING(userCode,3,LEN(userCode)) AS INT)),0)+1 AS nextNum
      FROM Users WHERE userCode LIKE 'NV[0-9]%'
    `);
    const nextNum  = codeResult.recordset[0].nextNum;
    const userCode = `NV${String(nextNum).padStart(3, '0')}`;
    logger.info({ tag: '[APPROVE]', msg: 'inserting new user', userCode, regId: id });

    const userResult = await pool.request()
      .input('code',   sql.NVarChar, userCode)
      .input('name',   sql.NVarChar, reg.fullName)
      .input('phone',  sql.NVarChar, reg.phone)
      .input('email',  sql.NVarChar, reg.email ? normalizeEmail(reg.email) : null)
      .input('hash',   sql.NVarChar, reg.passwordHash)
      .input('idCard', sql.NVarChar, reg.idCard)
      .input('front',  sql.NVarChar, reg.idCardFrontImage)
      .input('back',   sql.NVarChar, reg.idCardBackImage)
      .input('avatar', sql.NVarChar, reg.facePhoto || null)
      .input('deptId', sql.Int,      departmentId)
      .query(`INSERT INTO Users (userCode,fullName,phone,email,passwordHash,idCard,idCardFrontImage,idCardBackImage,avatar,role,title,departmentId,status,isActive)
              OUTPUT INSERTED.id
              VALUES (@code,@name,@phone,@email,@hash,@idCard,@front,@back,@avatar,'employee',N'Nhân viên bảo vệ',@deptId,'approved',1)`);

    const newUserId = userResult.recordset[0].id;
    const stored    = await _persistFaceData(pool, newUserId, faceEntries);
    logger.info({ tag: '[APPROVE]', msg: 'stored embeddings', newUserId, storedCount: stored, failedCount: 3 - stored });
    await _markApproved(pool, id, adminId);
    const notif = await _insertUserNotif(pool, newUserId, 'Tài khoản của bạn đã được phê duyệt. Chào mừng bạn đến với BaoVe360!');
    logger.info({ tag: '[APPROVE]', msg: 'DONE', newUserId, regId: id });
    return {
      ok: true, message: 'Duyệt tài khoản thành công', notif,
      faceWarning: stored < 3 ? `Chỉ tính được ${stored}/3 embedding khuôn mặt — nhân viên có thể cần đăng ký lại khuôn mặt.` : null,
    };
  }

  async function rejectPending(id, adminId, reason) {
    const pool   = await getPool();
    const regRes = await pool.request().input('id', sql.Int, id)
      .query('SELECT reactivateUserId, status FROM PendingRegistrations WHERE id = @id');
    if (!regRes.recordset[0])                     return { notFound: true };
    if (regRes.recordset[0].status !== 'pending') return { alreadyProcessed: true };
    const reactivateUserId = regRes.recordset[0]?.reactivateUserId ?? null;

    await pool.request()
      .input('id',      sql.Int,      id)
      .input('adminId', sql.Int,      adminId)
      .input('reason',  sql.NVarChar, reason)
      .query(`UPDATE PendingRegistrations SET status='rejected', reviewedBy=@adminId,
              reviewedAt=SWITCHOFFSET(SYSDATETIMEOFFSET(),'+07:00'), rejectionReason=@reason WHERE id=@id`);

    if (reactivateUserId) {
      try {
        const reasonText = reason ? `: ${reason}` : '';
        const notifRes   = await pool.request()
          .input('uid', sql.Int,      reactivateUserId)
          .input('msg', sql.NVarChar, `Yêu cầu khôi phục tài khoản của bạn đã bị từ chối${reasonText}`)
          .query(`INSERT INTO Notifications (userId, title, message, type, isRead, createdAt)
                  OUTPUT INSERTED.*
                  VALUES (@uid, N'Yêu cầu bị từ chối', @msg, 'registration', 0, SYSDATETIME())`);
        return { ok: true, notif: notifRes.recordset[0] || null };
      } catch (ne) {
        logger.warn({ tag: '[REJECT]', msg: 'user notification failed', err: ne });
      }
    }
    return { ok: true, notif: null };
  }

  return { listPending, approvePending, rejectPending };
};
