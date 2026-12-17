const fs = require('node:fs');
const path = require('node:path');
const initSqlJs = require('sql.js');

const DEFAULT_DB_PATH = path.resolve(__dirname, '../../data/ticketing.db');
const SCHEMA_PATH = path.resolve(__dirname, './schema.sql');

let SQL = null;
let db = null;
let currentDbPath = DEFAULT_DB_PATH;
let inMemoryOnly = false;
let lockChain = Promise.resolve();

function sanitizeParams(params = []) {
  return params.map((v) => (v === undefined ? null : v));
}

function persist() {
  if (!db || inMemoryOnly) return;
  const dir = path.dirname(currentDbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const data = db.export();
  const tmpPath = `${currentDbPath}.tmp`;
  fs.writeFileSync(tmpPath, Buffer.from(data));
  fs.renameSync(tmpPath, currentDbPath);
}

/**
 * Initializes the sql.js SQLite database, creating tables from schema.sql if needed.
 * @param {object} [options]
 * @param {string} [options.dbPath]
 * @param {boolean} [options.memory]
 * @param {boolean} [options.reset]
 */
async function initDatabase(options = {}) {
  inMemoryOnly = Boolean(options.memory);
  currentDbPath = options.dbPath || process.env.DB_PATH || DEFAULT_DB_PATH;

  if (!SQL) {
    SQL = await initSqlJs({
      locateFile: (file) => require.resolve(`sql.js/dist/${file}`),
    });
  }

  if (options.reset && !inMemoryOnly && fs.existsSync(currentDbPath)) {
    fs.unlinkSync(currentDbPath);
  }

  if (!inMemoryOnly && fs.existsSync(currentDbPath)) {
    const fileBuffer = fs.readFileSync(currentDbPath);
    db = new SQL.Database(fileBuffer);
  } else {
    db = new SQL.Database();
  }

  const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf8');
  db.exec(schemaSql);
  db.run('PRAGMA foreign_keys = ON;');
  persist();
  return db;
}

function getDb() {
  if (!db) {
    throw new Error('Database not initialized. Call initDatabase() first.');
  }
  return db;
}

function all(sql, params = []) {
  const database = getDb();
  const stmt = database.prepare(sql);
  try {
    stmt.bind(sanitizeParams(params));
    const rows = [];
    while (stmt.step()) {
      rows.push(stmt.getAsObject());
    }
    return rows;
  } finally {
    stmt.free();
  }
}

function get(sql, params = []) {
  const rows = all(sql, params);
  return rows.length > 0 ? rows[0] : null;
}

function run(sql, params = [], options = { autoPersist: true }) {
  const database = getDb();
  database.run(sql, sanitizeParams(params));
  const changes = database.getRowsModified();
  if (options.autoPersist) {
    persist();
  }
  return { changes };
}

/**
 * Executes a synchronous callback inside an atomic SQLite transaction.
 * Rolls back on any error and persists atomically on commit.
 */
function transaction(fn) {
  const database = getDb();
  database.run('BEGIN IMMEDIATE;');
  try {
    const result = fn({ all, get, run: (sql, params) => run(sql, params, { autoPersist: false }) });
    database.run('COMMIT;');
    persist();
    return result;
  } catch (err) {
    try {
      database.run('ROLLBACK;');
    } catch (_) {
      // ignore rollback error if transaction was not active
    }
    throw err;
  }
}

/**
 * Serializes concurrent async operations on the DB lock queue so
 * simultaneous HTTP requests execute transactions sequentially without race conditions.
 */
function withTransactionLock(fn) {
  const runTask = () => Promise.resolve().then(() => transaction(fn));
  const next = lockChain.then(runTask, runTask);
  lockChain = next.catch(() => {});
  return next;
}

function closeDatabase() {
  if (db) {
    persist();
    db.close();
    db = null;
  }
}

module.exports = {
  initDatabase,
  getDb,
  all,
  get,
  run,
  transaction,
  withTransactionLock,
  persist,
  closeDatabase,
};
