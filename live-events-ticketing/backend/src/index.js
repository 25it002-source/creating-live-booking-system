require('dotenv').config();
const express = require('express');
const cors = require('cors');
const db = require('./db/database');
const { seedData } = require('./db/seed');
const { roleContext } = require('./middleware/roleContext');
const errorHandler = require('./middleware/errorHandler');
const { releaseExpiredHolds } = require('./services/holdService');
const { tickWaitingRooms, AUTO_ADMIT_INTERVAL_MS } = require('./services/waitingRoomService');

const eventsRouter = require('./routes/events');
const holdsRouter = require('./routes/holds');
const waitingRoomRouter = require('./routes/waitingRoom');
const venuesRouter = require('./routes/venues');
const ordersRouter = require('./routes/orders');
const promosRouter = require('./routes/promos');
const ticketsRouter = require('./routes/tickets');
const gateRouter = require('./routes/gate');
const organizerRouter = require('./routes/organizer');

function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '2mb' }));
  app.use(roleContext);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  app.use('/api/events', eventsRouter);
  app.use('/api/events', holdsRouter);
  app.use('/api/events', waitingRoomRouter);
  app.use('/api/venues', venuesRouter);
  app.use('/api/orders', ordersRouter);
  app.use('/api/promos', promosRouter);
  app.use('/api/tickets', ticketsRouter);
  app.use('/api/gate', gateRouter);
  app.use('/api/organizer', organizerRouter);

  app.use(errorHandler);
  return app;
}

async function startServer() {
  await db.initDatabase();
  const seedResult = seedData({ reset: false });
  if (seedResult.seeded) {
    console.log(`[DB] ${seedResult.message}`);
  }

  const app = createApp();
  const port = Number(process.env.PORT) || 4000;

  const holdTimer = setInterval(() => {
    try {
      releaseExpiredHolds(db);
    } catch (err) {
      console.error('[Hold Sweep Error]', err.message);
    }
  }, 5000);

  const queueTimer = setInterval(() => {
    try {
      tickWaitingRooms();
    } catch (err) {
      console.error('[Queue Tick Error]', err.message);
    }
  }, AUTO_ADMIT_INTERVAL_MS);

  const server = app.listen(port, () => {
    console.log(`Live Events Ticketing API listening on http://localhost:${port}`);
  });

  const shutdown = () => {
    clearInterval(holdTimer);
    clearInterval(queueTimer);
    server.close(() => {
      db.closeDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}

module.exports = { createApp };
