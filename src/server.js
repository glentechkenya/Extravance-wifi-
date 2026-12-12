'use strict';

require('dotenv').config();
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');

const { migrate } = require('./database');
const paymentRoutes = require('./routes/payment');
const sessionRoutes = require('./routes/sessions');
const adminRoutes = require('./routes/admin');

const app = express();
const PORT = Number(process.env.PORT || 3000);

// Basic hardening
app.use(
  helmet({
    contentSecurityPolicy: false, // allow inline <style>/<script> in static HTML for demo
  })
);
app.use(express.json({ limit: '32kb' }));
app.use(cookieParser());

// Static files
app.use(express.static(path.join(__dirname, '..', 'public')));

// API routes
app.use('/api/payment', paymentRoutes);
app.use('/api/session', sessionRoutes);
app.use('/api/admin', adminRoutes);

// Health check
app.get('/api/health', (req, res) => res.json({ ok: true, demo: true }));

// Captive-portal redirect parameters are captured on the portal page itself
// (see app.js). This route is a fallback for manual links.
app.get('/portal', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

// 404 fallback
app.use((req, res) => res.status(404).json({ error: 'Not found' }));

// Error handler
app.use((err, req, res, next) => {
  console.error('[unhandled]', err);
  res.status(500).json({ error: 'Server error' });
});

migrate();

app.listen(PORT, '0.0.0.0', () => {
  console.log(`\n  EXTRAVANCE Wi-Fi — demo server running`);
  console.log(`  Local URL:   http://localhost:${PORT}`);
  console.log(`  Network URL: http://<your-LAN-IP>:${PORT}`);
  console.log(`  Admin:       http://localhost:${PORT}/admin.html`);
  console.log(`  Demo payment mode:   ${process.env.DEMO_PAYMENT_MODE || 'true'}`);
  console.log(`  Demo router mode:    ${process.env.DEMO_ROUTER_MODE || 'true'}\n`);
});
