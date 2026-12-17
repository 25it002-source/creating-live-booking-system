const express = require('express');
const ticketService = require('../services/ticketService');

const router = express.Router();

router.get('/', (req, res, next) => {
  try {
    const email = req.query.email || req.actor.userEmail;
    const tickets = ticketService.listTicketsForOwner(email);
    res.json({ tickets });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/transfer', async (req, res, next) => {
  try {
    const { recipientEmail, recipientName } = req.body || {};
    const result = await ticketService.transferTicket(
      req.params.id,
      recipientEmail,
      recipientName,
      req.actor
    );
    res.json(result);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
