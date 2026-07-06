'use strict';

module.exports = function parseIdParam(req, res, next) {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id) || id <= 0) return res.status(400).json({ error: 'ID không hợp lệ' });
  req.itemId = id;
  next();
};
