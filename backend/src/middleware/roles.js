'use strict';
const { SCOPE_ORDER } = require('./auth');

// Gate: caller's scope must be >= minScope
// 'own' (0) < 'department' (1) < 'all' (2)
function requireScope(minScope) {
  return function scopeMiddleware(req, res, next) {
    if ((SCOPE_ORDER[req.user?.scope] ?? -1) >= SCOPE_ORDER[minScope]) return next();
    return res.status(403).json({ error: 'Không đủ quyền truy cập' });
  };
}

// Legacy aliases — keep for all existing routes
const adminMiddleware         = requireScope('all');
const leaderMiddleware        = requireScope('department');
const adminOrLeaderMiddleware = requireScope('department');

module.exports = { requireScope, adminMiddleware, leaderMiddleware, adminOrLeaderMiddleware };
