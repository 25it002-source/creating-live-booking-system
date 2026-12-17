const express = require('express');
const { requireRole } = require('../middleware/roleContext');
const venueService = require('../services/venueService');

const router = express.Router();

router.get('/', (_req, res) => {
  res.json({ venues: venueService.listVenues() });
});

router.get('/:id', (req, res, next) => {
  try {
    res.json(venueService.getVenueDetail(req.params.id));
  } catch (err) {
    next(err);
  }
});

router.post('/', requireRole('VENUE_MANAGER', 'ORGANIZER'), async (req, res, next) => {
  try {
    const venue = await venueService.createVenue(req.body || {});
    res.status(201).json({ venue });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/sections', requireRole('VENUE_MANAGER', 'ORGANIZER'), async (req, res, next) => {
  try {
    const detail = await venueService.addSectionWithSeats(req.params.id, req.body || {});
    res.status(201).json(detail);
  } catch (err) {
    next(err);
  }
});

router.patch('/seats/:seatId', requireRole('VENUE_MANAGER', 'ORGANIZER'), async (req, res, next) => {
  try {
    const seat = await venueService.updateSeatProperties(req.params.seatId, req.body || {});
    res.json({ seat });
  } catch (err) {
    next(err);
  }
});

router.put('/events/:eventId/pricing', requireRole('VENUE_MANAGER', 'ORGANIZER'), async (req, res, next) => {
  try {
    const pricing = await venueService.updateEventSectionPricing(
      req.params.eventId,
      req.body?.pricing || []
    );
    res.json({ pricing });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
