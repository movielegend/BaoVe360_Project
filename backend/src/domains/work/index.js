/**
 * WORK Domain — Entry Point
 * Registers all Work Management V2 routes onto the Express app.
 * Receives deps: { sql, getPool, authMiddleware, adminMiddleware,
 *   adminOrLeaderMiddleware, broadcastEvent, broadcastNotification,
 *   emitToUser, emitToDept, emitToAdmins, emitToManagers }
 */
function registerWorkDomain(app, deps) {
  require('./routes/departments.routes')(app, deps);
  require('./routes/workItems.routes')(app, deps);
  require('./routes/crossDeptRequests.routes')(app, deps);
  require('./routes/workItemsExtras.routes')(app, deps);
  require('./routes/workDashboard.routes')(app, deps);
  require('./routes/workAttachments.routes')(app, deps);
  require('./routes/workSOPs.routes')(app, deps);
  require('./routes/workTemplates.routes')(app, deps);
  require('./routes/workExport.routes')(app, deps);
}

module.exports = registerWorkDomain;
