'use strict';
const { getPool, sql }       = require('../../../database/connection');
const createFaceDataService  = require('../services/faceData.service');

const svc = createFaceDataService({ getPool, sql });

async function getMyFaceData(req, res) {
  try {
    const data = await svc.getMyFaceData(req.user.id);
    res.json({ success: true, data });
  } catch (err) {
    req.log.error({ tag: '[FACE_GET]', err });
    res.status(500).json({ success: false, message: 'Lỗi máy chủ' });
  }
}

async function computeEmbedding(req, res) {
  try {
    const { photoUri } = req.body;
    if (!photoUri) return res.status(400).json({ success: false, message: 'Thiếu photoUri' });
    const result = await svc.computeEmbedding(photoUri);
    if (result.failed) return res.status(400).json({ success: false, message: 'Không phát hiện được khuôn mặt' });
    res.json({ success: true, embedding: result.embedding, model: result.model });
  } catch (err) {
    req.log.error({ tag: '[FACE_COMPUTE]', err });
    res.status(500).json({ success: false, message: 'Lỗi máy chủ' });
  }
}

async function verifyFace(req, res) {
  try {
    const { photoUri } = req.body;
    if (!photoUri) return res.status(400).json({ success: false, message: 'Thiếu photoUri' });
    const result = await svc.verifyFace(req.user.id, photoUri);
    if (result.noData)  return res.status(400).json({ success: false, message: 'Chưa đăng ký khuôn mặt' });
    if (result.noFace)  return res.status(400).json({ success: false, message: 'Không phát hiện được khuôn mặt' });
    res.json({ success: true, matched: result.ok, score: result.score, threshold: result.threshold, model: result.model, zone: result.zone });
  } catch (err) {
    req.log.error({ tag: '[FACE_VERIFY]', err });
    res.status(500).json({ success: false, message: 'Lỗi máy chủ' });
  }
}

async function registerFace(req, res) {
  try {
    const { photoUri } = req.body;
    if (!photoUri) return res.status(400).json({ success: false, message: 'Thiếu photoUri' });
    const result = await svc.registerFace(req.user.id, photoUri);
    if (result.noFace)  return res.status(400).json({ success: false, message: 'Không phát hiện được khuôn mặt' });
    if (result.invalid) return res.status(400).json({ success: false, message: 'Dữ liệu embedding không hợp lệ' });
    res.json({ success: true, message: 'Đăng ký khuôn mặt thành công' });
  } catch (err) {
    req.log.error({ tag: '[FACE_REGISTER]', err });
    res.status(500).json({ success: false, message: 'Lỗi máy chủ' });
  }
}

async function validatePhoto(req, res) {
  try {
    const { photoUri, angle } = req.body;
    if (!photoUri) return res.status(400).json({ success: false, message: 'Thiếu photoUri' });
    const result = await svc.validatePhoto(photoUri, angle || 'front');
    if (!result.ok) {
      return res.status(400).json({ success: false, reason: result.reason, faceConfidence: result.faceConfidence, quality: result.quality, message: result.error });
    }
    res.json({ success: true, faceConfidence: result.faceConfidence, quality: result.quality });
  } catch (err) {
    req.log.error({ tag: '[FACE_VALIDATE]', err });
    res.status(500).json({ success: false, message: 'Lỗi máy chủ' });
  }
}

async function registerMultiFace(req, res) {
  try {
    const result = await svc.registerMultiFace(req.user.id, req.files);
    if (result.failed) {
      return res.status(400).json({ success: false, failedAngle: result.failedAngle, reason: result.reason, message: result.error });
    }
    res.json({ success: true, message: 'Đăng ký khuôn mặt 3 góc thành công' });
  } catch (err) {
    req.log.error({ tag: '[FACE_MULTI_REG]', err });
    res.status(500).json({ success: false, message: 'Lỗi máy chủ' });
  }
}

async function addEmbedding(req, res) {
  try {
    const { photoUri } = req.body;
    if (!photoUri) return res.status(400).json({ success: false, message: 'Thiếu photoUri' });
    const result = await svc.addEmbedding(req.user.id, photoUri);
    if (result.noFace)      return res.status(400).json({ success: false, message: 'Không phát hiện được khuôn mặt' });
    if (result.invalid)     return res.status(400).json({ success: false, message: 'Dữ liệu embedding không hợp lệ' });
    if (result.limitReached) return res.status(400).json({ success: false, message: 'Đã đạt giới hạn 4 embedding. Hãy xóa bớt để thêm mới.' });
    res.json({ success: true, message: 'Đã thêm embedding khuôn mặt', totalEmbeddings: result.totalEmbeddings });
  } catch (err) {
    req.log.error({ tag: '[FACE_ADD_EMB]', err });
    res.status(500).json({ success: false, message: 'Lỗi máy chủ' });
  }
}

async function syncEmbedding(req, res) {
  try {
    const result = await svc.syncEmbedding(req.user.id);
    if (result.noData)     return res.status(400).json({ success: false, message: 'Không có dữ liệu khuôn mặt để đồng bộ' });
    if (result.syncFailed) return res.json({ success: false, syncFailed: true, message: 'Không thể tính toán lại embedding từ ảnh hiện có', failed: result.failed, total: result.total });
    res.json({ success: true, message: `Đã đồng bộ ${result.synced}/${result.total} embedding`, synced: result.synced, failed: result.failed, total: result.total });
  } catch (err) {
    req.log.error({ tag: '[FACE_SYNC]', err });
    res.status(500).json({ success: false, message: 'Lỗi máy chủ' });
  }
}

module.exports = { getMyFaceData, computeEmbedding, verifyFace, registerFace, validatePhoto, registerMultiFace, addEmbedding, syncEmbedding };
