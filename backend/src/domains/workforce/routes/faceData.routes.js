'use strict';
const { uploadMemory }     = require('../../../middleware/upload');
const { validate }         = require('../../../validation/middleware');
const { photoUriBody, validatePhotoBody } = require('../../../validation/faceData.schema');
const ctrl                 = require('../controllers/faceData.controller');

module.exports = function registerFaceDataRoutes(app, deps) {
  const { authMiddleware } = deps;

  app.get('/api/face-data/me',
    authMiddleware,
    ctrl.getMyFaceData);

  app.post('/api/face-data/compute-embedding',
    authMiddleware, validate({ body: photoUriBody }),
    ctrl.computeEmbedding);

  app.post('/api/face-data/verify',
    authMiddleware, validate({ body: photoUriBody }),
    ctrl.verifyFace);

  app.post('/api/face-data/register',
    authMiddleware, validate({ body: photoUriBody }),
    ctrl.registerFace);

  app.post('/api/face-data/validate-photo',
    authMiddleware, validate({ body: validatePhotoBody }),
    ctrl.validatePhoto);

  app.post('/api/face-data/register-multi',
    authMiddleware,
    uploadMemory.fields([
      { name: 'photo_front', maxCount: 1 },
      { name: 'photo_left',  maxCount: 1 },
      { name: 'photo_right', maxCount: 1 },
    ]),
    ctrl.registerMultiFace);

  app.post('/api/face-data/add-embedding',
    authMiddleware, validate({ body: photoUriBody }),
    ctrl.addEmbedding);

  app.post('/api/face-data/sync-embedding',
    authMiddleware,
    ctrl.syncEmbedding);
};
