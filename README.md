# EXTRAVANCE Wi-Fi

Captive Portal & Internet Billing Management System — **demonstration build**.

**Company:** EXTRAVANCE NETWORK LIMITED
**Product:** EXTRAVANCE Wi-Fi
**Tagline:** CONNECT. PAY. BROWSE.

> ⚠️ This build is a **simulation**. No real M-Pesa payments are processed and
> no real router authentication occurs. Everything runs in **DEMO MODE**.

## What Works (Demo)

- Mobile-first customer portal with premium branding.
- Four default packages (Starter 5/30min, Basic 10/1h, Standard 20/3h, Premium 50/24h).
- Simulated STK Push: initiate → simulate M-Pesa prompt → confirm or cancel.
- Server-side verified payment status (only a `success` transaction can create a session).
- Session creation with unique IDs, expiry, remaining-time countdown.
- Simulated router authorization (clearly labelled).
- Admin dashboard: stats, transactions, sessions, package management, settings.
- SQLite persistence with server-side expiry enforcement.

## What Does NOT Work (Yet)

- Real Safaricom Daraja/M-Pesa integration.
- Real MikroTik RouterOS API authentication.
- Real per-MAC firewall or walled-garden rules.

These are wired as **swappable services**:
`src/services/paymentService.js` and `src/services/routerService.js`
implement a common interface. Both classes (`DemoPaymentService` / `DarajaPaymentService`,
`DemoRouterService` / `MikroTikRouterService`) already exist — you only need to fill in
the TODO bodies and flip the `DEMO_*_MODE` env vars to `false`.

---

## Quick Start (Local)

```bash
git clone <your-repo-url> extravance-wifi
cd extravance-wifi
cp .env.example .env
npm install
npm start
