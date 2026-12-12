'use strict';

const path = require('path');
const fs = require('fs');

// ---------------------------------------------------------------------------
// DATABASE ADAPTER
// Default: better-sqlite3 (works on Railway, Render, Fly, VPS, local).
// On Vercel: use the Turso adapter below instead (see README).
// ---------------------------------------------------------------------------

let db;

function connect() {
  if (db) return db;

  const dataDir = path.join(__dirname, '..', 'data');
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

  const Database = require('better-sqlite3');
  db = new Database(path.join(dataDir, 'extravance.db'));
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  return db;
}

function migrate() {
  const d = connect();

  d.exec(`
    CREATE TABLE IF NOT EXISTS packages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      price INTEGER NOT NULL,              -- in KSh
      duration_minutes INTEGER NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reference TEXT NOT NULL UNIQUE,       -- unique txn ref
      phone TEXT NOT NULL,
      package_id INTEGER NOT NULL,
      amount INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending', -- pending | success | failed | cancelled
      provider TEXT NOT NULL DEFAULT 'demo',
      provider_ref TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (package_id) REFERENCES packages(id)
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT NOT NULL UNIQUE,
      transaction_id INTEGER NOT NULL,
      phone TEXT NOT NULL,
      package_id INTEGER NOT NULL,
      mac_address TEXT,
      ip_address TEXT,
      started_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active', -- active | expired | revoked
      FOREIGN KEY (transaction_id) REFERENCES transactions(id),
      FOREIGN KEY (package_id) REFERENCES packages(id)
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  // Seed default packages only once
  const count = d.prepare('SELECT COUNT(*) as c FROM packages').get().c;
  if (count === 0) {
    const insert = d.prepare(
      'INSERT INTO packages (name, price, duration_minutes) VALUES (?, ?, ?)'
    );
    const seed = d.transaction(() => {
      insert.run('Starter', 5, 30);
      insert.run('Basic', 10, 60);
      insert.run('Standard', 20, 180);
      insert.run('Premium', 50, 1440);
    });
    seed();
  }

  // Seed default settings
  const defaults = [
    ['portal_url', process.env.PORTAL_URL || 'http://localhost:3000'],
    ['company_name', 'EXTRAVANCE NETWORK LIMITED'],
    ['product_name', 'EXTRAVANCE Wi-Fi'],
    ['tagline', 'CONNECT. PAY. BROWSE.'],
    ['demo_payment_mode', process.env.DEMO_PAYMENT_MODE || 'true'],
    ['demo_router_mode', process.env.DEMO_ROUTER_MODE || 'true'],
  ];
  const setIfMissing = d.prepare(
    'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)'
  );
  for (const [k, v] of defaults) setIfMissing.run(k, v);
}

// Simple helpers used across routes
const helpers = {
  getPackage(id) {
    return connect().prepare('SELECT * FROM packages WHERE id = ?').get(id);
  },
  listActivePackages() {
    return connect()
      .prepare('SELECT * FROM packages WHERE active = 1 ORDER BY price ASC')
      .all();
  },
  listAllPackages() {
    return connect().prepare('SELECT * FROM packages ORDER BY price ASC').all();
  },
  getSetting(key) {
    const row = connect()
      .prepare('SELECT value FROM settings WHERE key = ?')
      .get(key);
    return row ? row.value : null;
  },
  setSetting(key, value) {
    connect()
      .prepare(
        'INSERT INTO settings (key, value) VALUES (?, ?) ' +
          'ON CONFLICT(key) DO UPDATE SET value = excluded.value'
      )
      .run(key, String(value));
  },
  allSettings() {
    const rows = connect().prepare('SELECT key, value FROM settings').all();
    const out = {};
    for (const r of rows) out[r.key] = r.value;
    return out;
  },
};

module.exports = { connect, migrate, helpers };
