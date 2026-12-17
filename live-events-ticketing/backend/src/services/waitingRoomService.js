const { randomUUID } = require('node:crypto');
const db = require('../db/database');
const { AppError } = require('../middleware/roleContext');

const AUTO_ADMIT_INTERVAL_MS = 6000;

function getQueueStatus(eventId, actor) {
  const event = db.get('SELECT * FROM events WHERE id = ?', [eventId]);
  if (!event) throw new AppError(404, 'EVENT_NOT_FOUND', 'Event not found.');

  if (!event.waiting_room_enabled) {
    return {
      waiting_room_enabled: false,
      status: 'ADMITTED',
      queue_number: 0,
      position: 0,
      ahead_count: 0,
      total_waiting: 0,
      estimated_wait_seconds: 0,
    };
  }

  const entry = db.get(
    'SELECT * FROM waiting_room_entries WHERE event_id = ? AND user_id = ?',
    [eventId, actor.userId]
  );

  const waitingEntries = db.all(
    `SELECT * FROM waiting_room_entries
     WHERE event_id = ? AND status = 'WAITING'
     ORDER BY queue_number ASC`,
    [eventId]
  );

  if (!entry) {
    return {
      waiting_room_enabled: true,
      status: 'NOT_JOINED',
      queue_number: null,
      position: null,
      ahead_count: waitingEntries.length,
      total_waiting: waitingEntries.length,
      estimated_wait_seconds: waitingEntries.length * 6,
    };
  }

  if (entry.status === 'ADMITTED') {
    return {
      waiting_room_enabled: true,
      status: 'ADMITTED',
      queue_number: entry.queue_number,
      position: 0,
      ahead_count: 0,
      total_waiting: waitingEntries.length,
      estimated_wait_seconds: 0,
      admitted_at: entry.admitted_at,
    };
  }

  const index = waitingEntries.findIndex((w) => w.user_id === actor.userId);
  const position = index >= 0 ? index + 1 : 1;
  const aheadCount = Math.max(0, position - 1);

  return {
    waiting_room_enabled: true,
    status: entry.status,
    queue_number: entry.queue_number,
    position,
    ahead_count: aheadCount,
    total_waiting: waitingEntries.length,
    estimated_wait_seconds: position * 6,
    joined_at: entry.joined_at,
  };
}

function joinQueue(eventId, actor) {
  return db.withTransactionLock((tx) => {
    const event = tx.get('SELECT * FROM events WHERE id = ?', [eventId]);
    if (!event) throw new AppError(404, 'EVENT_NOT_FOUND', 'Event not found.');
    if (!event.waiting_room_enabled) {
      return {
        waiting_room_enabled: false,
        status: 'ADMITTED',
        position: 0,
        ahead_count: 0,
        total_waiting: 0,
        estimated_wait_seconds: 0,
      };
    }

    const existing = tx.get(
      'SELECT * FROM waiting_room_entries WHERE event_id = ? AND user_id = ?',
      [eventId, actor.userId]
    );
    if (!existing) {
      const maxRow = tx.get(
        'SELECT COALESCE(MAX(queue_number), 0) AS max_q FROM waiting_room_entries WHERE event_id = ?',
        [eventId]
      );
      const nextNum = (maxRow?.max_q || 0) + 1;
      tx.run(
        `INSERT INTO waiting_room_entries (id, event_id, user_id, user_name, status, queue_number, joined_at)
         VALUES (?, ?, ?, ?, 'WAITING', ?, ?)`,
        [randomUUID(), eventId, actor.userId, actor.userName, nextNum, new Date().toISOString()]
      );
    } else if (existing.status === 'EXPIRED') {
      const maxRow = tx.get(
        'SELECT COALESCE(MAX(queue_number), 0) AS max_q FROM waiting_room_entries WHERE event_id = ?',
        [eventId]
      );
      const nextNum = (maxRow?.max_q || 0) + 1;
      tx.run(
        `UPDATE waiting_room_entries
         SET status = 'WAITING', queue_number = ?, joined_at = ?, admitted_at = NULL
         WHERE id = ?`,
        [nextNum, new Date().toISOString(), existing.id]
      );
    }
  }).then(() => getQueueStatus(eventId, actor));
}

