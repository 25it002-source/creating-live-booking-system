const express = require('express');
const db = require('../db/database');
const checkoutService = require('../services/checkoutService');

const router = express.Router();

router.get('/', (_req, res) => {
  const promos = db.all(
    'SELECT code, discount_type, discount_value, min_subtotal, max_uses, used_count, is_active FROM promo_codes WHERE is_active = 1'
  );
  res.json({ promos });
});

router.post('/validate', (req, res, next) => {
  try {
    const { code, subtotal } = req.body || {};
    const { promo, discountAmount } = checkoutService.previewPromoCode(code, subtotal);
    res.json({
      valid: Boolean(promo),
      promo,
      discount_amount: discountAmount,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
