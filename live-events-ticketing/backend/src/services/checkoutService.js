const { createHmac, randomUUID } = require('node:crypto');
const db = require('../db/database');
const { AppError } = require('../middleware/roleContext');
const { detectOrphanSeats, getEventSeatMapData } = require('./seatRules');
const { requireAdmittedIfEnabled } = require('./waitingRoomService');

const QR_SECRET = process.env.QR_SIGNING_SECRET || 'uc12-live-events-demo-secret-change-in-prod';

function generateQrToken(ticketId, eventId, seatId, version = 1) {
  const nonce = randomUUID().split('-')[0].toUpperCase();
  const payload = `${ticketId}:${eventId}:${seatId}:v${version}:${nonce}`;
  const sig = createHmac('sha256', QR_SECRET).update(payload).digest('hex').slice(0, 12).toUpperCase();
  return `TKT-${nonce}-V${version}-${sig}`;
}

function roundCurrency(amount) {
  return Math.round((Number(amount) + Number.EPSILON) * 100) / 100;
}

function evaluatePromoCode(tx, codeRaw, subtotal) {
  if (!codeRaw || !String(codeRaw).trim()) {
    return { promo: null, discountAmount: 0 };
  }
  const code = String(codeRaw).trim().toUpperCase();
  const promo = tx.get('SELECT * FROM promo_codes WHERE UPPER(code) = ?', [code]);
  if (!promo || !promo.is_active) {
    throw new AppError(400, 'INVALID_PROMO_CODE', `Promo code "${code}" is invalid or inactive.`);
  }
  if (promo.expires_at && new Date(promo.expires_at).getTime() <= Date.now()) {
    throw new AppError(400, 'PROMO_EXPIRED', `Promo code "${code}" has expired.`);
  }
  if (promo.used_count >= promo.max_uses) {
    throw new AppError(400, 'PROMO_LIMIT_REACHED', `Promo code "${code}" has reached its usage limit.`);
  }
  if (subtotal < promo.min_subtotal) {
    throw new AppError(
      400,
      'PROMO_MIN_SUBTOTAL',
      `Promo code "${code}" requires a minimum subtotal of $${promo.min_subtotal.toFixed(2)}.`
    );
  }

  let discount = 0;
  if (promo.discount_type === 'PERCENT') {
    discount = roundCurrency((subtotal * promo.discount_value) / 100);
  } else {
    discount = roundCurrency(promo.discount_value);
  }
  discount = Math.min(subtotal, Math.max(0, discount));

  return { promo, discountAmount: discount };
}

function previewPromoCode(code, subtotal) {
  return evaluatePromoCode(db, code, Number(subtotal) || 0);
}

