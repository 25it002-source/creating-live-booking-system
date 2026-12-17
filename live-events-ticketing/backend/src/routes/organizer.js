const express = require('express');
const { requireRole } = require('../middleware/roleContext');
const organizerService = require('../services/organizerService');

const router = express.Router();

router.get('/overview', requireRole('ORGANIZER', 'VENUE_MANAGER'), (_req, res, next) => {
  try {
    res.json(organizerService.getOrganizerOverview());
  } catch (err) {
    next(err);
  }
});

router.get('/events/:id', requireRole('ORGANIZER', 'VENUE_MANAGER'), (req, res, next) => {
  try {
    res.json(organizerService.getEventAnalytics(req.params.id));
  } catch (err) {
    next(err);
  }
});

router.post('/events', requireRole('ORGANIZER'), async (req, res, next) => {
  try {
    const event = await organizerService.createEvent(req.body || {});
    res.status(201).json({ event });
  } catch (err) {
    next(err);
  }
});

router.patch('/events/:id', requireRole('ORGANIZER'), async (req, res, next) => {
  try {
    const event = await organizerService.updateEventSettings(req.params.id, req.body || {});
    res.json({ event });
  } catch (err) {
    next(err);
  }
});

router.post('/events/:id/cancel-refund', requireRole('ORGANIZER'), async (req, res, next) => {
  try {
    const result = await organizerService.cancelEventAndBulkRefund(req.params.id);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
