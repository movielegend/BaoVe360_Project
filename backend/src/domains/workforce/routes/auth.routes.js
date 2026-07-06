'use strict';
const { upload, uploadMemory }    = require('../../../middleware/upload');
const { validate }                = require('../../../validation/middleware');
const { authLimiter, registerImageLimiter } = require('../../../middleware/rateLimiter');
const {
  loginSchema,
  registerSchema,
  registerWithImagesSchema,
  forgotPasswordSchema,
  changePasswordSchema,
} = require('../../../validation/auth.schema');
const createAuthController = require('../controllers/auth.controller');

module.exports = function registerAuthRoutes(app, deps) {
  const { authMiddleware } = deps;
  const ctrl = createAuthController(deps);

  app.post('/api/auth/login',
    authLimiter,
    validate({ body: loginSchema }),
    ctrl.login);

  app.post('/api/auth/register',
    authLimiter,
    validate({ body: registerSchema }),
    ctrl.register);

  app.post('/api/auth/register-with-images',
    registerImageLimiter,
    upload.fields([
      { name: 'idCardFront' },
      { name: 'idCardBack' },
      { name: 'facePhoto' },
      { name: 'photo_front' },
      { name: 'photo_left' },
      { name: 'photo_right' },
    ]),
    validate({ body: registerWithImagesSchema }),
    ctrl.registerWithImages);

  app.post('/api/auth/validate-face-quality',
    uploadMemory.single('photo'),
    ctrl.validateFaceQuality);

  app.post('/api/auth/forgot-password',
    authLimiter,
    validate({ body: forgotPasswordSchema }),
    ctrl.forgotPassword);

  app.post('/api/auth/change-password',
    authMiddleware,
    validate({ body: changePasswordSchema }),
    ctrl.changePassword);

  app.get('/api/auth/profile',
    authMiddleware,
    ctrl.profile);
};
