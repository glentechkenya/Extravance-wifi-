'use strict';

const express = require('express');
const bcrypt = require('bcryptjs');
const { connect, helpers } = require('../database');
const {
  issueAdminCookie,
  clearAdminCookie,
  requireAdmin,
  isAdmin,
  makeLimiter,
} = require('../middleware/authentication');

const router = express.Router();
const loginLimiter = makeLimiter(60_000, 10);

// POST /api/admin/login
router.post('/login', loginLimiter, async (req, res) => {
  try {
    const { username, password } = req.body || {};
    const expectedUser = process.env.ADMIN_USERNAME || 'admin';
    const expectedPass = process.env.ADMIN_PASSWORD || 'admin';

    const okUser = username === expectedUser;
    const okPass = await bcrypt.compare(String(password || ''), await bcrypt.hash(expectedPass, 4));
    // (bcrypt compare with on-the-fly hash is fine for demo; for prod precompute a hash)

    if (!okUser || !okPass) {
      return res.status(401).json({ error: 'Invalid credentials.' });
    }
    issueAdminCookie(res, username);
    res.json({ ok: true });
  } catch (err) {
    console.error('[admin/login]', err);
    res.status(500).json({ error: 'Server error.' });
  }
});

// POST /api/admin/logout
router.post('/logout', (req, res) => {
  clearAdminCookie(res);
  res.json({ ok: true });
});

// GET /api/admin/me
router.get('/me', (req, res) => {
  res.json({ authenticated: isAdmin(req) });
});

// GET /api/admin/stats
router.get('/stats', requireAdmin, (req, res) => {
  const db = connect();
  const totalCustomers = db.prepare('SELECT COUNT(DISTINCT phone) c FROM transactions').get().c;
  const totalTransactions = db.prepare('SELECT COUNT(*) c FROM transactions').get().c;
  const revenue = db
    .prepare(`SELECT COALESCE(SUM(amount),0) s FROM transactions WHERE status = 'success'`)
    .get().s;
  const activeSessions = db
    .prepare(`SELECT COUNT(*) c FROM sessions WHERE status = 'active' AND datetime(expires_at) > datetime('now')`)
    .get().c;
  const expiredSessions = db
    .prepare(`SELECT COUNT(*) c FROM sessions WHERE status = 'expired' OR datetime(expires_at) <= datetime('now')`)
    .get().c;

  const recentTxns = db.prepare(
    `SELECT t.reference, t.phone, t.amount, t.status, t.provider, t.created_at,
            p.name AS package_name
     FROM transactions t JOIN packages p ON p.id = t.package_id
     ORDER BY t.id DESC LIMIT 10`
  ).all();

  res.json({
    totalCustomers,
    totalTransactions,
    totalRevenue: revenue,
    activeSessions,
    expiredSessions,
    recentTransactions: recentTxns,
  });
});

// GET /api/admin/packages
router.get('/packages', requireAdmin, (req, res) => {
  res.json({ packages: helpers.listAllPackages() });
});

// POST /api/admin/packages
router.post('/packages', requireAdmin, (req, res) => {
  const { name, price, durationMinutes } = req.body || {};
  if (!name || !Number.isFinite(Number(price)) || !Number.isFinite(Number(durationMinutes))) {
    return res.status(400).json({ error: 'name, price and durationMinutes are required.' });
  }
  const db = connect();
  const info = db.prepare(
    'INSERT INTO packages (name, price, duration_minutes) VALUES (?, ?, ?)'
  ).run(String(name), Number(price), Number(durationMinutes));
  res.json({ ok: true, id: info.lastInsertRowid });
});

// PATCH /api/admin/packages/:id  (toggle active or edit)
router.patch('/packages/:id', requireAdmin, (req, res) => {
  const { name, price, durationMinutes, active } = req.body || {};
  const db = connect();
  const id = Number(req.params.id);
  const existing = helpers.getPackage(id);
  if (!existing) return res.status(404).json({ error: 'Package not found.' });
  db.prepare(
    `UPDATE packages SET name = ?, price = ?, duration_minutes = ?, active = ? WHERE id = ?`
  ).run(
    name ?? existing.name,
    price ?? existing.price,
    durationMinutes ?? existing.duration_minutes,
    active === undefined ? existing.active : (active ? 1 : 0),
    id
  );
  res.json({ ok: true });
});

// GET /api/admin/transactions
router.get('/transactions', requireAdmin, (req, res) => {
  const db = connect();
  const rows = db.prepare(
    `SELECT t.*, p.name AS package_name
     FROM transactions t JOIN packages p ON p.id = t.package_id
     ORDER BY t.id DESC LIMIT 200`
  ).all();
  res.json({ transactions: rows });
});

// GET /api/admin/sessions
router.get('/sessions', requireAdmin, (req, res) => {
  const db = connect();
  const rows = db.prepare(
    `SELECT s.*, p.name AS package_name
     FROM sessions s JOIN packages p ON p.id = s.package_id
     ORDER BY s.id DESC LIMIT 200`
  ).all();
  res.json({ sessions: rows });
});

// GET /api/admin/settings
router.get('/settings', requireAdmin, (req, res) => {
  res.json({ settings: helpers.allSettings() });
});

// POST /api/admin/settings
router.post('/settings', requireAdmin, (req, res) => {
  const { settings } = req.body || {};
  if (!settings || typeof settings !== 'object') {
    return res.status(400).json({ error: 'settings object required.' });
  }
  for (const [k, v] of Object.entries(settings)) {
    helpers.setSetting(k, v);
  }
  res.json({ ok: true, settings: helpers.allSettings() });
});

module.exports = router;
