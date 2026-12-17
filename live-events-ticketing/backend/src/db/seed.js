const db = require('./database');
const { generateQrToken } = require('../services/checkoutService');

function addDaysIso(daysFromNow, hourUtc = 20) {
  const d = new Date(Date.now() + daysFromNow * 24 * 60 * 60 * 1000);
  d.setUTCHours(hourUtc, 0, 0, 0);
  return d.toISOString();
}

function seedData({ reset = false } = {}) {
  const existingVenues = db.get('SELECT COUNT(*) AS cnt FROM venues');
  if (!reset && existingVenues && existingVenues.cnt > 0) {
    return { seeded: false, message: 'Database already populated.' };
  }

  db.transaction((tx) => {
    if (reset) {
      tx.run('DELETE FROM gate_scans');
      tx.run('DELETE FROM ticket_transfers');
      tx.run('DELETE FROM tickets');
      tx.run('DELETE FROM orders');
      tx.run('DELETE FROM seat_holds');
      tx.run('DELETE FROM waiting_room_entries');
      tx.run('DELETE FROM event_seat_overrides');
      tx.run('DELETE FROM event_section_pricing');
      tx.run('DELETE FROM events');
      tx.run('DELETE FROM venue_seats');
      tx.run('DELETE FROM venue_sections');
      tx.run('DELETE FROM venues');
      tx.run('DELETE FROM promo_codes');
    }

    const nowIso = new Date().toISOString();

    // 1. Two Sample Venues
    const venues = [
      {
        id: 'ven-chicago-arena',
        name: 'Grand Horizon Arena',
        city: 'Chicago',
        address: '450 W Madison St, Chicago, IL',
      },
      {
        id: 'ven-austin-theater',
        name: 'Velvet Echo Theater',
        city: 'Austin',
        address: '812 Congress Ave, Austin, TX',
      },
    ];

    for (const v of venues) {
      tx.run(
        `INSERT INTO venues (id, name, city, address, capacity, created_at)
         VALUES (?, ?, ?, ?, 0, ?)`,
        [v.id, v.name, v.city, v.address, nowIso]
      );
    }

    // 2. Sections & Seats
    const sectionSpecs = [
      // Venue 1: Grand Horizon Arena
      {
        id: 'sec-chi-vip',
        venue_id: 'ven-chicago-arena',
        name: 'VIP Floor',
        code: 'VIP',
        color: '#8b5cf6',
        sort_order: 1,
        default_price: 165,
        rows: ['A', 'B'],
        seatsPerRow: 8,
        accessible: new Set(['A1', 'A8']),
        blocked: new Set([]),
      },
      {
        id: 'sec-chi-lower',
        venue_id: 'ven-chicago-arena',
        name: 'Lower Bowl',
        code: 'LB',
        color: '#0ea5e9',
        sort_order: 2,
        default_price: 95,
        rows: ['A', 'B', 'C'],
        seatsPerRow: 10,
        accessible: new Set(['A1', 'A10']),
        blocked: new Set(['C5', 'C6']),
      },
      {
        id: 'sec-chi-upper',
        venue_id: 'ven-chicago-arena',
        name: 'Upper Terrace',
        code: 'UT',
        color: '#10b981',
        sort_order: 3,
        default_price: 55,
        rows: ['A', 'B'],
        seatsPerRow: 10,
        accessible: new Set(['B1']),
        blocked: new Set([]),
      },
      // Venue 2: Velvet Echo Theater
      {
        id: 'sec-aus-orch',
        venue_id: 'ven-austin-theater',
        name: 'Orchestra',
        code: 'ORC',
        color: '#f59e0b',
        sort_order: 1,
        default_price: 85,
        rows: ['A', 'B', 'C'],
        seatsPerRow: 8,
        accessible: new Set(['A1', 'A8']),
        blocked: new Set(['C4']),
      },
      {
        id: 'sec-aus-mezz',
        venue_id: 'ven-austin-theater',
        name: 'Mezzanine',
        code: 'MEZ',
        color: '#ec4899',
        sort_order: 2,
        default_price: 49,
        rows: ['A', 'B'],
        seatsPerRow: 8,
        accessible: new Set(['B1']),
        blocked: new Set([]),
      },
    ];

    const seatLookup = new Map();
    const venueSeatCounts = new Map();

    for (const sec of sectionSpecs) {
      tx.run(
        `INSERT INTO venue_sections (id, venue_id, name, code, color, sort_order, default_price)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [sec.id, sec.venue_id, sec.name, sec.code, sec.color, sec.sort_order, sec.default_price]
      );

      for (const rowLabel of sec.rows) {
        for (let num = 1; num <= sec.seatsPerRow; num += 1) {
          const short = `${rowLabel}${num}`;
          const label = `${sec.code}-${short}`;
          const seatId = `seat-${sec.id}-${short.toLowerCase()}`;
          const isAccessible = sec.accessible.has(short) ? 1 : 0;
          const isBlocked = sec.blocked.has(short) ? 1 : 0;

          tx.run(
            `INSERT INTO venue_seats (
              id, venue_id, section_id, row_label, seat_number, label, is_accessible, is_blocked
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [seatId, sec.venue_id, sec.id, rowLabel, num, label, isAccessible, isBlocked]
          );

          seatLookup.set(`${sec.venue_id}:${label}`, {
            id: seatId,
            section_name: sec.name,
            label,
            is_accessible: isAccessible,
          });
          venueSeatCounts.set(sec.venue_id, (venueSeatCounts.get(sec.venue_id) || 0) + 1);
        }
      }
    }

    for (const [vid, cap] of venueSeatCounts.entries()) {
      tx.run('UPDATE venues SET capacity = ? WHERE id = ?', [cap, vid]);
    }

    // 3. Three Upcoming Events
    const events = [
      {
        id: 'evt-neon-tour',
        venue_id: 'ven-chicago-arena',
        title: 'Neon Horizon World Tour',
        genre: 'Concert',
        city: 'Chicago',
        description:
          'An immersive audiovisual synth-pop concert featuring 360-degree stage lighting, live strings, and full arena acoustics.',
        starts_at: addDaysIso(5, 19),
        waiting_room_enabled: 0,
        max_tickets_per_user: 6,
        pricing: [
          { section_id: 'sec-chi-vip', category_name: 'VIP Floor', price: 180 },
          { section_id: 'sec-chi-lower', category_name: 'Lower Bowl', price: 98 },
          { section_id: 'sec-chi-upper', category_name: 'Upper Terrace', price: 58 },
        ],
      },
      {
        id: 'evt-comedy-gala',
        venue_id: 'ven-austin-theater',
        title: 'Midnight Mic Comedy Gala',
        genre: 'Comedy',
        city: 'Austin',
        description:
          'Three headlining stand-up comics live on one stage for an unscripted evening of sharp storytelling and crowd work.',
        starts_at: addDaysIso(9, 21),
        waiting_room_enabled: 0,
        max_tickets_per_user: 4,
        pricing: [
          { section_id: 'sec-aus-orch', category_name: 'Orchestra Front', price: 89 },
          { section_id: 'sec-aus-mezz', category_name: 'Mezzanine', price: 49 },
        ],
      },
      {
        id: 'evt-apex-finals',
        venue_id: 'ven-chicago-arena',
        title: 'Apex Pro Hoops Finals',
        genre: 'Sports',
        city: 'Chicago',
        description:
          'High-stakes championship basketball showdown. High-demand virtual waiting room is active to ensure fair seat access.',
        starts_at: addDaysIso(14, 18),
        waiting_room_enabled: 1,
        max_tickets_per_user: 4,
        pricing: [
          { section_id: 'sec-chi-vip', category_name: 'Courtside VIP', price: 240 },
          { section_id: 'sec-chi-lower', category_name: 'Lower Bowl', price: 120 },
          { section_id: 'sec-chi-upper', category_name: 'Upper Terrace', price: 65 },
        ],
      },
    ];

    for (const ev of events) {
      tx.run(
        `INSERT INTO events (
          id, venue_id, title, genre, city, description, starts_at, status,
          waiting_room_enabled, max_tickets_per_user, hold_duration_seconds, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'UPCOMING', ?, ?, 480, ?)`,
        [
          ev.id,
          ev.venue_id,
          ev.title,
          ev.genre,
          ev.city,
          ev.description,
          ev.starts_at,
          ev.waiting_room_enabled,
          ev.max_tickets_per_user,
          nowIso,
        ]
      );

      for (const p of ev.pricing) {
        tx.run(
          `INSERT INTO event_section_pricing (id, event_id, section_id, category_name, price)
           VALUES (?, ?, ?, ?, ?)`,
          [`esp-${ev.id}-${p.section_id}`, ev.id, p.section_id, p.category_name, p.price]
        );
      }
    }

    // 4. Sample Promo Codes
    const promos = [
      { code: 'MUSIC15', discount_type: 'PERCENT', discount_value: 15, min_subtotal: 50, max_uses: 200 },
      { code: 'WELCOME20', discount_type: 'FLAT', discount_value: 20, min_subtotal: 40, max_uses: 200 },
      { code: 'VIP50', discount_type: 'FLAT', discount_value: 50, min_subtotal: 150, max_uses: 100 },
    ];
    for (const pr of promos) {
      tx.run(
        `INSERT INTO promo_codes (code, discount_type, discount_value, min_subtotal, max_uses, used_count, is_active)
         VALUES (?, ?, ?, ?, ?, 0, 1)`,
        [pr.code, pr.discount_type, pr.discount_value, pr.min_subtotal, pr.max_uses]
      );
    }

    // 5. Seed initial orders/tickets so My Tickets, Gate Scanner, and Orphan Seat Rule work right away
    const seedPurchases = [
      {
        orderId: 'ord-seed-001',
        eventId: 'evt-neon-tour',
        venueId: 'ven-chicago-arena',
        userId: 'buyer-alex',
        userName: 'Alex Rivera',
        userEmail: 'alex@example.com',
        seats: [
          { label: 'VIP-A3', category: 'VIP Floor', price: 180 },
          { label: 'VIP-A4', category: 'VIP Floor', price: 180 },
        ],
      },
      {
        orderId: 'ord-seed-002',
        eventId: 'evt-neon-tour',
        venueId: 'ven-chicago-arena',
        userId: 'buyer-priya',
        userName: 'Priya Nair',
        userEmail: 'priya@example.com',
        seats: [{ label: 'LB-A4', category: 'Lower Bowl', price: 98 }],
      },
      {
        orderId: 'ord-seed-003',
        eventId: 'evt-comedy-gala',
        venueId: 'ven-austin-theater',
        userId: 'buyer-priya',
        userName: 'Priya Nair',
        userEmail: 'priya@example.com',
        seats: [
          { label: 'ORC-A2', category: 'Orchestra Front', price: 89 },
          { label: 'ORC-A5', category: 'Orchestra Front', price: 89 },
        ],
      },
    ];

    for (const sp of seedPurchases) {
      const subtotal = sp.seats.reduce((s, item) => s + item.price, 0);
      const serviceFee = Math.round(subtotal * 0.08 * 100) / 100;
      const total = Math.round((subtotal + serviceFee) * 100) / 100;
      tx.run(
        `INSERT INTO orders (
          id, event_id, user_id, user_name, user_email,
          subtotal, service_fee, discount_amount, total_amount,
          accessibility_declared, payment_status, payment_reference, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, 0, 'PAID', ?, ?)`,
        [
          sp.orderId,
          sp.eventId,
          sp.userId,
          sp.userName,
          sp.userEmail,
          subtotal,
          serviceFee,
          total,
          `PAY-SEED-${sp.orderId.slice(-3).toUpperCase()}`,
          nowIso,
        ]
      );

      for (let i = 0; i < sp.seats.length; i += 1) {
        const sSpec = sp.seats[i];
        const seatMeta = seatLookup.get(`${sp.venueId}:${sSpec.label}`);
        const ticketId = `tkt-${sp.orderId.slice(-3)}-${i + 1}`;
        const qrToken = generateQrToken(ticketId, sp.eventId, seatMeta.id, 1);
        tx.run(
          `INSERT INTO tickets (
            id, order_id, event_id, seat_id, section_name, category_name, seat_label,
            price, is_accessible, owner_email, owner_name, qr_token, qr_version, status, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'VALID', ?)`,
          [
            ticketId,
            sp.orderId,
            sp.eventId,
            seatMeta.id,
            seatMeta.section_name,
            sSpec.category,
            seatMeta.label,
            sSpec.price,
            seatMeta.is_accessible,
            sp.userEmail,
            sp.userName,
            qrToken,
            nowIso,
          ]
        );
      }
    }

    // 6. Seed 3 simulated buyers waiting in Virtual Waiting Room for Apex Pro Hoops Finals
    const queueNames = ['Maya Lin', 'Devon Brooks', 'Sana Kapoor'];
    queueNames.forEach((name, idx) => {
      tx.run(
        `INSERT INTO waiting_room_entries (
          id, event_id, user_id, user_name, status, queue_number, joined_at
        ) VALUES (?, 'evt-apex-finals', ?, ?, 'WAITING', ?, ?)`,
        [`wr-seed-${idx + 1}`, `sim-seed-${idx + 1}`, name, idx + 1, nowIso]
      );
    });
  });

  return { seeded: true, message: 'Seeded 2 venues, 3 upcoming events, promo codes, and sample orders.' };
}

if (require.main === module) {
  require('dotenv').config();
  const reset = process.argv.includes('--reset');
  db.initDatabase({ reset })
    .then(() => {
      const res = seedData({ reset: true });
      console.log(res.message);
      db.closeDatabase();
    })
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}

module.exports = {
  seedData,
};
