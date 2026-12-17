const { randomUUID } = require('node:crypto');
const db = require('../db/database');
const { AppError } = require('../middleware/roleContext');

function processSingleScan(tx, { qrToken, gateName = 'Gate A - Main', eventId = null, scannedAt = null, syncedFromOffline = false }) {
  const token = String(qrToken || '').trim();
  const gate = String(gateName || 'Gate A - Main').trim();
  const effectiveScannedAt = scannedAt || new Date().toISOString();

  if (!token) {
    throw new AppError(400, 'MISSING_QR_TOKEN', 'QR token is required.');
  }

  const ticket = tx.get(
    `SELECT t.*, e.title AS event_title, e.starts_at AS event_starts_at, e.status AS event_status
     FROM tickets t
     JOIN events e ON e.id = t.event_id
     WHERE t.qr_token = ?`,
    [token]
  );

  if (!ticket) {
    const oldTransfer = tx.get(
      `SELECT tt.*, t.seat_label, t.event_id
       FROM ticket_transfers tt
       JOIN tickets t ON t.id = tt.ticket_id
       WHERE tt.old_qr_token = ?`,
      [token]
    );
    const logEventId = eventId || (oldTransfer ? oldTransfer.event_id : 'unknown');
    if (oldTransfer) {
      tx.run(
        `INSERT INTO gate_scans (id, event_id, ticket_id, qr_token, gate_name, result, scanned_at, synced_from_offline)
         VALUES (?, ?, ?, ?, ?, 'TRANSFERRED_OLD_QR', ?, ?)`,
        [randomUUID(), logEventId, oldTransfer.ticket_id, token, gate, effectiveScannedAt, syncedFromOffline ? 1 : 0]
      );
      return {
        valid: false,
        status: 'TRANSFERRED_OLD_QR',
        message: `Invalidated QR code: ticket for ${oldTransfer.seat_label} was transferred to ${oldTransfer.to_email}.`,
        qr_token: token,
        gate_name: gate,
        scanned_at: effectiveScannedAt,
      };
    }

    tx.run(
      `INSERT INTO gate_scans (id, event_id, ticket_id, qr_token, gate_name, result, scanned_at, synced_from_offline)
       VALUES (?, ?, NULL, ?, ?, 'INVALID', ?, ?)`,
      [randomUUID(), logEventId, token, gate, effectiveScannedAt, syncedFromOffline ? 1 : 0]
    );
    return {
      valid: false,
      status: 'INVALID',
      message: 'Unrecognized QR code. Ticket does not exist.',
      qr_token: token,
      gate_name: gate,
      scanned_at: effectiveScannedAt,
    };
  }

  if (eventId && ticket.event_id !== eventId) {
    tx.run(
      `INSERT INTO gate_scans (id, event_id, ticket_id, qr_token, gate_name, result, scanned_at, synced_from_offline)
       VALUES (?, ?, ?, ?, ?, 'WRONG_EVENT', ?, ?)`,
      [randomUUID(), eventId, ticket.id, token, gate, effectiveScannedAt, syncedFromOffline ? 1 : 0]
    );
    return {
      valid: false,
      status: 'WRONG_EVENT',
      message: `Ticket belongs to "${ticket.event_title}", not the selected event.`,
      qr_token: token,
      gate_name: gate,
      scanned_at: effectiveScannedAt,
      ticket,
    };
  }

  if (ticket.status === 'REFUNDED' || ticket.event_status === 'CANCELLED') {
    tx.run(
      `INSERT INTO gate_scans (id, event_id, ticket_id, qr_token, gate_name, result, scanned_at, synced_from_offline)
       VALUES (?, ?, ?, ?, ?, 'REFUNDED', ?, ?)`,
      [randomUUID(), ticket.event_id, ticket.id, token, gate, effectiveScannedAt, syncedFromOffline ? 1 : 0]
    );
    return {
      valid: false,
      status: 'REFUNDED',
      message: 'Ticket has been refunded / event cancelled and is void.',
      qr_token: token,
      gate_name: gate,
      scanned_at: effectiveScannedAt,
      ticket,
    };
  }

  if (ticket.status === 'USED') {
    tx.run(
      `INSERT INTO gate_scans (id, event_id, ticket_id, qr_token, gate_name, result, scanned_at, synced_from_offline)
       VALUES (?, ?, ?, ?, ?, 'ALREADY_SCANNED', ?, ?)`,
      [randomUUID(), ticket.event_id, ticket.id, token, gate, effectiveScannedAt, syncedFromOffline ? 1 : 0]
    );
    return {
      valid: false,
      status: 'ALREADY_SCANNED',
      message: 'Already Scanned',
      first_scanned_at: ticket.scanned_at,
      first_scanned_gate: ticket.scanned_gate,
      qr_token: token,
      gate_name: gate,
      scanned_at: effectiveScannedAt,
      ticket,
    };
  }

  // Mark VALID ticket as USED
  tx.run(
    `UPDATE tickets SET status = 'USED', scanned_at = ?, scanned_gate = ? WHERE id = ?`,
    [effectiveScannedAt, gate, ticket.id]
  );

  tx.run(
    `INSERT INTO gate_scans (id, event_id, ticket_id, qr_token, gate_name, result, scanned_at, synced_from_offline)
     VALUES (?, ?, ?, ?, ?, 'VALID', ?, ?)`,
    [randomUUID(), ticket.event_id, ticket.id, token, gate, effectiveScannedAt, syncedFromOffline ? 1 : 0]
  );

  const updated = tx.get('SELECT * FROM tickets WHERE id = ?', [ticket.id]);
  return {
    valid: true,
    status: 'VALID',
    message: `Entry Approved — ${ticket.seat_label} marked as Used`,
    qr_token: token,
    gate_name: gate,
    scanned_at: effectiveScannedAt,
    ticket: {
      ...updated,
      event_title: ticket.event_title,
    },
  };
}

