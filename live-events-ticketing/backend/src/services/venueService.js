const { randomUUID } = require('node:crypto');
const db = require('../db/database');
const { AppError } = require('../middleware/roleContext');

function listVenues() {
  const venues = db.all('SELECT * FROM venues ORDER BY created_at ASC');
  return venues.map((v) => {
    const counts = db.get(
      `SELECT
         (SELECT COUNT(*) FROM venue_sections WHERE venue_id = ?) AS section_count,
         (SELECT COUNT(*) FROM venue_seats WHERE venue_id = ?) AS seat_count,
         (SELECT COUNT(*) FROM venue_seats WHERE venue_id = ? AND is_accessible = 1) AS accessible_count`,
      [v.id, v.id, v.id]
    );
    return {
      ...v,
      section_count: counts?.section_count || 0,
      seat_count: counts?.seat_count || 0,
      accessible_count: counts?.accessible_count || 0,
    };
  });
}

function getVenueDetail(venueId) {
  const venue = db.get('SELECT * FROM venues WHERE id = ?', [venueId]);
  if (!venue) throw new AppError(404, 'VENUE_NOT_FOUND', 'Venue not found.');

  const sections = db.all(
    'SELECT * FROM venue_sections WHERE venue_id = ? ORDER BY sort_order ASC, name ASC',
    [venueId]
  );
  const seats = db.all(
    'SELECT * FROM venue_seats WHERE venue_id = ? ORDER BY section_id, row_label, seat_number ASC',
    [venueId]
  );
  const events = db.all(
    'SELECT id, title, genre, starts_at, status FROM events WHERE venue_id = ? ORDER BY starts_at ASC',
    [venueId]
  );

  const eventPricing = {};
  for (const ev of events) {
    eventPricing[ev.id] = db.all(
      'SELECT section_id, category_name, price FROM event_section_pricing WHERE event_id = ?',
      [ev.id]
    );
  }

  return {
    venue,
    sections,
    seats: seats.map((s) => ({
      ...s,
      is_accessible: Boolean(s.is_accessible),
      is_blocked: Boolean(s.is_blocked),
    })),
    events,
    event_pricing: eventPricing,
  };
}

function createVenue({ name, city, address }) {
  if (!name || !city) {
    throw new AppError(400, 'INVALID_VENUE', 'Venue name and city are required.');
  }
  return db.withTransactionLock((tx) => {
    const id = `ven-${randomUUID().slice(0, 8)}`;
    tx.run(
      `INSERT INTO venues (id, name, city, address, capacity, created_at)
       VALUES (?, ?, ?, ?, 0, ?)`,
      [id, name.trim(), city.trim(), (address || `${city.trim()} Downtown`).trim(), new Date().toISOString()]
    );
    return tx.get('SELECT * FROM venues WHERE id = ?', [id]);
  });
}

