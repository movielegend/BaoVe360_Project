'use strict';

const { validate }  = require('../../../validation/middleware');
const { idParams, memberParams } = require('../../../validation/common.schema');
const {
  createDeptSchema,
  updateDeptSchema,
  addMemberSchema,
} = require('../../../validation/departments.schema');
const ctrl = require('../controllers/departments.controller');

module.exports = function registerDepartmentsV2(app, { authMiddleware, adminMiddleware, adminOrLeaderMiddleware }) {
  app.get('/api/v2/departments',                              authMiddleware,                              ctrl.listDepartments);
  app.post('/api/v2/departments',                             authMiddleware, adminMiddleware,              validate({ body: createDeptSchema }),                    ctrl.createDepartment);
  app.get('/api/v2/departments/:id',                          authMiddleware,                              ctrl.getDepartmentById);
  app.put('/api/v2/departments/:id',                          authMiddleware, adminMiddleware,              validate({ params: idParams, body: updateDeptSchema }),  ctrl.updateDepartment);
  app.delete('/api/v2/departments/:id',                       authMiddleware, adminMiddleware,              validate({ params: idParams }),                           ctrl.deleteDepartment);
  app.get('/api/v2/departments/:id/members',                  authMiddleware,                              ctrl.listMembers);
  app.post('/api/v2/departments/:id/members',                 authMiddleware, adminMiddleware,              validate({ params: idParams, body: addMemberSchema }),    ctrl.addMember);
  app.delete('/api/v2/departments/:id/members/:uid',          authMiddleware, adminMiddleware,              validate({ params: memberParams }),                       ctrl.removeMember);
  app.get('/api/v2/departments/:id/kpi',                      authMiddleware,                              ctrl.getDeptKpi);
};
