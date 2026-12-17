/**
 * Pure domain helpers for seat availability, orphan seat detection, and max-ticket limits.
 */

/**
 * Detects isolated single available seats left between selected seats and sold/held seats
 * (or between two selected seats) within the same row segment.
 *
 * @param {Array<{id: string, section_id: string, row_label: string, seat_number: number, label: string, status: string}>} seats
 * @param {Set<string>} selectedSeatIds
 * @returns {Array<{id: string, label: string, section_id: string, row_label: string, seat_number: number}>}
 */
function detectOrphanSeats(seats, selectedSeatIds) {
  const byRow = new Map();
  for (const seat of seats) {
    const key = `${seat.section_id}::${seat.row_label}`;
    if (!byRow.has(key)) byRow.set(key, []);
    byRow.get(key).push(seat);
  }

  const orphans = [];

  for (const rowSeats of byRow.values()) {
    rowSeats.sort((a, b) => a.seat_number - b.seat_number);

    // Split row into contiguous segments separated by BLOCKED seats or missing seat numbers
    const segments = [];
    let current = [];
    for (const seat of rowSeats) {
      if (seat.status === 'BLOCKED') {
        if (current.length > 0) {
          segments.push(current);
          current = [];
        }
        continue;
      }
      if (current.length > 0 && seat.seat_number !== current[current.length - 1].seat_number + 1) {
        segments.push(current);
        current = [];
      }
      current.push(seat);
    }
    if (current.length > 0) segments.push(current);

    for (const segment of segments) {
      const states = segment.map((seat) => {
        if (seat.status === 'SOLD') return 'SOLD';
        if (selectedSeatIds.has(seat.id)) return 'SELECTED';
        if (seat.status === 'HELD_OTHER') return 'HELD_OTHER';
        return 'AVAILABLE';
      });

      let idx = 0;
      while (idx < segment.length) {
        if (states[idx] !== 'AVAILABLE') {
          idx += 1;
          continue;
        }
        let end = idx;
        while (end < segment.length && states[end] === 'AVAILABLE') {
          end += 1;
        }
        const runLength = end - idx;
        if (runLength === 1) {
          const leftState = idx > 0 ? states[idx - 1] : null;
          const rightState = end < segment.length ? states[end] : null;
          const isOccupied = (st) => st === 'SOLD' || st === 'SELECTED' || st === 'HELD_OTHER';
          const touchesSelection = leftState === 'SELECTED' || rightState === 'SELECTED';

          if (isOccupied(leftState) && isOccupied(rightState) && touchesSelection) {
            const orphan = segment[idx];
            orphans.push({
              id: orphan.id,
              label: orphan.label,
              section_id: orphan.section_id,
              row_label: orphan.row_label,
              seat_number: orphan.seat_number,
            });
          }
        }
        idx = end;
      }
    }
  }

  return orphans;
}

/**
 * Computes effective seats for an event given database queries.
 * @param {object} db - { all }
 * @param {string} eventId
 * @param {string} currentUserId
 * @param {string} nowIso
 */
function getEventSeatMapData(db, eventId, currentUserId, nowIso = new Date().toISOString()) {
  const event = db.get(
    `SELECT e.*, v.name AS venue_name, v.address AS venue_address
     FROM events e
     JOIN venues v ON v.id = e.venue_id
     WHERE e.id = ?`,
    [eventId]
  );
  if (!event) return null;

  const sections = db.all(
    `SELECT vs.*,
            COALESCE(esp.category_name, vs.name) AS category_name,
            COALESCE(esp.price, vs.default_price) AS price
     FROM venue_sections vs
     LEFT JOIN event_section_pricing esp
       ON esp.section_id = vs.id AND esp.event_id = ?
     WHERE vs.venue_id = ?
     ORDER BY vs.sort_order ASC, vs.name ASC`,
    [eventId, event.venue_id]
  );

  const rawSeats = db.all(
    `SELECT s.*,
            COALESCE(eso.is_blocked, s.is_blocked) AS effective_blocked,
            COALESCE(eso.is_accessible, s.is_accessible) AS effective_accessible,
            t.id AS ticket_id,
            t.status AS ticket_status,
            h.id AS hold_id,
            h.user_id AS hold_user_id,
            h.expires_at AS hold_expires_at
     FROM venue_seats s
     LEFT JOIN event_seat_overrides eso
       ON eso.seat_id = s.id AND eso.event_id = ?
     LEFT JOIN tickets t
       ON t.seat_id = s.id AND t.event_id = ? AND t.status != 'REFUNDED'
     LEFT JOIN seat_holds h
       ON h.seat_id = s.id AND h.event_id = ? AND h.expires_at > ?
     WHERE s.venue_id = ?
     ORDER BY s.section_id, s.row_label, s.seat_number ASC`,
    [eventId, eventId, eventId, nowIso, event.venue_id]
  );

  const sectionMap = new Map(sections.map((sec) => [sec.id, sec]));

  const seats = rawSeats.map((s) => {
    const sec = sectionMap.get(s.section_id);
    let status = 'AVAILABLE';
    let heldByMe = false;
    let holdExpiresAt = null;

    if (s.effective_blocked) {
      status = 'BLOCKED';
    } else if (s.ticket_id) {
      status = 'SOLD';
    } else if (s.hold_id) {
      heldByMe = s.hold_user_id === currentUserId;
      status = heldByMe ? 'HELD_ME' : 'HELD_OTHER';
      holdExpiresAt = s.hold_expires_at;
    }

    return {
      id: s.id,
      venue_id: s.venue_id,
      section_id: s.section_id,
      section_name: sec ? sec.name : '',
      category_name: sec ? sec.category_name : '',
      price: sec ? sec.price : 0,
      row_label: s.row_label,
      seat_number: s.seat_number,
      label: s.label,
      is_accessible: Boolean(s.effective_accessible),
      is_blocked: Boolean(s.effective_blocked),
      status,
      held_by_me: heldByMe,
      hold_expires_at: holdExpiresAt,
    };
  });

  const existingTicketsCountRow = db.get(
    `SELECT COUNT(*) AS cnt
     FROM tickets t
     JOIN orders o ON o.id = t.order_id
     WHERE t.event_id = ? AND o.user_id = ? AND t.status != 'REFUNDED'`,
    [eventId, currentUserId]
  );

  return {
    event,
    sections,
    seats,
    user_purchased_count: existingTicketsCountRow ? existingTicketsCountRow.cnt : 0,
  };
}

module.exports = {
  detectOrphanSeats,
  getEventSeatMapData,
};
