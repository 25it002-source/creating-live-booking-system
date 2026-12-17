const express = require('express');
const holdService = require('../services/holdService');

const router = express.Router();

router.get('/:id/holds', (req, res, next) => {
  try {
    const result = holdService.getUserHolds(req.params.id, req.actor);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.put('/:id/holds', async (req, res, next) => {
  try {
    const { seatIds = [], strictOrphan = false } = req.body || {};
    const result = await holdService.setUserHolds(req.params.id, req.actor, seatIds, { strictOrphan });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id/holds', async (req, res, next) => {
  try {
    const result = await holdService.releaseUserHolds(req.params.id, req.actor.userId);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
