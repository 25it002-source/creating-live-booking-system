const express = require('express');
const db = require('../db/database');
const checkoutService = require('../services/checkoutService');

const router = express.Router();

router.post('/checkout', async (req, res, next) => {
  try {
    const result = await checkoutService.checkoutOrder(req.body, req.actor);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/', (req, res) => {
  const email = String(req.query.email || req.actor.userEmail).trim().toLowerCase();
  const orders = db.all(
    `SELECT o.*, e.title AS event_title, e.starts_at AS event_starts_at, v.name AS venue_name
     FROM orders o
     JOIN events e ON e.id = o.event_id
     JOIN venues v ON v.id = e.venue_id
     WHERE LOWER(o.user_email) = ?
     ORDER BY o.created_at DESC`,
    [email]
  );
  res.json({ orders });
});

module.exports = router;
