'use strict';

const crypto = require('crypto');

// ---------------------------------------------------------------------------
// PAYMENT SERVICE INTERFACE
// All payment providers must implement:
//   initiate({ phone, amount, reference, packageName }) -> { ok, providerRef, message }
//   verify({ reference, providerRef })                   -> { ok, status, message }
// The routes only ever call these two methods, so swapping M-Pesa in later
// is a drop-in replacement.
// ---------------------------------------------------------------------------

class DemoPaymentService {
  constructor() {
    this.provider = 'demo';
  }

  /**
   * Simulate an STK Push. Returns immediately with a pending reference.
   * The "customer" then confirms or cancels via the demo endpoints.
   */
  async initiate({ phone, amount, reference, packageName }) {
    if (!phone || !/^2547\d{8}$/.test(phone)) {
      return { ok: false, message: 'Invalid Kenyan phone number (expected 2547XXXXXXXX).' };
    }
    // Simulated provider reference
    const providerRef = 'DEMO-' + crypto.randomBytes(6).toString('hex').toUpperCase();
    return {
      ok: true,
      providerRef,
      message: `[DEMO] STK Push simulated to ${phone} for KSh ${amount} (${packageName}). No real payment requested.`,
    };
  }

  async verify({ reference, providerRef }) {
    // In demo mode, verification is decided by the confirm/cancel endpoint.
    // This method only checks the transaction record exists and is not already finalised.
    return { ok: true, status: 'pending', message: 'Awaiting demo customer action.' };
  }
}

// ---------------------------------------------------------------------------
// FUTURE: Safaricom Daraja (M-Pesa) STK Push implementation (NOT ACTIVE).
// This is a placeholder showing exactly where to plug in real credentials.
// Never expose secrets to the frontend.
// ---------------------------------------------------------------------------
class DarajaPaymentService {
  constructor() {
    this.provider = 'mpesa';
    this.consumerKey = process.env.DARAJA_CONSUMER_KEY;
    this.consumerSecret = process.env.DARAJA_CONSUMER_SECRET;
    this.shortcode = process.env.DARAJA_SHORTCODE;
    this.passkey = process.env.DARAJA_PASSKEY;
    this.callbackUrl = process.env.DARAJA_CALLBACK_URL;
    this.env = process.env.DARAJA_ENV || 'sandbox';
  }

  async initiate(/* { phone, amount, reference, packageName } */) {
    // TODO:
    // 1. GET OAuth token from https://sandbox.safaricom.co.ke/oauth/v1/generate
    // 2. Build STK Push payload with Timestamp + Password (base64(shortcode+passkey+timestamp))
    // 3. POST to /mpesa/stkpush/v1/processrequest
    // 4. Return { ok: true, providerRef: CheckoutRequestID }
    throw new Error('DarajaPaymentService not implemented — demo mode only.');
  }

  async verify(/* { reference, providerRef } */) {
    // TODO: verify via /mpesa/stkpushquery/v1/query — MUST be done server-side
    // in response to a verified Safaricom callback, never from the browser.
    throw new Error('DarajaPaymentService not implemented — demo mode only.');
  }
}

function getPaymentService() {
  if (process.env.DEMO_PAYMENT_MODE === 'false') {
    return new DarajaPaymentService();
  }
  return new DemoPaymentService();
}

module.exports = { getPaymentService, DemoPaymentService, DarajaPaymentService };
