'use strict';

const { z } = require('zod');

const loginSchema = z.object({
  phone:    z.string().trim().min(1, 'Số điện thoại không được để trống'),
  password: z.string().min(1, 'Mật khẩu không được để trống'),
});

const registerSchema = z.object({
  fullName: z.string().trim().min(1, 'Họ tên không được để trống'),
  phone:    z.string().trim().regex(/^[0-9]{10}$/, 'Số điện thoại phải có 10 số'),
  password: z.string().min(6, 'Mật khẩu tối thiểu 6 ký tự'),
  idCard:   z.string().trim().regex(/^[0-9]{12}$/, 'Số CCCD phải có 12 số'),
});

// register-with-images is multipart — validate non-file fields
const registerWithImagesSchema = z.object({
  fullName: z.string().trim().min(1, 'Họ tên không được để trống'),
  phone:    z.string().trim().regex(/^[0-9]{10}$/, 'Số điện thoại phải có 10 số'),
  password: z.string().min(1, 'Mật khẩu không được để trống'),
  idCard:   z.string().trim().regex(/^[0-9]{12}$/, 'Số CCCD phải có 12 số'),
  email:    z.string().trim().optional().nullable(),
});

const forgotPasswordSchema = z.object({
  phone:       z.string().trim().regex(/^[0-9]{10}$/, 'Số điện thoại phải có 10 số'),
  idCard:      z.string().trim().regex(/^[0-9]{12}$/, 'Số CCCD phải có 12 số'),
  newPassword: z.string().min(6, 'Mật khẩu mới tối thiểu 6 ký tự'),
});

const changePasswordSchema = z.object({
  oldPassword: z.string().min(1, 'Mật khẩu cũ không được để trống'),
  newPassword: z.string().min(6, 'Mật khẩu mới tối thiểu 6 ký tự'),
});

module.exports = {
  loginSchema,
  registerSchema,
  registerWithImagesSchema,
  forgotPasswordSchema,
  changePasswordSchema,
};
