'use strict';

const $ = (id) => document.getElementById(id);

async function api(url, opts = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    credentials: 'same-origin',
    ...opts,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

// --- Login ---------------------------------------------------------------
async function tryAutoLogin() {
  try {
    const me = await api('/api/admin/me');
    if (me.authenticated) showDashboard();
  } catch { /* not logged in */ }
}

async function login() {
  $('login-error').textContent = '';
  try {
    await api('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({
        username: $('adm-user').value,
        password: $('adm-pass').value,
      }),
    });
    showDashboard();
  } catch (err) {
    $('login-error').textContent = err.message;
  }
}

function showDashboard() {
  $('login-view').classList.add('hidden');
  $('dashboard-view').classList.remove('hidden');
  refreshAll();
}

function showLogin() {
  $('dashboard-view').classList.add('hidden');
  $('login-view').classList.remove('hidden');
}

async function logout() {
  await api('/api/admin/logout', { method: 'POST' });
  showLogin();
}

// --- Data loaders -------------------------------------------------------
async function loadStats() {
  const data = await api('/api/admin/stats');
  $('st-customers').textContent = data.totalCustomers;
  $('st-txns').textContent = data.totalTransactions;
  $('st-revenue').textContent = `KSh ${data.totalRevenue}`;
  $('st-active').textContent = data.activeSessions;
  $('st-expired').textContent = data.expiredSessions;
}

async function loadTransactions() {
  const data = await api('/api/admin/transactions');
  const tbody = $('tbl-txns').querySelector('tbody');
  tbody.innerHTML = data.transactions.map((t) => `
    <tr>
      <td><code>${t.reference}</code></td>
      <td>${t.phone}</td>
      <td>${t.package_name}</td>
      <td>KSh ${t.amount}</td>
      <td><span class="badge ${t.status}">${t.status}</span></td>
      <td>${new Date(t.created_at).toLocaleString()}</td>
    </tr>
  `).join('') || '<tr><td colspan="6">No transactions yet.</td></tr>';
}

async function loadSessions() {
  const data = await api('/api/admin/sessions');
  const tbody = $('tbl-sessions').querySelector('tbody');
  tbody.innerHTML = data.sessions.map((s) => `
    <tr>
      <td><code>${s.session_id}</code></td>
      <td>${s.phone}</td>
      <td>${s.package_name}</td>
      <td>${new Date(s.started_at).toLocaleString()}</td>
      <td>${new Date(s.expires_at).toLocaleString()}</td>
      <td><span class="badge ${s.status}">${s.status}</span></td>
    </tr>
  `).join('') || '<tr><td colspan="6">No sessions yet.</td></tr>';
}

async function loadPackages() {
  const data = await api('/api/admin/packages');
  const tbody = $('tbl-packages').querySelector('tbody');
  tbody.innerHTML = data.packages.map((p) => `
    <tr>
      <td>${p.name}</td>
      <td>${p.price}</td>
      <td>${p.duration_minutes}</td>
      <td><span class="badge ${p.active ? 'active' : 'expired'}">${p.active ? 'Active' : 'Inactive'}</span></td>
      <td>
        <button class="btn-mini ${p.active ? 'danger' : 'success'}" data-action="toggle" data-id="${p.id}" data-active="${p.active}">
          ${p.active ? 'Disable' : 'Enable'}
        </button>
      </td>
    </tr>
  `).join('');

  tbody.querySelectorAll('button[data-action="toggle"]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await api(`/api/admin/packages/${btn.dataset.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ active: btn.dataset.active !== '1' }),
      });
      loadPackages();
    });
  });
}

async function loadSettings() {
  const data = await api('/api/admin/settings');
  const s = data.settings || {};
  for (const key of ['portal_url', 'company_name', 'product_name', 'tagline']) {
    const el = $('set-' + key);
    if (el) el.value = s[key] || '';
  }
}

async function addPackage(e) {
  e.preventDefault();
  try {
    await api('/api/admin/packages', {
      method: 'POST',
      body: JSON.stringify({
        name: $('pkg-name').value,
        price: Number($('pkg-price').value),
        durationMinutes: Number($('pkg-duration').value),
      }),
    });
    $('pkg-name').value = '';
    $('pkg-price').value = '';
    $('pkg-duration').value = '';
    loadPackages();
  } catch (err) {
    alert(err.message);
  }
}

async function saveSettings(e) {
  e.preventDefault();
  try {
    await api('/api/admin/settings', {
      method: 'POST',
      body: JSON.stringify({
        settings: {
          portal_url: $('set-portal_url').value,
          company_name: $('set-company_name').value,
          product_name: $('set-product_name').value,
          tagline: $('set-tagline').value,
        },
      }),
    });
    $('settings-status').textContent = 'Settings saved.';
    setTimeout(() => ($('settings-status').textContent = ''), 3000);
  } catch (err) {
    alert(err.message);
  }
}

// --- Tabs ---------------------------------------------------------------
function bindTabs() {
  document.querySelectorAll('.tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
      document.querySelectorAll('.panel').forEach((p) => p.classList.add('hidden'));
      tab.classList.add('active');
      const name = tab.dataset.tab;
      $('panel-' + name).classList.remove('hidden');
      if (name === 'txns') loadTransactions();
      if (name === 'sessions') loadSessions();
      if (name === 'packages') loadPackages();
      if (name === 'settings') loadSettings();
    });
  });
}

async function refreshAll() {
  try {
    await Promise.all([loadStats(), loadTransactions()]);
  } catch (err) {
    if (/Unauthorized/.test(err.message)) showLogin();
  }
}

// --- Wire up -----------------------------------------------------------
$('btn-login').addEventListener('click', login);
$('btn-logout').addEventListener('click', logout);
$('form-package').addEventListener('submit', addPackage);
$('form-settings').addEventListener('submit', saveSettings);
$('adm-pass').addEventListener('keypress', (e) => { if (e.key === 'Enter') login(); });

bindTabs();
tryAutoLogin();
setInterval(() => {
  if (!$('dashboard-view').classList.contains('hidden')) {
    loadStats().catch(() => {});
  }
}, 20000);
