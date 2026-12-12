'use strict';

const crypto = require('crypto');

// ---------------------------------------------------------------------------
// ROUTER SERVICE INTERFACE
// Any router must implement:
//   authorize({ sessionId, macAddress, ipAddress, durationMinutes }) -> { ok, message }
//   revoke({ sessionId, macAddress })                                -> { ok, message }
//   status({ sessionId })                                            -> { ok, active }
// ---------------------------------------------------------------------------

class DemoRouterService {
  constructor() {
    this.name = 'demo-router';
  }

  async authorize({ sessionId, macAddress, ipAddress, durationMinutes }) {
    // SIMULATED only. No actual network access is granted.
    return {
      ok: true,
      message:
        `[DEMO] Simulated router authorization for session ${sessionId}. ` +
        `Device ${macAddress || 'unknown'} granted ${durationMinutes} min of simulated access. ` +
        `No real internet access has been enabled.`,
    };
  }

  async revoke({ sessionId }) {
    return { ok: true, message: `[DEMO] Simulated revoke for session ${sessionId}.` };
  }

  async status({ sessionId }) {
    return { ok: true, active: true, message: `[DEMO] Session ${sessionId} simulated active.` };
  }
}

// ---------------------------------------------------------------------------
// FUTURE: MikroTik RouterOS API adapter (NOT ACTIVE).
// ---------------------------------------------------------------------------
class MikroTikRouterService {
  constructor() {
    this.name = 'mikrotik';
    this.host = process.env.MIKROTIK_HOST;
    this.port = process.env.MIKROTIK_PORT || 8728;
    this.user = process.env.MIKROTIK_USER;
    this.pass = process.env.MIKROTIK_PASSWORD;
  }

  async authorize(/* { sessionId, macAddress, ipAddress, durationMinutes } */) {
    // TODO:
    // 1. Connect to RouterOS API (use `node-routeros` or a WebFig bridge)
    // 2. Add/update /ip hotspot user or user-profile binding
    // 3. Set MAC-based access with a "limit-uptime" equal to durationMinutes
    throw new Error('MikroTikRouterService not implemented — demo mode only.');
  }

  async revoke(/* { sessionId } */) {
    throw new Error('MikroTikRouterService not implemented — demo mode only.');
  }

  async status(/* { sessionId } */) {
    throw new Error('MikroTikRouterService not implemented — demo mode only.');
  }
}

function getRouterService() {
  if (process.env.DEMO_ROUTER_MODE === 'false') {
    return new MikroTikRouterService();
  }
  return new DemoRouterService();
}

module.exports = { getRouterService, DemoRouterService, MikroTikRouterService };
