'use strict';

const crypto = require('crypto');
const { helpers } = require('../database');

// ---------------------------------------------------------------------------
// Simple signed-cookie admin auth.
// Production upgrade path: session store + CSRF tokens.
// ---------------------------------------------------------------------------

const ADMIN_COOKIE = 'ex_admin';

function sign(value, secret) {
  return crypto.createHmac('sha256', secret).update(value).digest('hex');
}

function issueAdminCookie(res, username) {
  const secret = process.env.SESSION_SECRET || 'dev-secret';
  const payload = Buffer.from(
    JSON.stringify({ u: username, t: Date.now() })
  ).toString('base64url');
  const sig = sign(payload, secret);
  res.cookie(ADMIN_COOKIE, `${payload}.${sig}`, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 1000 * 60 * 60 * 4, // 4 hours
    path: '/',
  });
}

function clearAdminCookie(res) {
  res.clearCookie(ADMIN_COOKIE, { path: '/' });
}

function isAdmin(req) {
  const raw = req.cookies?.[ADMIN_COOKIE];
  if (!raw) return false;
  const [payload, sig] = raw.split('.');
  if (!payload || !sig) return false;
  const secret = process.env.SESSION_SECRET || 'dev-secret';
  if (sign(payload, secret) !== sig) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
    // 4-hour hard cap on cookie age even if clock skew
    if (Date.now() - data.t > 1000 * 60 * 60 * 4) return false;
    return true;
  } catch {
    return false;
  }
}

function requireAdmin(req, res, next) {
  if (!isAdmin(req)) return res.status(401).json({ error: 'Unauthorized' });
  next();
}

// Rate limiter by IP for sensitive routes
function makeLimiter(windowMs, max) {
  const rateLimit = require('express-rate-limit');
  return rateLimit({ windowMs, max, standardHeaders: true, legacyHeaders: false });
}

module.exports = {
  issueAdminCookie,
  clearAdminCookie,
  isAdmin,
  requireAdmin,
  makeLimiter,
};
