const test = require('node:test');
const assert = require('node:assert/strict');
const db = require('../src/db/database');
const { seedData } = require('../src/db/seed');
const { detectOrphanSeats, getEventSeatMapData } = require('../src/services/seatRules');
const holdService = require('../src/services/holdService');
const checkoutService = require('../src/services/checkoutService');
const ticketService = require('../src/services/ticketService');
const gateService = require('../src/services/gateService');
const waitingRoomService = require('../src/services/waitingRoomService');
const organizerService = require('../src/services/organizerService');

const buyerAlex = {
  role: 'BUYER',
  userId: 'buyer-alex',
  userName: 'Alex Rivera',
  userEmail: 'alex@example.com',
};

const buyerPriya = {
  role: 'BUYER',
  userId: 'buyer-priya',
  userName: 'Priya Nair',
  userEmail: 'priya@example.com',
};

test.beforeEach(async () => {
  await db.initDatabase({ memory: true });
  seedData({ reset: true });
});

test('Orphan seat rule detects single isolated seat between selected and sold', () => {
  // evt-comedy-gala has ORC-A2 and ORC-A5 pre-sold.
  // Selecting ORC-A4 leaves ORC-A3 isolated between ORC-A2 (SOLD) and ORC-A4 (SELECTED).
  const map = getEventSeatMapData(db, 'evt-comedy-gala', buyerAlex.userId);
  const a4 = map.seats.find((s) => s.label === 'ORC-A4');
  const a3 = map.seats.find((s) => s.label === 'ORC-A3');

  const orphansSingle = detectOrphanSeats(map.seats, new Set([a4.id]));
  assert.equal(orphansSingle.length, 1);
  assert.equal(orphansSingle[0].label, 'ORC-A3');

  // Selecting both ORC-A3 and ORC-A4 leaves zero orphan seats
  const orphansPair = detectOrphanSeats(map.seats, new Set([a3.id, a4.id]));
  assert.equal(orphansPair.length, 0);
});

test('Hold expiry releases seats and concurrent checkout locking prevents double booking', async () => {
  const map = getEventSeatMapData(db, 'evt-neon-tour', buyerAlex.userId);
  const seatB1 = map.seats.find((s) => s.label === 'VIP-B1');
  const seatB2 = map.seats.find((s) => s.label === 'VIP-B2');

  // Alex holds B1 and B2
  const hold = await holdService.setUserHolds('evt-neon-tour', buyerAlex, [seatB1.id, seatB2.id]);
  assert.equal(hold.held_seats.length, 2);
  assert.ok(hold.remaining_seconds > 400);

  // Priya cannot hold B1 while Alex holds it
  await assert.rejects(
    () => holdService.setUserHolds('evt-neon-tour', buyerPriya, [seatB1.id]),
    (err) => err.code === 'SEAT_HELD_BY_ANOTHER_USER'
  );

  // Simulate expired hold -> releaseExpiredHolds frees seat
  db.run(`UPDATE seat_holds SET expires_at = ? WHERE event_id = ?`, [
    new Date(Date.now() - 1000).toISOString(),
    'evt-neon-tour',
  ]);
  const released = holdService.releaseExpiredHolds(db);
  assert.equal(released, 2);

  // Concurrent checkout race for seatB1: only one succeeds, the other gets 409 conflict
  const results = await Promise.allSettled([
    checkoutService.checkoutOrder(
      { eventId: 'evt-neon-tour', seatIds: [seatB1.id], promoCode: 'MUSIC15' },
      buyerAlex
    ),
    checkoutService.checkoutOrder(
      { eventId: 'evt-neon-tour', seatIds: [seatB1.id] },
      buyerPriya
    ),
  ]);

  const fulfilled = results.filter((r) => r.status === 'fulfilled');
  const rejected = results.filter((r) => r.status === 'rejected');
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.equal(rejected[0].reason.status, 409);
});

