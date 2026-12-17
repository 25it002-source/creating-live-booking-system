const express = require('express');
const { requireRole } = require('../middleware/roleContext');
const gateService = require('../services/gateService');

const router = express.Router();

router.post('/scan', requireRole('GATE_STAFF', 'ORGANIZER'), async (req, res, next) => {
  try {
    const result = await gateService.validateScan(req.body || {});
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/manifest/:eventId', requireRole('GATE_STAFF', 'ORGANIZER'), (req, res, next) => {
  try {
    const manifest = gateService.getEventManifest(req.params.eventId);
    res.json(manifest);
  } catch (err) {
    next(err);
  }
});

router.post('/sync', requireRole('GATE_STAFF', 'ORGANIZER'), async (req, res, next) => {
  try {
    const result = await gateService.syncOfflineScans(req.body?.scans || []);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/scans', requireRole('GATE_STAFF', 'ORGANIZER'), (req, res) => {
  const scans = gateService.listRecentScans(req.query.eventId || null);
  res.json({ scans });
});

module.exports = router;