function checkoutOrder(payload, actor) {
  const {
    eventId,
    seatIds,
    promoCode,
    accessibilityDeclared = false,
    buyerName,
    buyerEmail,
    paymentMethod = 'CARD_SIMULATED',
  } = payload || {};

  const uniqueSeatIds = Array.from(new Set(Array.isArray(seatIds) ? seatIds : []));
  if (!eventId) {
    throw new AppError(400, 'MISSING_EVENT_ID', 'eventId is required.');
  }
  if (uniqueSeatIds.length === 0) {
    throw new AppError(400, 'NO_SEATS_SELECTED', 'At least one seat must be selected for checkout.');
  }

  const effectiveBuyerName = String(buyerName || actor.userName).trim() || actor.userName;
  const effectiveBuyerEmail =
    String(buyerEmail || actor.userEmail).trim().toLowerCase() || actor.userEmail;

  return db.withTransactionLock((tx) => {
    const nowIso = new Date().toISOString();
    tx.run('DELETE FROM seat_holds WHERE expires_at <= ?', [nowIso]);

    const seatMap = getEventSeatMapData(tx, eventId, actor.userId, nowIso);
    if (!seatMap) {
      throw new AppError(404, 'EVENT_NOT_FOUND', 'Event not found.');
    }
    const { event, seats, user_purchased_count: purchasedCount } = seatMap;

    if (event.status !== 'UPCOMING') {
      throw new AppError(400, 'EVENT_NOT_ACTIVE', `Cannot checkout: event is ${event.status}.`);
    }

    requireAdmittedIfEnabled(tx, event, actor.userId);

    if (purchasedCount + uniqueSeatIds.length > event.max_tickets_per_user) {
      throw new AppError(
        400,
        'MAX_TICKETS_EXCEEDED',
        `You can purchase at most ${event.max_tickets_per_user} tickets for this event (already owned: ${purchasedCount}).`
      );
    }

    const seatById = new Map(seats.map((s) => [s.id, s]));
    const selectedSeats = [];
    const conflicts = [];

    for (const sid of uniqueSeatIds) {
      const seat = seatById.get(sid);
      if (!seat) {
        throw new AppError(404, 'SEAT_NOT_FOUND', `Seat ${sid} not found for this event.`);
      }
      if (seat.status === 'BLOCKED') {
        conflicts.push({ id: seat.id, label: seat.label, reason: 'BLOCKED' });
      } else if (seat.status === 'SOLD') {
        conflicts.push({ id: seat.id, label: seat.label, reason: 'ALREADY_SOLD' });
      } else if (seat.status === 'HELD_OTHER') {
        conflicts.push({ id: seat.id, label: seat.label, reason: 'HELD_BY_ANOTHER_BUYER' });
      } else {
        selectedSeats.push(seat);
      }
    }

    if (conflicts.length > 0) {
      throw new AppError(
        409,
        'SEAT_CONFLICT',
        `Unable to complete checkout: seat(s) ${conflicts.map((c) => `${c.label} (${c.reason})`).join(', ')} are no longer available.`,
        { conflicts }
      );
    }

    // Enforce Orphan Seat Rule inside transaction
    const selectedSet = new Set(uniqueSeatIds);
    const orphanSeats = detectOrphanSeats(seats, selectedSet);
    if (orphanSeats.length > 0) {
      throw new AppError(
        422,
        'ORPHAN_SEAT_VIOLATION',
        `Orphan Seat Rule violation: cannot leave isolated seat(s) ${orphanSeats.map((o) => o.label).join(', ')} between selected and sold seats.`,
        { orphan_seats: orphanSeats }
      );
    }

    // Enforce accessibility declaration if any selected seat is an accessibility seat
    const hasAccessibleSeat = selectedSeats.some((s) => s.is_accessible);
    if (hasAccessibleSeat && !accessibilityDeclared) {
      throw new AppError(
        400,
        'ACCESSIBILITY_DECLARATION_REQUIRED',
        'An accessibility declaration is required when purchasing accessible seating.'
      );
    }

    const subtotal = roundCurrency(selectedSeats.reduce((sum, s) => sum + Number(s.price), 0));
    const serviceFee = roundCurrency(subtotal * 0.08);
    const { promo, discountAmount } = evaluatePromoCode(tx, promoCode, subtotal);
    const totalAmount = roundCurrency(Math.max(0, subtotal + serviceFee - discountAmount));

    const orderId = `ord-${randomUUID().slice(0, 8)}`;
    const paymentRef = `PAY-${paymentMethod === 'CARD_SIMULATED' ? 'SIM' : 'EXT'}-${randomUUID()
      .slice(0, 8)
      .toUpperCase()}`;

    tx.run(
      `INSERT INTO orders (
        id, event_id, user_id, user_name, user_email,
        subtotal, service_fee, discount_amount, total_amount, promo_code,
        accessibility_declared, payment_status, payment_reference, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PAID', ?, ?)`,
      [
        orderId,
        eventId,
        actor.userId,
        effectiveBuyerName,
        effectiveBuyerEmail,
        subtotal,
        serviceFee,
        discountAmount,
        totalAmount,
        promo ? promo.code : null,
        hasAccessibleSeat && accessibilityDeclared ? 1 : 0,
        paymentRef,
        nowIso,
      ]
    );

    const createdTickets = [];
    for (const seat of selectedSeats) {
      const ticketId = `tkt-${randomUUID().slice(0, 10)}`;
      const qrToken = generateQrToken(ticketId, eventId, seat.id, 1);
      tx.run(
        `INSERT INTO tickets (
          id, order_id, event_id, seat_id, section_name, category_name, seat_label,
          price, is_accessible, owner_email, owner_name, qr_token, qr_version, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'VALID', ?)`,
        [
          ticketId,
          orderId,
          eventId,
          seat.id,
          seat.section_name,
          seat.category_name,
          seat.label,
          seat.price,
          seat.is_accessible ? 1 : 0,
          effectiveBuyerEmail,
          effectiveBuyerName,
          qrToken,
          nowIso,
        ]
      );
      createdTickets.push({
        id: ticketId,
        order_id: orderId,
        event_id: eventId,
        seat_id: seat.id,
        section_name: seat.section_name,
        category_name: seat.category_name,
        seat_label: seat.label,
        price: seat.price,
        is_accessible: Boolean(seat.is_accessible),
        owner_email: effectiveBuyerEmail,
        owner_name: effectiveBuyerName,
        qr_token: qrToken,
        qr_version: 1,
        status: 'VALID',
        created_at: nowIso,
      });
    }

    // Remove holds for purchased seats
    for (const sid of uniqueSeatIds) {
      tx.run('DELETE FROM seat_holds WHERE event_id = ? AND seat_id = ?', [eventId, sid]);
    }

    if (promo) {
      tx.run('UPDATE promo_codes SET used_count = used_count + 1 WHERE code = ?', [promo.code]);
    }

    const order = tx.get('SELECT * FROM orders WHERE id = ?', [orderId]);
    return {
      order,
      tickets: createdTickets,
      event: {
        id: event.id,
        title: event.title,
        starts_at: event.starts_at,
        venue_name: event.venue_name,
        city: event.city,
      },
    };
  });
}

module.exports = {
  generateQrToken,
  evaluatePromoCode,
  previewPromoCode,
  checkoutOrder,
};
