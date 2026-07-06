'use strict';
const { validate }          = require('../../../validation/middleware');
const { updateUserSchema }  = require('../../../validation/users.schema');
const { z }                 = require('zod');
const usersCtrl             = require('../controllers/users.controller');
const pushTokenCtrl         = require('../controllers/pushToken.controller');

const pushTokenSchema = z.object({
  token:    z.string().trim().min(1, 'token không được để trống'),
  platform: z.enum(['ios', 'android']).optional(),
});

module.exports = function registerUsersRoutes(app, deps) {
  const { authMiddleware, adminMiddleware, adminOrLeaderMiddleware } = deps;

  app.get('/api/admin/system-config',
    authMiddleware, adminMiddleware,
    usersCtrl.getSystemConfig);

  app.put('/api/admin/system-config',
    authMiddleware, adminMiddleware,
    usersCtrl.updateSystemConfig);

  // Must be registered before /api/users/:id to avoid `:id='leaders'` match
  app.get('/api/leaders',
    authMiddleware, adminMiddleware,
    usersCtrl.listLeaders);

  app.get('/api/users',
    authMiddleware, adminOrLeaderMiddleware,
    usersCtrl.listUsers);

  // Push token endpoints must be before /api/users/:id to avoid ':id=push-token' match
  app.post('/api/users/push-token',
    authMiddleware,
    validate({ body: pushTokenSchema }),
    pushTokenCtrl.registerToken);

  app.delete('/api/users/push-token',
    authMiddleware,
    validate({ body: z.object({ token: z.string().trim().min(1) }) }),
    pushTokenCtrl.deregisterToken);

  app.get('/api/users/:id',
    authMiddleware, adminOrLeaderMiddleware,
    usersCtrl.getUserById);

  app.put('/api/users/:id/approve',
    authMiddleware, adminMiddleware,
    usersCtrl.approveUser);

  app.delete('/api/users/:id',
    authMiddleware, adminMiddleware,
    usersCtrl.deleteUser);

  app.put('/api/users/:id',
    authMiddleware, adminMiddleware,
    validate({ body: updateUserSchema }),
    usersCtrl.updateUser);
};