test('Accessible seat requires declaration and promo discount calculates properly', async () => {
  const map = getEventSeatMapData(db, 'evt-neon-tour', buyerAlex.userId);
  const accessibleSeat = map.seats.find((s) => s.label === 'VIP-A8');
  assert.equal(accessibleSeat.is_accessible, true);

  await assert.rejects(
    () =>
      checkoutService.checkoutOrder(
        { eventId: 'evt-neon-tour', seatIds: [accessibleSeat.id], accessibilityDeclared: false },
        buyerAlex
      ),
    (err) => err.code === 'ACCESSIBILITY_DECLARATION_REQUIRED'
  );

  const res = await checkoutService.checkoutOrder(
    {
      eventId: 'evt-neon-tour',
      seatIds: [accessibleSeat.id],
      accessibilityDeclared: true,
      promoCode: 'VIP50',
    },
    buyerAlex
  );
  assert.equal(res.order.discount_amount, 50);
  assert.equal(res.tickets.length, 1);
  assert.ok(res.tickets[0].qr_token.startsWith('TKT-'));
});

test('Ticket transfer invalidates old QR, enforces 2h cutoff, and Gate Scanner detects duplicates', async () => {
  const alexTickets = ticketService.listTicketsForOwner(buyerAlex.userEmail);
  assert.ok(alexTickets.length >= 1);
  const ticket = alexTickets[0];
  const oldQr = ticket.qr_token;

  const transferred = await ticketService.transferTicket(
    ticket.id,
    'friend@example.com',
    'Jordan Lee',
    buyerAlex
  );
  assert.notEqual(transferred.ticket.qr_token, oldQr);

  // Old QR is rejected by gate scanner
  const oldScan = await gateService.validateScan({ qrToken: oldQr, gateName: 'Gate A' });
  assert.equal(oldScan.valid, false);
  assert.equal(oldScan.status, 'TRANSFERRED_OLD_QR');

  // New QR passes once, then flags ALREADY_SCANNED on duplicate
  const firstScan = await gateService.validateScan({
    qrToken: transferred.ticket.qr_token,
    gateName: 'Gate A',
  });
  assert.equal(firstScan.valid, true);
  assert.equal(firstScan.status, 'VALID');

  const secondScan = await gateService.validateScan({
    qrToken: transferred.ticket.qr_token,
    gateName: 'Gate B',
  });
  assert.equal(secondScan.valid, false);
  assert.equal(secondScan.status, 'ALREADY_SCANNED');
  assert.equal(secondScan.first_scanned_gate, 'Gate A');

  // Transfer blocked within 2 hours of showtime
  const anotherTicket = alexTickets[1];
  db.run('UPDATE events SET starts_at = ? WHERE id = ?', [
    new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    anotherTicket.event_id,
  ]);
  await assert.rejects(
    () => ticketService.transferTicket(anotherTicket.id, 'late@example.com', 'Late', buyerAlex),
    (err) => err.code === 'TRANSFER_WINDOW_CLOSED'
  );
});

test('Virtual waiting room blocks until admitted and Cancel Event bulk refunds all orders', async () => {
  const map = getEventSeatMapData(db, 'evt-apex-finals', buyerAlex.userId);
  const seat = map.seats.find((s) => s.status === 'AVAILABLE');

  const q = await waitingRoomService.joinQueue('evt-apex-finals', buyerAlex);
  assert.equal(q.status, 'WAITING');
  assert.equal(q.position, 4); // 3 seeded waiting fans ahead

  await assert.rejects(
    () => holdService.setUserHolds('evt-apex-finals', buyerAlex, [seat.id]),
    (err) => err.code === 'QUEUE_NOT_ADMITTED'
  );

  // Admit all 4 waiting entries
  await waitingRoomService.admitNextInQueue('evt-apex-finals', 4);
  const hold = await holdService.setUserHolds('evt-apex-finals', buyerAlex, [seat.id]);
  assert.equal(hold.held_seats.length, 1);

  // Cancel & bulk refund evt-neon-tour
  const cancelRes = await organizerService.cancelEventAndBulkRefund('evt-neon-tour');
  assert.equal(cancelRes.event_status, 'CANCELLED');
  assert.ok(cancelRes.refunded_orders_count >= 2);
  assert.ok(cancelRes.total_refunded_amount > 0);
});