function admitNextInQueue(eventId, count = 1) {
  const limit = Math.max(1, Math.min(50, Number(count) || 1));
  return db.withTransactionLock((tx) => {
    const waiting = tx.all(
      `SELECT id, user_id, user_name, queue_number FROM waiting_room_entries
       WHERE event_id = ? AND status = 'WAITING'
       ORDER BY queue_number ASC
       LIMIT ?`,
      [eventId, limit]
    );
    const nowIso = new Date().toISOString();
    for (const row of waiting) {
      tx.run(
        `UPDATE waiting_room_entries SET status = 'ADMITTED', admitted_at = ? WHERE id = ?`,
        [nowIso, row.id]
      );
    }
    return { admitted_count: waiting.length, admitted: waiting };
  });
}

function simulateTraffic(eventId, count = 3) {
  const num = Math.max(1, Math.min(20, Number(count) || 3));
  return db.withTransactionLock((tx) => {
    const event = tx.get('SELECT * FROM events WHERE id = ?', [eventId]);
    if (!event) throw new AppError(404, 'EVENT_NOT_FOUND', 'Event not found.');
    const maxRow = tx.get(
      'SELECT COALESCE(MAX(queue_number), 0) AS max_q FROM waiting_room_entries WHERE event_id = ?',
      [eventId]
    );
    let nextNum = (maxRow?.max_q || 0) + 1;
    const nowIso = new Date().toISOString();
    const names = ['Maya Lin', 'Devon Brooks', 'Sana Kapoor', 'Liam Carter', 'Noah Patel', 'Zoe Kim'];
    for (let i = 0; i < num; i += 1) {
      const simId = `sim-fan-${randomUUID().slice(0, 8)}`;
      const simName = names[i % names.length];
      tx.run(
        `INSERT INTO waiting_room_entries (id, event_id, user_id, user_name, status, queue_number, joined_at)
         VALUES (?, ?, ?, ?, 'WAITING', ?, ?)`,
        [randomUUID(), eventId, simId, simName, nextNum, nowIso]
      );
      nextNum += 1;
    }
    return { added: num };
  });
}

function listQueueEntries(eventId) {
  return db.all(
    `SELECT * FROM waiting_room_entries
     WHERE event_id = ?
     ORDER BY queue_number ASC`,
    [eventId]
  );
}

function requireAdmittedIfEnabled(tx, event, userId) {
  if (!event.waiting_room_enabled) return;
  const entry = tx.get(
    `SELECT status FROM waiting_room_entries WHERE event_id = ? AND user_id = ?`,
    [event.id, userId]
  );
  if (!entry || entry.status !== 'ADMITTED') {
    throw new AppError(
      403,
      'QUEUE_NOT_ADMITTED',
      'Virtual Waiting Room is active. Please wait in the queue until you are admitted to select seats.'
    );
  }
}

function tickWaitingRooms() {
  const activeEvents = db.all(
    `SELECT id FROM events WHERE waiting_room_enabled = 1 AND status = 'UPCOMING'`
  );
  for (const ev of activeEvents) {
    const nextWaiting = db.get(
      `SELECT id FROM waiting_room_entries
       WHERE event_id = ? AND status = 'WAITING'
       ORDER BY queue_number ASC
       LIMIT 1`,
      [ev.id]
    );
    if (nextWaiting) {
      db.run(
        `UPDATE waiting_room_entries SET status = 'ADMITTED', admitted_at = ? WHERE id = ?`,
        [new Date().toISOString(), nextWaiting.id]
      );
    }
  }
}

module.exports = {
  AUTO_ADMIT_INTERVAL_MS,
  getQueueStatus,
  joinQueue,
  admitNextInQueue,
  simulateTraffic,
  listQueueEntries,
  requireAdmittedIfEnabled,
  tickWaitingRooms,
};