function addSectionWithSeats(venueId, payload) {
  const {
    name,
    code,
    color = '#6366f1',
    default_price = 85,
    rows = ['A', 'B', 'C'],
    seats_per_row = 8,
    accessible_labels = [],
    blocked_labels = [],
  } = payload || {};

  if (!name || !code) {
    throw new AppError(400, 'INVALID_SECTION', 'Section name and code are required.');
  }

  const rowList = Array.isArray(rows)
    ? rows.map((r) => String(r).trim().toUpperCase()).filter(Boolean)
    : String(rows)
        .split(',')
        .map((r) => r.trim().toUpperCase())
        .filter(Boolean);

  const perRow = Math.max(1, Math.min(30, Number(seats_per_row) || 8));
  if (rowList.length === 0) {
    throw new AppError(400, 'INVALID_ROWS', 'At least one row label is required.');
  }

  const accessibleSet = new Set((accessible_labels || []).map((x) => String(x).toUpperCase()));
  const blockedSet = new Set((blocked_labels || []).map((x) => String(x).toUpperCase()));

  return db.withTransactionLock((tx) => {
    const venue = tx.get('SELECT * FROM venues WHERE id = ?', [venueId]);
    if (!venue) throw new AppError(404, 'VENUE_NOT_FOUND', 'Venue not found.');

    const maxOrder = tx.get(
      'SELECT COALESCE(MAX(sort_order), 0) AS max_o FROM venue_sections WHERE venue_id = ?',
      [venueId]
    );
    const sectionId = `sec-${randomUUID().slice(0, 8)}`;
    const cleanCode = String(code).trim().toUpperCase().slice(0, 8);

    tx.run(
      `INSERT INTO venue_sections (id, venue_id, name, code, color, sort_order, default_price)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [sectionId, venueId, name.trim(), cleanCode, color, (maxOrder?.max_o || 0) + 1, Number(default_price) || 75]
    );

    for (const rowLabel of rowList) {
      for (let num = 1; num <= perRow; num += 1) {
        const shortLabel = `${rowLabel}${num}`;
        const label = `${cleanCode}-${rowLabel}${num}`;
        const isAccessible = accessibleSet.has(shortLabel) || accessibleSet.has(label) ? 1 : 0;
        const isBlocked = blockedSet.has(shortLabel) || blockedSet.has(label) ? 1 : 0;
        tx.run(
          `INSERT INTO venue_seats (id, venue_id, section_id, row_label, seat_number, label, is_accessible, is_blocked)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            `seat-${randomUUID().slice(0, 10)}`,
            venueId,
            sectionId,
            rowLabel,
            num,
            label,
            isAccessible,
            isBlocked,
          ]
        );
      }
    }

    // Update venue capacity and ensure existing events for this venue get default pricing for the new section
    const capRow = tx.get('SELECT COUNT(*) AS cnt FROM venue_seats WHERE venue_id = ?', [venueId]);
    tx.run('UPDATE venues SET capacity = ? WHERE id = ?', [capRow?.cnt || 0, venueId]);

    const venueEvents = tx.all('SELECT id FROM events WHERE venue_id = ?', [venueId]);
    for (const ev of venueEvents) {
      tx.run(
        `INSERT OR IGNORE INTO event_section_pricing (id, event_id, section_id, category_name, price)
         VALUES (?, ?, ?, ?, ?)`,
        [`esp-${randomUUID().slice(0, 8)}`, ev.id, sectionId, name.trim(), Number(default_price) || 75]
      );
    }

    return getVenueDetail(venueId);
  });
}

function updateSeatProperties(seatId, { is_accessible, is_blocked }) {
  return db.withTransactionLock((tx) => {
    const seat = tx.get('SELECT * FROM venue_seats WHERE id = ?', [seatId]);
    if (!seat) throw new AppError(404, 'SEAT_NOT_FOUND', 'Seat not found.');

    const nextAccessible = is_accessible !== undefined ? (is_accessible ? 1 : 0) : seat.is_accessible;
    const nextBlocked = is_blocked !== undefined ? (is_blocked ? 1 : 0) : seat.is_blocked;

    tx.run('UPDATE venue_seats SET is_accessible = ?, is_blocked = ? WHERE id = ?', [
      nextAccessible,
      nextBlocked,
      seatId,
    ]);

    const updated = tx.get('SELECT * FROM venue_seats WHERE id = ?', [seatId]);
    return {
      ...updated,
      is_accessible: Boolean(updated.is_accessible),
      is_blocked: Boolean(updated.is_blocked),
    };
  });
}

function updateEventSectionPricing(eventId, pricingItems) {
  if (!Array.isArray(pricingItems)) {
    throw new AppError(400, 'INVALID_PRICING', 'pricingItems array is required.');
  }
  return db.withTransactionLock((tx) => {
    const event = tx.get('SELECT * FROM events WHERE id = ?', [eventId]);
    if (!event) throw new AppError(404, 'EVENT_NOT_FOUND', 'Event not found.');

    for (const item of pricingItems) {
      if (!item.section_id || item.price === undefined) continue;
      const price = Math.max(0, Number(item.price));
      const categoryName = String(item.category_name || 'Standard').trim();
      tx.run(
        `INSERT INTO event_section_pricing (id, event_id, section_id, category_name, price)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(event_id, section_id) DO UPDATE SET
           category_name = excluded.category_name,
           price = excluded.price`,
        [`esp-${randomUUID().slice(0, 8)}`, eventId, item.section_id, categoryName, price]
      );
    }

    return tx.all(
      `SELECT esp.*, vs.name AS section_name, vs.code
       FROM event_section_pricing esp
       JOIN venue_sections vs ON vs.id = esp.section_id
       WHERE esp.event_id = ?
       ORDER BY vs.sort_order ASC`,
      [eventId]
    );
  });
}

module.exports = {
  listVenues,
  getVenueDetail,
  createVenue,
  addSectionWithSeats,
  updateSeatProperties,
  updateEventSectionPricing,
};
