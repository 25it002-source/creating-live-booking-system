const express = require('express');
const waitingRoomService = require('../services/waitingRoomService');

const router = express.Router();

router.get('/:id/waiting-room', (req, res, next) => {
  try {
    const status = waitingRoomService.getQueueStatus(req.params.id, req.actor);
    res.json(status);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/waiting-room/join', async (req, res, next) => {
  try {
    const status = await waitingRoomService.joinQueue(req.params.id, req.actor);
    res.json(status);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/waiting-room/admit', async (req, res, next) => {
  try {
    const count = req.body?.count || 1;
    const result = await waitingRoomService.admitNextInQueue(req.params.id, count);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/waiting-room/simulate', async (req, res, next) => {
  try {
    const count = req.body?.count || 3;
    const result = await waitingRoomService.simulateTraffic(req.params.id, count);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/:id/waiting-room/entries', (req, res, next) => {
  try {
    const entries = waitingRoomService.listQueueEntries(req.params.id);
    res.json({ entries });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
