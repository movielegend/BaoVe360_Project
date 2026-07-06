'use strict';
const logger = require('../../../../utils/logger');
const { sql, getPool }       = require('../../../database/connection');
const createLocationService  = require('../services/location.service');

const locationService = createLocationService({ getPool, sql });

exports.getEmployees = async (req, res) => {
  try {
    const rows = await locationService.getEmployeeLocations();
    res.json(rows);
  } catch (e) {
    logger.error({ err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
};

exports.updateLocation = async (req, res) => {
  try {
    const { lat, lng, accuracy } = req.body;
    await locationService.updateLocation(req.user.id, lat, lng, accuracy);
    res.json({ message: 'OK' });
  } catch (e) {
    logger.error({ err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
};

exports.setOffline = async (req, res) => {
  try {
    await locationService.setOffline(req.user.id);
    res.json({ message: 'OK' });
  } catch (e) {
    logger.error({ err: e, requestId: req.id, userId: req.user?.id ?? null });
    res.status(500).json({ error: e.message });
  }
};
