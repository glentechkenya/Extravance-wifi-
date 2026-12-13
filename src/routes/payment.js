'use strict';

const express = require('express');
const crypto = require('crypto');
const { connect, helpers } = require('../database');
const { getPaymentService } = require('../services/paymentService');
const { makeLimiter } = require('../middleware/authentication');

const router = express.Router();
const payService = getPaymentService();
const payLimiter = makeLimiter(60_000, 20); // 20 requests per minute per IP

// Kenyan mobile validation: 2547XXXXXXXX or 07XXXXXXXX or 01XXXXXXXX
function normalisePhone(input) {
  if (!input) return null;
  const digits = String(input).replace(/[^\d]/g, '');
  if (/^2547\d{8}$/.test(digits)) return digits;
  if (/^07\d{8}$/.test(digits)) return '254' + digits.slice(1);
  if (/^01\d{8}$/.test(digits)) return '254' + digits.slice(1);
  return null;
}

// ---------------------------------------------------------------------------
// GET /api/payment/packages — public list of active packages
// ---------------------------------------------------------------------------
router.get('/packages', (req, res) => {
  try {
    res.json({ packages: helpers.listActivePackages() });
  } catch (err) {
    console.error('[payment/packages]', err);
    res.status(500).json({ error: 'Failed to load packages.' });
  }
});

// ---------------------------------------------------------------------------
// POST /api/payment/initiate — start a (demo) STK Push
// ---------------------------------------------------------------------------
router.post('/initiate', payLimiter, async (req, res) => {
  try {
    const { packageId, phone } = req.body || {};
    const normalised = normalisePhone(phone);
    if (!normalised) {
      return res.status(400).json({
        error: 'Enter a valid Kenyan number, e.g. 0712345678.',
      });
    }
    const pkg = helpers.getPackage(Number(packageId));
    if (!pkg || !pkg.active) {
      return res.status(400).json({ error: 'Invalid or inactive package.' });
    }

    const reference =
      'EXT-' +
      Date.now() +
      '-' +
      crypto.randomBytes(3).toString('hex').toUpperCase();
    const now = new Date().toISOString();

    const db = connect();
    db.prepare(
      `INSERT INTO transactions
        (reference, phone, package_id, amount, status, provider, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'pending', ?, ?, ?)`
    ).run(reference, normalised, pkg.id, pkg.price, payService.provider, now, now);

    const result = await payService.initiate({
      phone: normalised,
      amount: pkg.price,
      reference,
      packageName: pkg.name,
    });

    if (!result.ok) {
      db.prepare(
        `UPDATE transactions SET status = 'failed', updated_at = ? WHERE reference = ?`
      ).run(new Date().toISOString(), reference);
      return res.status(400).json({ error: result.message });
    }

    db.prepare(
      `UPDATE transactions SET provider_ref = ?, updated_at = ? WHERE reference = ?`
    ).run(result.providerRef, new Date().toISOString(), reference);

    res.json({
      ok: true,
      reference,
      providerRef: result.providerRef,
      message: result.message,
      demoMode: payService.provider === 'demo',
      package: {
        id: pkg.id,
        name: pkg.name,
        price: pkg.price,
        durationMinutes: pkg.duration_minutes,
      },
    });
  } catch (err) {
    console.error('[payment/initiate]', err);
    res.status(500).json({ error: 'Server error while initiating payment.' });
  }
});

// ---------------------------------------------------------------------------
// POST /api/payment/confirm — demo only: customer taps "I Have Paid"
// ---------------------------------------------------------------------------
router.post('/confirm', payLimiter, async (req, res) => {
  try {
    if (payService.provider !== 'demo') {
      return res
        .status(400)
        .json({ error: 'Manual confirmation is disabled for real payments.' });
    }
    const { reference } = req.body || {};
    if (!reference) return res.status(400).json({ error: 'Missing reference.' });

    const db = connect();
    const txn = db
      .prepare('SELECT * FROM transactions WHERE reference = ?')
      .get(reference);
    if (!txn) return res.status(404).json({ error: 'Transaction not found.' });
    if (txn.status === 'success') {
      return res.status(409).json({ error: 'Transaction already completed.' });
    }
    if (txn.status !== 'pending') {
      return res.status(409).json({ error: `Transaction is ${txn.status}.` });
    }

    // Simulated success (demo only — real M-Pesa success must come from callback)
    db.prepare(
      `UPDATE transactions SET status = 'success', updated_at = ? WHERE id = ?`
    ).run(new Date().toISOString(), txn.id);

    res.json({
      ok: true,
      message: '[DEMO] Payment marked successful. No real money moved.',
    });
  } catch (err) {
    console.error('[payment/confirm]', err);
    res.status(500).json({ error: 'Server error.' });
  }
});

// ---------------------------------------------------------------------------
// POST /api/payment/cancel — demo only
// ---------------------------------------------------------------------------
router.post('/cancel', payLimiter, async (req, res) => {
  try {
    const { reference } = req.body || {};
    if (!reference) return res.status(400).json({ error: 'Missing reference.' });
    const db = connect();
    const txn = db
      .prepare('SELECT * FROM transactions WHERE reference = ?')
      .get(reference);
    if (!txn) return res.status(404).json({ error: 'Transaction not found.' });
    if (txn.status !== 'pending') {
      return res.status(409).json({ error: `Transaction is ${txn.status}.` });
    }
    db.prepare(
      `UPDATE transactions SET status = 'cancelled', updated_at = ? WHERE id = ?`
    ).run(new Date().toISOString(), txn.id);
    res.json({ ok: true, message: '[DEMO] Payment cancelled.' });
  } catch (err) {
    console.error('[payment/cancel]', err);
    res.status(500).json({ error: 'Server error.' });
  }
});

module.exports = router;
