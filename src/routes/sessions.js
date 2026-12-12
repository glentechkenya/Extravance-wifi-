'use strict';

const express = require('express');
const crypto = require('crypto');
const { connect, helpers } = require('../database');
const { getRouterService } = require('../services/routerService');
const { makeLimiter } = require('../middleware/authentication');

const router = express.Router();
const routerService = getRouterService();
const sessionLimiter = makeLimiter(60_000, 30);

function newSessionId() {
  return 'SES-' + crypto.randomBytes(8).toString('hex').toUpperCase();
}

// POST /api/session/create
// Body: { reference, macAddress?, ipAddress? }
// Only creates a session if the transaction is already 'success' server-side.
router.post('/create', sessionLimiter, async (req, res) => {
  try {
    const { reference, macAddress, ipAddress } = req.body || {};
    if (!reference) return res.status(400).json({ error: 'Missing reference.' });

    const db = connect();
    const txn = db.prepare('SELECT * FROM transactions WHERE reference = ?').get(reference);
    if (!txn) return res.status(404).json({ error: 'Transaction not found.' });
    if (txn.status !== 'success') {
      return res.status(400).json({ error: 'Payment not confirmed. Session cannot be created.' });
    }

    // Idempotency: if a session already exists for this transaction, return it
    const existing = db.prepare('SELECT * FROM sessions WHERE transaction_id = ?').get(txn.id);
    if (existing) {
      return res.json({
        ok: true,
        session: decorateSession(existing),
        reused: true,
        routerMessage: '[DEMO] Existing session reused. No real access granted.',
      });
    }

    const pkg = helpers.getPackage(txn.package_id);
    const startedAt = new Date();
    const expiresAt = new Date(startedAt.getTime() + pkg.duration_minutes * 60 * 1000);
    const sessionId = newSessionId();

    db.prepare(
      `INSERT INTO sessions
        (session_id, transaction_id, phone, package_id, mac_address, ip_address,
         started_at, expires_at, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active')`
    ).run(
      sessionId,
      txn.id,
      txn.phone,
      txn.package_id,
      macAddress || null,
      ipAddress || req.ip,
      startedAt.toISOString(),
      expiresAt.toISOString()
    );

    const routerResult = await routerService.authorize({
      sessionId,
      macAddress,
      ipAddress,
      durationMinutes: pkg.duration_minutes,
    });

    const row = db.prepare('SELECT * FROM sessions WHERE session_id = ?').get(sessionId);
    res.json({
      ok: true,
      session: decorateSession(row),
      routerMessage: routerResult.message,
      demoMode: routerService.name === 'demo-router',
    });
  } catch (err) {
    console.error('[session/create]', err);
    res.status(500).json({ error: 'Server error creating session.' });
  }
});

// GET /api/session/:sessionId/status
router.get('/:sessionId/status', sessionLimiter, (req, res) => {
  const db = connect();
  const row = db.prepare('SELECT * FROM sessions WHERE session_id = ?').get(req.params.sessionId);
  if (!row) return res.status(404).json({ error: 'Session not found.' });

  // Server-side expiry check — never trust the browser
  const now = Date.now();
  const expires = new Date(row.expires_at).getTime();
  if (row.status === 'active' && now >= expires) {
    db.prepare(`UPDATE sessions SET status = 'expired' WHERE id = ?`).run(row.id);
    row.status = 'expired';
  }

  res.json({ ok: true, session: decorateSession(row) });
});

function decorateSession(row) {
  const expiresMs = new Date(row.expires_at).getTime();
  const remainingMs = Math.max(0, expiresMs - Date.now());
  const pkg = helpers.getPackage(row.package_id) || {};
  return {
    sessionId: row.session_id,
    phone: row.phone,
    packageName: pkg.name,
    packageId: row.package_id,
    startedAt: row.started_at,
    expiresAt: row.expires_at,
    remainingSeconds: Math.floor(remainingMs / 1000),
    status: row.status,
  };
}

module.exports = router;
