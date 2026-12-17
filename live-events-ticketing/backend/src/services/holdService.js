const { randomUUID } = require('node:crypto');
const db = require('../db/database');
const { AppError } = require('../middleware/roleContext');
const { detectOrphanSeats, getEventSeatMapData } = require('./seatRules');
const { requireAdmittedIfEnabled } = require('./waitingRoomService');

function releaseExpiredHolds(tx = db) {
  const nowIso = new Date().toISOString();
  const res = tx.run('DELETE FROM seat_holds WHERE expires_at <= ?', [nowIso]);
  return res.changes || 0;
}

/**
 * Replaces or updates the user's active held seats for an event.
 * Starts/refreshes an 8-minute (480s) countdown hold for the selected seats.
 * Optionally enforces strictOrphan check immediately (used by checkout or strict hold calls),
 * and always returns any live orphanSeatWarnings so the UI can highlight isolated seats.
 */
function setUserHolds(eventId, actor, seatIds, options = {}) {
  const uniqueSeatIds = Array.from(new Set(Array.isArray(seatIds) ? seatIds : []));
  const strictOrphan = Boolean(options.strictOrphan);

  return db.withTransactionLock((tx) => {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    // Always clean expired holds atomically first
    tx.run('DELETE FROM seat_holds WHERE expires_at <= ?', [nowIso]);

    const seatMap = getEventSeatMapData(tx, eventId, actor.userId, nowIso);
    if (!seatMap) {
      throw new AppError(404, 'EVENT_NOT_FOUND', 'Event not found.');
    }
    const { event, seats, user_purchased_count: purchasedCount } = seatMap;

    if (event.status !== 'UPCOMING') {
      throw new AppError(400, 'EVENT_NOT_ACTIVE', `Event is ${event.status} and not open for seat holds.`);
    }

    requireAdmittedIfEnabled(tx, event, actor.userId);

    // If clearing all holds
    if (uniqueSeatIds.length === 0) {
      tx.run('DELETE FROM seat_holds WHERE event_id = ? AND user_id = ?', [eventId, actor.userId]);
      return {
        held_seats: [],
        expires_at: null,
        remaining_seconds: 0,
        orphan_seats: [],
        max_tickets_per_user: event.max_tickets_per_user,
        user_purchased_count: purchasedCount,
      };
    }

    const totalAfterHold = purchasedCount + uniqueSeatIds.length;
    if (totalAfterHold > event.max_tickets_per_user) {
      throw new AppError(
        400,
        'MAX_TICKETS_EXCEEDED',
        `Ticket limit exceeded: maximum ${event.max_tickets_per_user} tickets per user for this event (you already own ${purchasedCount}).`,
        { max_tickets_per_user: event.max_tickets_per_user, already_owned: purchasedCount }
      );
    }

    const seatById = new Map(seats.map((s) => [s.id, s]));
    const targetSeats = [];
    for (const sid of uniqueSeatIds) {
      const seat = seatById.get(sid);
      if (!seat) {
        throw new AppError(404, 'SEAT_NOT_FOUND', `Seat ${sid} does not belong to this event's venue.`);
      }
      if (seat.status === 'BLOCKED') {
        throw new AppError(409, 'SEAT_BLOCKED', `Seat ${seat.label} is blocked and unavailable.`);
      }
      if (seat.status === 'SOLD') {
        throw new AppError(409, 'SEAT_ALREADY_SOLD', `Seat ${seat.label} has already been sold.`);
      }
      if (seat.status === 'HELD_OTHER') {
        throw new AppError(
          409,
          'SEAT_HELD_BY_ANOTHER_USER',
          `Seat ${seat.label} is currently held by another buyer.`
        );
      }
      targetSeats.push(seat);
    }

    const selectedSet = new Set(uniqueSeatIds);
    const orphanSeats = detectOrphanSeats(seats, selectedSet);
    if (strictOrphan && orphanSeats.length > 0) {
      throw new AppError(
        422,
        'ORPHAN_SEAT_VIOLATION',
        `Orphan Seat Rule violation: cannot leave isolated seat(s) ${orphanSeats.map((o) => o.label).join(', ')} between selected and sold seats.`,
        { orphan_seats: orphanSeats }
      );
    }

    // Preserve existing earliest hold expiry if adding/updating seats in the same active hold session,
    // or start fresh 8-minute hold when user had no active holds.
    const existingUserHold = tx.get(
      'SELECT MIN(expires_at) AS min_exp FROM seat_holds WHERE event_id = ? AND user_id = ? AND expires_at > ?',
      [eventId, actor.userId, nowIso]
    );
    const durationSec = Number(event.hold_duration_seconds) || 480;
    const expiresAt =
      existingUserHold && existingUserHold.min_exp
        ? existingUserHold.min_exp
        : new Date(nowMs + durationSec * 1000).toISOString();

    tx.run('DELETE FROM seat_holds WHERE event_id = ? AND user_id = ?', [eventId, actor.userId]);
    for (const sid of uniqueSeatIds) {
      tx.run(
        `INSERT INTO seat_holds (id, event_id, seat_id, user_id, user_email, created_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [randomUUID(), eventId, sid, actor.userId, actor.userEmail, nowIso, expiresAt]
      );
    }

    const remainingSeconds = Math.max(0, Math.floor((new Date(expiresAt).getTime() - nowMs) / 1000));
    return {
      held_seats: targetSeats.map((s) => ({
        ...s,
        status: 'HELD_ME',
        held_by_me: true,
        hold_expires_at: expiresAt,
      })),
      expires_at: expiresAt,
      remaining_seconds: remainingSeconds,
      orphan_seats: orphanSeats,
      max_tickets_per_user: event.max_tickets_per_user,
      user_purchased_count: purchasedCount,
    };
  });
}

function releaseUserHolds(eventId, userId) {
  return db.withTransactionLock((tx) => {
    const res = tx.run('DELETE FROM seat_holds WHERE event_id = ? AND user_id = ?', [eventId, userId]);
    return { released: res.changes || 0 };
  });
}

function getUserHolds(eventId, actor) {
  const nowIso = new Date().toISOString();
  releaseExpiredHolds(db);
  const seatMap = getEventSeatMapData(db, eventId, actor.userId, nowIso);
  if (!seatMap) throw new AppError(404, 'EVENT_NOT_FOUND', 'Event not found.');

  const heldSeats = seatMap.seats.filter((s) => s.held_by_me);
  const selectedSet = new Set(heldSeats.map((s) => s.id));
  const orphanSeats = heldSeats.length > 0 ? detectOrphanSeats(seatMap.seats, selectedSet) : [];
  const expiresAt = heldSeats.length > 0 ? heldSeats[0].hold_expires_at : null;
  const remainingSeconds = expiresAt
    ? Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000))
    : 0;

  return {
    held_seats: heldSeats,
    expires_at: expiresAt,
    remaining_seconds: remainingSeconds,
    orphan_seats: orphanSeats,
    max_tickets_per_user: seatMap.event.max_tickets_per_user,
    user_purchased_count: seatMap.user_purchased_count,
  };
}

module.exports = {
  releaseExpiredHolds,
  setUserHolds,
  releaseUserHolds,
  getUserHolds,
};
