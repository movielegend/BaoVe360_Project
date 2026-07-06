'use strict';
const { validate }          = require('../../../validation/middleware');
const { checkinBodySchema } = require('../../../validation/attendance.schema');
const { checkinLimiter }    = require('../../../middleware/rateLimiter');
const createCheckinController = require('../controllers/checkin.controller');

module.exports = function registerCheckinRoutes(app, deps) {
  const { authMiddleware, adminMiddleware, adminOrLeaderMiddleware, emitToAdmins, emitToUser } = deps;
  const ctrl = createCheckinController({ emitToAdmins, emitToUser });

  app.post('/api/checkin',
    checkinLimiter, authMiddleware, validate({ body: checkinBodySchema }),
    ctrl.submitCheckin);

  app.get('/api/checkin/today-status',
    authMiddleware,
    ctrl.getTodayStatus);

  app.get('/api/checkin/history',
    authMiddleware,
    ctrl.getMyHistory);

  app.get('/api/checkin/history/:userId',
    authMiddleware, adminOrLeaderMiddleware,
    ctrl.getUserHistory);

  app.get('/api/admin/checkin-history',
    authMiddleware, adminMiddleware,
    ctrl.getAdminHistory);

  app.delete('/api/admin/checkins/:id',
    authMiddleware, adminMiddleware,
    ctrl.deleteCheckin);

  app.post('/api/checkin/sync', authMiddleware, (req, res) => {
    res.status(409).json({
      error: 'Chấm công ngoại tuyến đã bị vô hiệu hóa vì không thể bảo đảm GPS và xác thực khuôn mặt theo thời gian thực.',
      code:  'SECURE_ONLINE_ATTENDANCE_REQUIRED',
    });
  });
};
