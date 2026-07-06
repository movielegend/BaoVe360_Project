'use strict';

const { z } = require('zod');

// Body for routes that accept a single photoUri (base64 or path)
const photoUriBody = z.object({
  photoUri: z.string().min(1, 'Thiếu ảnh khuôn mặt'),
});

// Body for /validate-photo — photoUri required, angle optional
const validatePhotoBody = z.object({
  photoUri: z.string().min(1, 'Thiếu ảnh'),
  angle:    z.enum(['front', 'left', 'right']).optional(),
});

module.exports = { photoUriBody, validatePhotoBody };
