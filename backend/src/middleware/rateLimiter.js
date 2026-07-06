'use strict';
const rateLimit = require('express-rate-limit');

// 10 req / 15 min / IP — login, register, forgot-password
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  message: { error: 'Quá nhiều yêu cầu xác thực, vui lòng thử lại sau 15 phút.' },
  standardHeaders: 'draft-7',
  legacyHeaders: false,
});

// 5 req / 15 min / IP — register-with-images (face analysis, CPU heavy)
const registerImageLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  message: { error: 'Quá nhiều yêu cầu đăng ký ảnh, vui lòng thử lại sau 15 phút.' },
  standardHeaders: 'draft-7',
  legacyHeaders: false,
});

// 20 req / 5 min / IP — checkin (anti-spam, but allow legitimate retries)
const checkinLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  limit: 20,
  message: { error: 'Quá nhiều yêu cầu chấm công, vui lòng thử lại sau ít phút.' },
  standardHeaders: 'draft-7',
  legacyHeaders: false,
});

module.exports = { authLimiter, registerImageLimiter, checkinLimiter };
