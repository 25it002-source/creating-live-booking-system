const { randomUUID } = require('node:crypto');
const db = require('../db/database');
const { AppError } = require('../middleware/roleContext');
const { releaseExpiredHolds } = require('./holdService');

function roundCurrency(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function getEventAnalytics(eventId) {
  releaseExpiredHolds(db);
  const event = db.get(
    `SELECT e.*, v.name AS venue_name, v.city AS venue_city
     FROM events e
     JOIN venues v ON v.id = e.venue_id
     WHERE e.id = ?`,
    [eventId]
  );
  if (!event) throw new AppError(404, 'EVENT_NOT_FOUND', 'Event not found.');

  const inventory = db.get(
    `SELECT
       COUNT(s.id) AS total_seats,
       SUM(CASE WHEN COALESCE(eso.is_blocked, s.is_blocked) = 1 THEN 1 ELSE 0 END) AS blocked_seats,
       SUM(CASE WHEN COALESCE(eso.is_blocked, s.is_blocked) = 0 AND t.id IS NOT NULL THEN 1 ELSE 0 END) AS sold_seats,
       SUM(CASE WHEN COALESCE(eso.is_blocked, s.is_blocked) = 0 AND t.id IS NULL AND h.id IS NOT NULL THEN 1 ELSE 0 END) AS held_seats
     FROM venue_seats s
     LEFT JOIN event_seat_overrides eso ON eso.seat_id = s.id AND eso.event_id = ?
     LEFT JOIN tickets t ON t.seat_id = s.id AND t.event_id = ? AND t.status != 'REFUNDED'
     LEFT JOIN seat_holds h ON h.seat_id = s.id AND h.event_id = ? AND h.expires_at > ?
     WHERE s.venue_id = ?`,
    [eventId, eventId, eventId, new Date().toISOString(), event.venue_id]
  );

  const revenueRow = db.get(
    `SELECT
       COUNT(*) AS paid_orders,
       COALESCE(SUM(subtotal), 0) AS gross_ticket_revenue,
       COALESCE(SUM(service_fee), 0) AS service_fees,
       COALESCE(SUM(discount_amount), 0) AS promo_discounts,
       COALESCE(SUM(total_amount), 0) AS net_revenue
     FROM orders
     WHERE event_id = ? AND payment_status = 'PAID'`,
    [eventId]
  );

  const refundedRow = db.get(
    `SELECT
       COUNT(*) AS refunded_orders,
       COALESCE(SUM(total_amount), 0) AS refunded_amount
     FROM orders
     WHERE event_id = ? AND payment_status = 'REFUNDED'`,
    [eventId]
  );

  const categorySales = db.all(
    `SELECT
       vs.name AS section_name,
       COALESCE(esp.category_name, vs.name) AS category_name,
       COALESCE(esp.price, vs.default_price) AS unit_price,
       COUNT(s.id) AS total_seats,
       SUM(CASE WHEN COALESCE(eso.is_blocked, s.is_blocked) = 1 THEN 1 ELSE 0 END) AS blocked_seats,
       SUM(CASE WHEN COALESCE(eso.is_blocked, s.is_blocked) = 0 AND t.id IS NOT NULL THEN 1 ELSE 0 END) AS sold_count,
       COALESCE(SUM(CASE WHEN t.id IS NOT NULL THEN t.price ELSE 0 END), 0) AS category_revenue
     FROM venue_sections vs
     LEFT JOIN event_section_pricing esp ON esp.section_id = vs.id AND esp.event_id = ?
     JOIN venue_seats s ON s.section_id = vs.id
     LEFT JOIN event_seat_overrides eso ON eso.seat_id = s.id AND eso.event_id = ?
     LEFT JOIN tickets t ON t.seat_id = s.id AND t.event_id = ? AND t.status != 'REFUNDED'
     WHERE vs.venue_id = ?
     GROUP BY vs.id
     ORDER BY vs.sort_order ASC`,
    [eventId, eventId, eventId, event.venue_id]
  );

  const queueStats = db.get(
    `SELECT
       SUM(CASE WHEN status = 'WAITING' THEN 1 ELSE 0 END) AS waiting_count,
       SUM(CASE WHEN status = 'ADMITTED' THEN 1 ELSE 0 END) AS admitted_count
     FROM waiting_room_entries
     WHERE event_id = ?`,
    [eventId]
  );

  const totalSeats = Number(inventory?.total_seats || 0);
  const blockedSeats = Number(inventory?.blocked_seats || 0);
  const soldSeats = Number(inventory?.sold_seats || 0);
  const heldSeats = Number(inventory?.held_seats || 0);
  const sellableSeats = Math.max(0, totalSeats - blockedSeats);
  const remainingSeats = Math.max(0, sellableSeats - soldSeats - heldSeats);

  return {
    event,
    inventory: {
      total_seats: totalSeats,
      blocked_seats: blockedSeats,
      sellable_seats: sellableSeats,
      sold_seats: soldSeats,
      held_seats: heldSeats,
      remaining_seats: remainingSeats,
      sell_through_pct: sellableSeats > 0 ? Math.round((soldSeats / sellableSeats) * 1000) / 10 : 0,
    },
    revenue: {
      paid_orders: Number(revenueRow?.paid_orders || 0),
      gross_ticket_revenue: roundCurrency(revenueRow?.gross_ticket_revenue || 0),
      service_fees: roundCurrency(revenueRow?.service_fees || 0),
      promo_discounts: roundCurrency(revenueRow?.promo_discounts || 0),
      net_revenue: roundCurrency(revenueRow?.net_revenue || 0),
      refunded_orders: Number(refundedRow?.refunded_orders || 0),
      refunded_amount: roundCurrency(refundedRow?.refunded_amount || 0),
    },
    category_sales: categorySales.map((c) => {
      const catSellable = Math.max(0, Number(c.total_seats) - Number(c.blocked_seats));
      return {
        ...c,
        sellable_seats: catSellable,
        remaining_seats: Math.max(0, catSellable - Number(c.sold_count)),
        category_revenue: roundCurrency(c.category_revenue),
      };
    }),
    waiting_room: {
      enabled: Boolean(event.waiting_room_enabled),
      waiting_count: Number(queueStats?.waiting_count || 0),
      admitted_count: Number(queueStats?.admitted_count || 0),
    },
  };
}

function getOrganizerOverview() {
  const events = db.all('SELECT id FROM events ORDER BY starts_at ASC');
  const eventAnalytics = events.map((e) => getEventAnalytics(e.id));

  const totals = eventAnalytics.reduce(
    (acc, item) => {
      acc.total_net_revenue = roundCurrency(acc.total_net_revenue + item.revenue.net_revenue);
      acc.total_refunded = roundCurrency(acc.total_refunded + item.revenue.refunded_amount);
      acc.total_sold += item.inventory.sold_seats;
      acc.total_remaining += item.inventory.remaining_seats;
      acc.total_orders += item.revenue.paid_orders;
      return acc;
    },
    {
      total_net_revenue: 0,
      total_refunded: 0,
      total_sold: 0,
      total_remaining: 0,
      total_orders: 0,
    }
  );

  return {
    totals,
    events: eventAnalytics,
  };
}

function updateEventSettings(eventId, updates) {
  return db.withTransactionLock((tx) => {
    const event = tx.get('SELECT * FROM events WHERE id = ?', [eventId]);
    if (!event) throw new AppError(404, 'EVENT_NOT_FOUND', 'Event not found.');

    const waitingRoomEnabled =
      updates.waiting_room_enabled !== undefined
        ? updates.waiting_room_enabled
          ? 1
          : 0
        : event.waiting_room_enabled;

    const maxTicketsPerUser =
      updates.max_tickets_per_user !== undefined
        ? Math.max(1, Math.min(20, Number(updates.max_tickets_per_user) || 6))
        : event.max_tickets_per_user;

    const startsAt = updates.starts_at ? new Date(updates.starts_at).toISOString() : event.starts_at;

    tx.run(
      `UPDATE events
       SET waiting_room_enabled = ?, max_tickets_per_user = ?, starts_at = ?
       WHERE id = ?`,
      [waitingRoomEnabled, maxTicketsPerUser, startsAt, eventId]
    );

    return tx.get('SELECT * FROM events WHERE id = ?', [eventId]);
  });
}

function createEvent(payload) {
  const { venue_id, title, genre, description, starts_at, max_tickets_per_user = 6, waiting_room_enabled = false, section_pricing = [] } = payload || {};
  if (!venue_id || !title || !genre || !starts_at) {
    throw new AppError(400, 'INVALID_EVENT_PAYLOAD', 'venue_id, title, genre, and starts_at are required.');
  }

  return db.withTransactionLock((tx) => {
    const venue = tx.get('SELECT * FROM venues WHERE id = ?', [venue_id]);
    if (!venue) throw new AppError(404, 'VENUE_NOT_FOUND', 'Venue not found.');

    const eventId = `evt-${randomUUID().slice(0, 8)}`;
    const nowIso = new Date().toISOString();
    tx.run(
      `INSERT INTO events (
        id, venue_id, title, genre, city, description, starts_at, status,
        waiting_room_enabled, max_tickets_per_user, hold_duration_seconds, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'UPCOMING', ?, ?, 480, ?)`,
      [
        eventId,
        venue_id,
        title.trim(),
        genre,
        venue.city,
        description || `${title} live at ${venue.name}`,
        new Date(starts_at).toISOString(),
        waiting_room_enabled ? 1 : 0,
        Math.max(1, Math.min(20, Number(max_tickets_per_user) || 6)),
        nowIso,
      ]
    );

    const sections = tx.all('SELECT * FROM venue_sections WHERE venue_id = ?', [venue_id]);
    const pricingBySection = new Map(
      (Array.isArray(section_pricing) ? section_pricing : []).map((p) => [p.section_id, p])
    );
    for (const sec of sections) {
      const override = pricingBySection.get(sec.id);
      tx.run(
        `INSERT INTO event_section_pricing (id, event_id, section_id, category_name, price)
         VALUES (?, ?, ?, ?, ?)`,
        [
          `esp-${randomUUID().slice(0, 8)}`,
          eventId,
          sec.id,
          override?.category_name || sec.name,
          override?.price !== undefined ? Number(override.price) : sec.default_price,
        ]
      );
    }

    return tx.get('SELECT * FROM events WHERE id = ?', [eventId]);
  });
}

function cancelEventAndBulkRefund(eventId) {
  return db.withTransactionLock((tx) => {
    const event = tx.get('SELECT * FROM events WHERE id = ?', [eventId]);
    if (!event) throw new AppError(404, 'EVENT_NOT_FOUND', 'Event not found.');
    if (event.status === 'CANCELLED') {
      throw new AppError(400, 'ALREADY_CANCELLED', 'Event is already cancelled.');
    }

    const nowIso = new Date().toISOString();

    const paidOrders = tx.all(
      `SELECT id, total_amount FROM orders WHERE event_id = ? AND payment_status = 'PAID'`,
      [eventId]
    );
    const totalRefundAmount = roundCurrency(
      paidOrders.reduce((sum, o) => sum + Number(o.total_amount), 0)
    );

    const activeTickets = tx.get(
      `SELECT COUNT(*) AS cnt FROM tickets WHERE event_id = ? AND status != 'REFUNDED'`,
      [eventId]
    );

    tx.run(`UPDATE events SET status = 'CANCELLED', waiting_room_enabled = 0 WHERE id = ?`, [eventId]);
    tx.run(`DELETE FROM seat_holds WHERE event_id = ?`, [eventId]);
    tx.run(
      `UPDATE waiting_room_entries SET status = 'EXPIRED' WHERE event_id = ? AND status = 'WAITING'`,
      [eventId]
    );
    tx.run(
      `UPDATE orders SET payment_status = 'REFUNDED', refunded_at = ? WHERE event_id = ? AND payment_status = 'PAID'`,
      [nowIso, eventId]
    );
    tx.run(
      `UPDATE tickets SET status = 'REFUNDED' WHERE event_id = ? AND status != 'REFUNDED'`,
      [eventId]
    );

    return {
      event_id: eventId,
      event_status: 'CANCELLED',
      refunded_orders_count: paidOrders.length,
      refunded_tickets_count: activeTickets?.cnt || 0,
      total_refunded_amount: totalRefundAmount,
      refunded_at: nowIso,
    };
  });
}

module.exports = {
  getEventAnalytics,
  getOrganizerOverview,
  updateEventSettings,
  createEvent,
  cancelEventAndBulkRefund,
};