function validateScan(payload) {
  return db.withTransactionLock((tx) => processSingleScan(tx, payload));
}

function getEventManifest(eventId) {
  const event = db.get(
    `SELECT e.*, v.name AS venue_name
     FROM events e
     JOIN venues v ON v.id = e.venue_id
     WHERE e.id = ?`,
    [eventId]
  );
  if (!event) throw new AppError(404, 'EVENT_NOT_FOUND', 'Event not found.');

  const tickets = db.all(
    `SELECT id, event_id, seat_label, section_name, category_name, owner_name, owner_email,
            qr_token, qr_version, status, scanned_at, scanned_gate, is_accessible
     FROM tickets
     WHERE event_id = ?`,
    [eventId]
  );

  const invalidatedTokens = db.all(
    `SELECT tt.old_qr_token, tt.to_email, tt.transferred_at, t.seat_label
     FROM ticket_transfers tt
     JOIN tickets t ON t.id = tt.ticket_id
     WHERE t.event_id = ?`,
    [eventId]
  );

  return {
    event,
    generated_at: new Date().toISOString(),
    tickets,
    invalidated_tokens: invalidatedTokens,
  };
}

function syncOfflineScans(scans) {
  if (!Array.isArray(scans)) {
    throw new AppError(400, 'INVALID_SCANS_PAYLOAD', 'scans array is required.');
  }

  return db.withTransactionLock((tx) => {
    const results = [];
    for (const scan of scans) {
      const outcome = processSingleScan(tx, {
        qrToken: scan.qrToken || scan.qr_token,
        gateName: scan.gateName || scan.gate_name || 'Offline Gate',
        eventId: scan.eventId || scan.event_id || null,
        scannedAt: scan.scannedAt || scan.scanned_at || new Date().toISOString(),
        syncedFromOffline: true,
      });
      results.push({
        client_scan_id: scan.clientScanId || scan.id || null,
        ...outcome,
      });
    }
    return {
      synced_count: results.length,
      approved_count: results.filter((r) => r.status === 'VALID').length,
      conflict_count: results.filter((r) => !r.valid).length,
      results,
    };
  });
}

function listRecentScans(eventId = null) {
  if (eventId) {
    return db.all(
      `SELECT gs.*, t.seat_label, t.owner_name
       FROM gate_scans gs
       LEFT JOIN tickets t ON t.id = gs.ticket_id
       WHERE gs.event_id = ?
       ORDER BY gs.scanned_at DESC
       LIMIT 50`,
      [eventId]
    );
  }
  return db.all(
    `SELECT gs.*, t.seat_label, t.owner_name
     FROM gate_scans gs
     LEFT JOIN tickets t ON t.id = gs.ticket_id
     ORDER BY gs.scanned_at DESC
     LIMIT 50`
  );
}

module.exports = {
  validateScan,
  getEventManifest,
  syncOfflineScans,
  listRecentScans,
};
