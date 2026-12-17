const { randomUUID } = require('node:crypto');
const db = require('../db/database');
const { AppError } = require('../middleware/roleContext');
const { generateQrToken } = require('./checkoutService');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function listTicketsForOwner(ownerEmail) {
  const email = String(ownerEmail || '').trim().toLowerCase();
  const tickets = db.all(
    `SELECT t.*,
            e.title AS event_title,
            e.genre AS event_genre,
            e.starts_at AS event_starts_at,
            e.status AS event_status,
            v.name AS venue_name,
            v.city AS venue_city,
            o.payment_reference,
            o.total_amount AS order_total,
            o.promo_code AS order_promo_code
     FROM tickets t
     JOIN events e ON e.id = t.event_id
     JOIN venues v ON v.id = e.venue_id
     JOIN orders o ON o.id = t.order_id
     WHERE LOWER(t.owner_email) = ?
     ORDER BY t.created_at DESC`,
    [email]
  );

  return tickets.map((t) => {
    const transfers = db.all(
      `SELECT id, from_email, to_email, old_qr_token, transferred_at
       FROM ticket_transfers
       WHERE ticket_id = ?
       ORDER BY transferred_at DESC`,
      [t.id]
    );
    return {
      ...t,
      is_accessible: Boolean(t.is_accessible),
      transfers,
    };
  });
}

function transferTicket(ticketId, recipientEmailRaw, recipientNameRaw, actor) {
  const recipientEmail = String(recipientEmailRaw || '').trim().toLowerCase();
  if (!EMAIL_RE.test(recipientEmail)) {
    throw new AppError(400, 'INVALID_EMAIL', 'Please enter a valid recipient email address.');
  }

  const cutoffHours = Number(process.env.TRANSFER_CUTOFF_HOURS) || 2;

  return db.withTransactionLock((tx) => {
    const ticket = tx.get('SELECT * FROM tickets WHERE id = ?', [ticketId]);
    if (!ticket) {
      throw new AppError(404, 'TICKET_NOT_FOUND', 'Ticket not found.');
    }
    if (
      actor.role !== 'ORGANIZER' &&
      ticket.owner_email.toLowerCase() !== actor.userEmail.toLowerCase()
    ) {
      throw new AppError(403, 'NOT_TICKET_OWNER', 'You can only transfer tickets you currently own.');
    }
    if (ticket.status !== 'VALID') {
      throw new AppError(
        400,
        'TICKET_NOT_TRANSFERABLE',
        `Cannot transfer ticket because its status is ${ticket.status}.`
      );
    }
    if (ticket.owner_email.toLowerCase() === recipientEmail) {
      throw new AppError(
        400,
        'SAME_OWNER_TRANSFER',
        'Recipient email must be different from the current ticket owner.'
      );
    }

    const event = tx.get('SELECT * FROM events WHERE id = ?', [ticket.event_id]);
    if (!event) {
      throw new AppError(404, 'EVENT_NOT_FOUND', 'Event not found.');
    }
    if (event.status !== 'UPCOMING') {
      throw new AppError(400, 'EVENT_CANCELLED', `Transfers are disabled because event is ${event.status}.`);
    }

    const msUntilShow = new Date(event.starts_at).getTime() - Date.now();
    const cutoffMs = cutoffHours * 60 * 60 * 1000;
    if (msUntilShow <= cutoffMs) {
      throw new AppError(
        400,
        'TRANSFER_WINDOW_CLOSED',
        `Ticket transfers are blocked within ${cutoffHours} hours of showtime.`
      );
    }

    const oldQrToken = ticket.qr_token;
    const nextVersion = Number(ticket.qr_version || 1) + 1;
    const newQrToken = generateQrToken(ticket.id, ticket.event_id, ticket.seat_id, nextVersion);
    const recipientName =
      String(recipientNameRaw || recipientEmail.split('@')[0]).trim() || recipientEmail;
    const nowIso = new Date().toISOString();

    tx.run(
      `INSERT INTO ticket_transfers (
        id, ticket_id, from_email, to_email, old_qr_token, new_qr_token, transferred_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [randomUUID(), ticket.id, ticket.owner_email, recipientEmail, oldQrToken, newQrToken, nowIso]
    );

    tx.run(
      `UPDATE tickets
       SET owner_email = ?, owner_name = ?, qr_token = ?, qr_version = ?
       WHERE id = ?`,
      [recipientEmail, recipientName, newQrToken, nextVersion, ticket.id]
    );

    const updated = tx.get('SELECT * FROM tickets WHERE id = ?', [ticket.id]);
    return {
      ticket: updated,
      transfer: {
        from_email: ticket.owner_email,
        to_email: recipientEmail,
        invalidated_qr_token: oldQrToken,
        new_qr_token: newQrToken,
        transferred_at: nowIso,
      },
    };
  });
}

module.exports = {
  listTicketsForOwner,
  transferTicket,
};
