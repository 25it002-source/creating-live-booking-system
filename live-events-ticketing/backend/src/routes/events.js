const express = require('express');
const db = require('../db/database');
const { AppError } = require('../middleware/roleContext');
const { releaseExpiredHolds } = require('../services/holdService');
const { getEventSeatMapData, detectOrphanSeats } = require('../services/seatRules');
const { getQueueStatus } = require('../services/waitingRoomService');

const router = express.Router();

router.get('/meta/filters', (_req, res) => {
  const cities = db
    .all('SELECT DISTINCT city FROM events ORDER BY city ASC')
    .map((r) => r.city);
  const genres = ['Concert', 'Comedy', 'Sports'];
  res.json({ cities, genres });
});

router.get('/', (req, res) => {
  releaseExpiredHolds(db);
  const { city, genre, date, dateFrom, dateTo, q } = req.query;

  const conditions = [];
  const params = [];

  if (city && city !== 'ALL') {
    conditions.push('LOWER(e.city) = LOWER(?)');
    params.push(String(city).trim());
  }
  if (genre && genre !== 'ALL') {
    conditions.push('LOWER(e.genre) = LOWER(?)');
    params.push(String(genre).trim());
  }
  if (date) {
    conditions.push('substr(e.starts_at, 1, 10) = ?');
    params.push(String(date).trim());
  }
  if (dateFrom) {
    conditions.push('substr(e.starts_at, 1, 10) >= ?');
    params.push(String(dateFrom).trim());
  }
  if (dateTo) {
    conditions.push('substr(e.starts_at, 1, 10) <= ?');
    params.push(String(dateTo).trim());
  }
  if (q && String(q).trim()) {
    conditions.push('(LOWER(e.title) LIKE LOWER(?) OR LOWER(v.name) LIKE LOWER(?) OR LOWER(e.city) LIKE LOWER(?))');
    const term = `%${String(q).trim()}%`;
    params.push(term, term, term);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const nowIso = new Date().toISOString();

  const rows = db.all(
    `SELECT e.*,
            v.name AS venue_name,
            v.address AS venue_address,
            (SELECT MIN(COALESCE(esp.price, vs.default_price))
             FROM venue_sections vs
             LEFT JOIN event_section_pricing esp ON esp.section_id = vs.id AND esp.event_id = e.id
             WHERE vs.venue_id = e.venue_id) AS min_price,
            (SELECT MAX(COALESCE(esp.price, vs.default_price))
             FROM venue_sections vs
             LEFT JOIN event_section_pricing esp ON esp.section_id = vs.id AND esp.event_id = e.id
             WHERE vs.venue_id = e.venue_id) AS max_price,
            (SELECT COUNT(*) FROM venue_seats s
             LEFT JOIN event_seat_overrides eso ON eso.seat_id = s.id AND eso.event_id = e.id
             WHERE s.venue_id = e.venue_id AND COALESCE(eso.is_blocked, s.is_blocked) = 0) AS sellable_seats,
            (SELECT COUNT(*) FROM tickets t
             WHERE t.event_id = e.id AND t.status != 'REFUNDED') AS sold_seats,
            (SELECT COUNT(*) FROM seat_holds h
             WHERE h.event_id = e.id AND h.expires_at > ?) AS held_seats
     FROM events e
     JOIN venues v ON v.id = e.venue_id
     ${whereClause}
     ORDER BY e.starts_at ASC`,
    [nowIso, ...params]
  );

  const events = rows.map((r) => ({
    ...r,
    waiting_room_enabled: Boolean(r.waiting_room_enabled),
    available_seats: Math.max(0, (r.sellable_seats || 0) - (r.sold_seats || 0) - (r.held_seats || 0)),
  }));

  res.json({ events });
});

router.get('/:id', (req, res, next) => {
  try {
    releaseExpiredHolds(db);
    const nowIso = new Date().toISOString();
    const seatMap = getEventSeatMapData(db, req.params.id, req.actor.userId, nowIso);
    if (!seatMap) {
      throw new AppError(404, 'EVENT_NOT_FOUND', 'Event not found.');
    }

    const queue = getQueueStatus(req.params.id, req.actor);
    const heldSeats = seatMap.seats.filter((s) => s.held_by_me);
    const orphanSeats =
      heldSeats.length > 0 ? detectOrphanSeats(seatMap.seats, new Set(heldSeats.map((s) => s.id))) : [];
    const expiresAt = heldSeats.length > 0 ? heldSeats[0].hold_expires_at : null;

    res.json({
      event: {
        ...seatMap.event,
        waiting_room_enabled: Boolean(seatMap.event.waiting_room_enabled),
      },
      sections: seatMap.sections,
      seats: seatMap.seats,
      user_purchased_count: seatMap.user_purchased_count,
      hold: {
        held_seat_ids: heldSeats.map((s) => s.id),
        expires_at: expiresAt,
        remaining_seconds: expiresAt
          ? Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000))
          : 0,
        orphan_seats: orphanSeats,
      },
      waiting_room: queue,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
