'use strict';
const { validate }        = require('../../../validation/middleware');
const {
  createTaskSchema,
  updateTaskSchema,
  taskNoteSchema,
  completeTaskSchema,
  extendRequestSchema,
  reviewExtensionSchema,
} = require('../../../validation/tasks.schema');
const legacyCtrl                      = require('../controllers/tasks.controller');
const { getPool, sql }                = require('../../../database/connection');
const createQuickTaskCompatService    = require('../services/quickTaskCompat.service');
const createQuickTaskCompatController = require('../controllers/quickTaskCompat.controller');

module.exports = function registerTasksRoutes(app, deps) {
  const { authMiddleware, adminMiddleware, adminOrLeaderMiddleware, broadcastNotification } = deps;

  const qtSvc  = createQuickTaskCompatService({ getPool, sql, broadcastNotification });
  const qtCtrl = createQuickTaskCompatController(qtSvc);

  // ── Employee — backed by WorkItems (QUICK_TASK) ──────────────────────
  app.get('/api/tasks/my-tasks',            authMiddleware,                                           qtCtrl.getMyTasks);
  app.get('/api/tasks/checkout-pending',    authMiddleware,                                           legacyCtrl.getCheckoutPending);
  app.get('/api/tasks/:id',                 authMiddleware,                                           qtCtrl.getTaskDetail);
  app.post('/api/tasks/:id/view',           authMiddleware,                                           legacyCtrl.markTaskViewed);
  app.post('/api/tasks/:id/start',          authMiddleware,                                           qtCtrl.start);
  app.post('/api/tasks/:id/pause',          authMiddleware, validate({ body: taskNoteSchema }),       qtCtrl.pause);
  app.post('/api/tasks/:id/complete',       authMiddleware, validate({ body: completeTaskSchema }),   qtCtrl.complete);
  app.post('/api/tasks/:id/cancel',         authMiddleware, validate({ body: taskNoteSchema }),       qtCtrl.cancel);
  app.post('/api/tasks/:id/extend-request', authMiddleware, validate({ body: extendRequestSchema }), legacyCtrl.requestExtension);
  app.post('/api/tasks/checkout-submit',    authMiddleware,                                           legacyCtrl.submitCheckout);

  // ── Admin — backed by WorkItems (QUICK_TASK) ─────────────────────────
  app.get('/api/admin/tasks/stats',                     authMiddleware, adminMiddleware,              legacyCtrl.getTaskStats);
  app.get('/api/admin/tasks/leader-kpi',                authMiddleware, adminMiddleware,              legacyCtrl.getLeaderKPI);
  app.get('/api/admin/tasks/leader-overview/:leaderId', authMiddleware, adminMiddleware,              legacyCtrl.getLeaderOverview);
  app.get('/api/admin/tasks',                           authMiddleware, adminMiddleware,              qtCtrl.listAdminTasks);
  app.get('/api/admin/tasks/:id',                       authMiddleware, adminMiddleware,              qtCtrl.getAdminTaskDetail);
  app.post('/api/admin/tasks',                          authMiddleware, adminMiddleware, validate({ body: createTaskSchema }), qtCtrl.createTask);
  app.put('/api/admin/tasks/:id',                       authMiddleware, adminMiddleware, validate({ body: updateTaskSchema }), qtCtrl.updateTask);
  app.delete('/api/admin/tasks/:id',                    authMiddleware, adminMiddleware,              qtCtrl.softDelete);

  // Departments (unchanged)
  app.get('/api/admin/departments',     authMiddleware, adminOrLeaderMiddleware, legacyCtrl.listDepartments);
  app.post('/api/admin/departments',    authMiddleware, adminMiddleware,          legacyCtrl.createDepartment);
  app.put('/api/admin/departments/:id', authMiddleware, adminMiddleware,          legacyCtrl.updateDepartment);

  // Task assignments (legacy — reads from Tasks for reference)
  app.get('/api/admin/task-assignments',        authMiddleware, adminMiddleware, legacyCtrl.listTaskAssignments);
  app.post('/api/admin/task-assignments',       authMiddleware, adminMiddleware, legacyCtrl.createTaskAssignment);
  app.put('/api/admin/task-assignments/:id',    authMiddleware, adminMiddleware, legacyCtrl.updateTaskAssignment);
  app.delete('/api/admin/task-assignments/:id', authMiddleware, adminMiddleware, legacyCtrl.deleteTaskAssignment);

  // ── Leader — backed by WorkItems (QUICK_TASK) ─────────────────────────
  app.get('/api/leader/my-tasks',               authMiddleware, adminOrLeaderMiddleware, qtCtrl.getLeaderMyTasks);
  app.get('/api/leader/team-tasks',             authMiddleware, adminOrLeaderMiddleware, qtCtrl.getLeaderTeamTasks);
  app.get('/api/leader/team',                   authMiddleware, adminOrLeaderMiddleware, legacyCtrl.getLeaderTeam);
  app.get('/api/leader/team-progress',          authMiddleware, adminOrLeaderMiddleware, legacyCtrl.getLeaderTeamProgress);
  app.post('/api/leader/tasks/:id/accept',      authMiddleware, adminOrLeaderMiddleware, qtCtrl.acceptTask);
  app.post('/api/leader/tasks/:id/subtasks',    authMiddleware, adminOrLeaderMiddleware, validate({ body: createTaskSchema }), legacyCtrl.createSubtask);
  app.get('/api/leader/extensions/pending',     authMiddleware, adminOrLeaderMiddleware, legacyCtrl.getPendingExtensions);
  app.put('/api/leader/extensions/:id/review',  authMiddleware, adminOrLeaderMiddleware, validate({ body: reviewExtensionSchema }), legacyCtrl.reviewExtension);
  app.get('/api/leader/tasks',                  authMiddleware, adminOrLeaderMiddleware, legacyCtrl.getLeaderTasks);
  app.post('/api/leader/task-assignments',      authMiddleware, adminOrLeaderMiddleware, legacyCtrl.createLeaderTaskAssignment);

  // Admin team management (unchanged)
  app.get('/api/admin/users/leaders',        authMiddleware, adminMiddleware, legacyCtrl.getLeaders);
  app.put('/api/admin/users/:id/set-leader', authMiddleware, adminMiddleware, legacyCtrl.setLeader);
  app.get('/api/admin/employees',            authMiddleware, adminMiddleware, legacyCtrl.getAllEmployees);
};
