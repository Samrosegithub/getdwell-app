// Get Dwell booking server
// Serves the booking page, reads open times from Acuity, books the Acuity
// appointment and opens a matching request in Jobber.
// Also serves the marketplace page at /marketplace with its Book online API (marketplace.js).
// No npm packages needed: Node 18 or newer.

import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import { readFile, writeFile, appendFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createMarketplace } from './marketplace.js';
import { createManual } from './manual.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const env = process.env;

const CFG = {
  port: Number(env.PORT || 8787),
  publicUrl: (env.PUBLIC_URL || '').replace(/\/$/, ''),
  adminKey: env.ADMIN_KEY || '',
  allowedOrigins: (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
  dataDir: env.DATA_DIR || path.join(HERE, 'data'),
  businessTz: env.BUSINESS_TIMEZONE || 'America/Chicago',
  acuity: {
    base: (env.ACUITY_BASE_URL || 'https://acuityscheduling.com/api/v1').replace(/\/$/, ''),
    user: env.ACUITY_USER_ID || '',
    key: env.ACUITY_API_KEY || '',
    typeId: env.ACUITY_APPOINTMENT_TYPE_ID || '',
    calendarId: env.ACUITY_CALENDAR_ID || '',
    // Optional: send answers into Acuity intake-form fields, e.g. {"address":123,"details":456,"service":789}
    fieldMap: safeJson(env.ACUITY_FIELD_MAP, {}),
  },
  jobber: {
    base: (env.JOBBER_BASE_URL || 'https://api.getjobber.com').replace(/\/$/, ''),
    clientId: env.JOBBER_CLIENT_ID || '',
    secret: env.JOBBER_CLIENT_SECRET || '',
    version: env.JOBBER_API_VERSION || '2025-04-16',
    seedRefreshToken: env.JOBBER_REFRESH_TOKEN || '',
  },
};
CFG.jobber.tokenFile = env.JOBBER_TOKEN_FILE || path.join(CFG.dataDir, 'jobber-tokens.json');
const ACUITY_ON = Boolean(CFG.acuity.user && CFG.acuity.key && CFG.acuity.typeId);
const JOBBER_APP = Boolean(CFG.jobber.clientId && CFG.jobber.secret);

function safeJson(text, fallback) {
  if (!text) return fallback;
  try { return JSON.parse(text); } catch { console.warn('Could not read JSON setting, ignoring it'); return fallback; }
}
function log(...a) { console.log(new Date().toISOString(), ...a); }

// ---------------------------------------------------------------- Acuity

async function acuity(pathname, { method = 'GET', query = {}, body } = {}) {
  const url = new URL(CFG.acuity.base + pathname);
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v);
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: 'Basic ' + Buffer.from(`${CFG.acuity.user}:${CFG.acuity.key}`).toString('base64'),
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = { message: text.slice(0, 300) }; }
  if (!res.ok) throw Object.assign(new Error(data.message || `Acuity error ${res.status}`), { status: res.status, data });
  return data;
}

let typeCache = { at: 0, value: null };
async function appointmentType() {
  if (!ACUITY_ON) return null;
  if (typeCache.value && Date.now() - typeCache.at < 10 * 60 * 1000) return typeCache.value;
  const types = await acuity('/appointment-types');
  const t = (types || []).find((x) => String(x.id) === String(CFG.acuity.typeId));
  typeCache = { at: Date.now(), value: t ? { name: t.name, duration: t.duration, description: stripHtml(t.description || '') } : null };
  return typeCache.value;
}
function stripHtml(s) { return String(s).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 400); }

// ---------------------------------------------------------------- Jobber

let tokens = null;
let refreshing = null;

async function loadTokens() {
  if (tokens) return tokens;
  try { tokens = JSON.parse(await readFile(CFG.jobber.tokenFile, 'utf8')); }
  catch { tokens = CFG.jobber.seedRefreshToken ? { access_token: '', refresh_token: CFG.jobber.seedRefreshToken, expires_at: 0 } : null; }
  return tokens;
}
async function saveTokens(t) {
  tokens = t;
  await mkdir(path.dirname(CFG.jobber.tokenFile), { recursive: true });
  await writeFile(CFG.jobber.tokenFile, JSON.stringify(t), { mode: 0o600 });
}
async function tokenRequest(params) {
  const res = await fetch(CFG.jobber.base + '/api/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({ client_id: CFG.jobber.clientId, client_secret: CFG.jobber.secret, ...params }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.access_token) throw new Error('Jobber sign-in failed: ' + (j.error_description || j.error || res.status));
  return {
    access_token: j.access_token,
    // With refresh-token rotation on, Jobber sends a new refresh token every time. Keep the newest.
    refresh_token: j.refresh_token || params.refresh_token,
    expires_at: Date.now() + (Number(j.expires_in) || 3600) * 1000,
  };
}
async function accessToken(force = false) {
  const t = await loadTokens();
  if (!t || !t.refresh_token) throw Object.assign(new Error('Jobber is not connected'), { code: 'jobber_not_connected' });
  if (!force && t.access_token && t.expires_at - 60_000 > Date.now()) return t.access_token;
  if (!refreshing) {
    refreshing = tokenRequest({ grant_type: 'refresh_token', refresh_token: t.refresh_token })
      .then(async (nt) => { await saveTokens(nt); return nt; })
      .finally(() => { refreshing = null; });
  }
  return (await refreshing).access_token;
}
async function jobber(query, variables = {}) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const token = await accessToken(attempt > 0);
    const res = await fetch(CFG.jobber.base + '/api/graphql', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        'X-JOBBER-GRAPHQL-VERSION': CFG.jobber.version,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ query, variables }),
    });
    if (res.status === 401 && attempt === 0) continue; // token expired early: refresh once and retry
    const j = await res.json().catch(() => null);
    if (!res.ok || !j) throw new Error(`Jobber error ${res.status}`);
    if (j.errors && j.errors.length) throw new Error('Jobber: ' + j.errors.map((e) => e.message).join('; '));
    return j.data;
  }
  throw new Error('Jobber refused the sign-in after a refresh');
}
function checkUserErrors(payload, what) {
  if (!payload) throw new Error(`Jobber returned nothing for ${what}`);
  if (payload.userErrors && payload.userErrors.length) throw new Error(`Jobber ${what}: ` + payload.userErrors.map((e) => e.message).join('; '));
}

const Q = {
  findClient: `query FindClient($q: String) { clients(searchTerm: $q, first: 5) { nodes { id emails { address } } } }`,
  newClient: `mutation NewClient($input: ClientCreateInput!) { clientCreate(input: $input) { client { id } userErrors { message path } } }`,
  newProperty: `mutation NewProperty($clientId: EncodedId!, $input: PropertyCreateInput!) { propertyCreate(clientId: $clientId, input: $input) { properties { id } userErrors { message path } } }`,
  newRequest: `mutation NewRequest($input: RequestCreateInput!) { requestCreate(input: $input) { request { id jobberWebUri } userErrors { message path } } }`,
  newNote: `mutation NewNote($requestId: EncodedId!, $input: RequestCreateNoteInput!) { requestCreateNote(requestId: $requestId, input: $input) { userErrors { message path } } }`,
};

async function sendToJobber(b, when, opts = {}) {
  const address = { street1: b.street1, street2: b.street2 || undefined, city: b.city, province: b.state, postalCode: b.zip, country: 'US' };

  let clientId = null;
  try {
    const d = await jobber(Q.findClient, { q: b.email });
    const hit = (d.clients?.nodes || []).find((n) => (n.emails || []).some((e) => String(e.address).toLowerCase() === b.email.toLowerCase()));
    if (hit) clientId = hit.id;
  } catch (e) { log('Jobber client search skipped:', e.message); }

  let newClient = false;
  if (!clientId) {
    const d = await jobber(Q.newClient, { input: {
      firstName: b.firstName, lastName: b.lastName,
      emails: [{ description: 'MAIN', primary: true, address: b.email }],
      phones: [{ description: 'MAIN', primary: true, number: b.phone }],
      billingAddress: address,
    } });
    checkUserErrors(d.clientCreate, 'new client');
    clientId = d.clientCreate.client.id; newClient = true;
  }

  const p = await jobber(Q.newProperty, { clientId, input: { properties: [{ address }] } });
  checkUserErrors(p.propertyCreate, 'new property');
  const propertyId = p.propertyCreate.properties?.[0]?.id;

  const title = opts.title || `${b.service || 'Home project'} consultation, ${when.short}`;
  const r = await jobber(Q.newRequest, { input: { clientId, propertyId, title } });
  checkUserErrors(r.requestCreate, 'new request');
  const request = r.requestCreate.request;

  const lines = opts.lines || [
    'Booked online with the Get Dwell consultation scheduler.',
    `Consultation: ${when.long}${when.acuityId ? ` (Acuity #${when.acuityId})` : ''}`,
    `Kind of work: ${b.service || 'Not sure yet'}`,
    `What they need done: ${b.details}`,
    `Address: ${b.street1}${b.street2 ? ' ' + b.street2 : ''}, ${b.city}, ${b.state} ${b.zip}`,
    `Phone: ${b.phone}`, `Email: ${b.email}`,
    `Heard about us: ${b.referral || 'Not given'}`,
    `Email news and offers: ${b.emailOptIn ? 'Yes' : 'No'}`,
  ];
  try {
    const n = await jobber(Q.newNote, { requestId: request.id, input: { message: lines.join('\n') } });
    checkUserErrors(n.requestCreateNote, 'request note');
  } catch (e) { log('Jobber note failed (request was created):', e.message); }

  return { requestId: request.id, url: request.jobberWebUri, newClient };
}

// Send a booking to Jobber when it's connected. Never throws: a Jobber problem must not undo a booking.
async function jobberForBooking(b, when, opts, ref) {
  const t = await loadTokens();
  if (!JOBBER_APP || !t || !t.refresh_token) return { status: 'skipped' };
  try {
    const r = await sendToJobber(b, when, opts);
    log(`[${ref}] Jobber request ${r.requestId} created${r.newClient ? ' with a new client' : ''}`);
    return { status: 'created', newClient: r.newClient, url: r.url };
  } catch (e) {
    log(`[${ref}] Jobber request failed:`, e.message);
    await mkdir(CFG.dataDir, { recursive: true });
    await appendFile(path.join(CFG.dataDir, 'jobber-failed.jsonl'), JSON.stringify({ at: new Date().toISOString(), ref, error: e.message, booking: b, acuityId: when.acuityId || null, lines: opts && opts.lines }) + '\n', { mode: 0o600 });
    return { status: 'failed' };
  }
}

// ---------------------------------------------------------------- helpers

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-\d{2}$/;
function okTz(tz) { try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; } }
function clean(v, max = 200) { return String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, max); }

function readBody(req, limit = 32 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(Object.assign(new Error('Too much data'), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch { reject(Object.assign(new Error('Bad data'), { status: 400 })); } });
    req.on('error', reject);
  });
}

const hits = new Map();
function tooMany(ip, max = 8, windowMs = 10 * 60 * 1000) {
  const now = Date.now(); const list = (hits.get(ip) || []).filter((t) => now - t < windowMs);
  list.push(now); hits.set(ip, list);
  return list.length > max;
}

function whenText(iso, tz) {
  const d = new Date(iso);
  const long = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(d);
  const short = new Intl.DateTimeFormat('en-US', { timeZone: tz, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(d);
  return { long, short };
}

function validateBooking(raw) {
  const b = {
    datetime: clean(raw.datetime, 40), timezone: clean(raw.timezone, 60) || CFG.businessTz,
    firstName: clean(raw.firstName, 60), lastName: clean(raw.lastName, 60), email: clean(raw.email, 120), phone: clean(raw.phone, 30),
    emailOptIn: Boolean(raw.emailOptIn), street1: clean(raw.street1, 120), street2: clean(raw.street2, 60), city: clean(raw.city, 60),
    state: clean(raw.state, 20) || 'IL', zip: clean(raw.zip, 10), service: clean(raw.service, 120), details: clean(raw.details, 4000),
    referral: clean(raw.referral, 80), website: clean(raw.website, 200),
  };
  const errors = [];
  if (Number.isNaN(Date.parse(b.datetime))) errors.push('time');
  if (!okTz(b.timezone)) errors.push('timezone');
  if (!b.firstName) errors.push('first name');
  if (!b.lastName) errors.push('last name');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(b.email)) errors.push('email');
  const digits = b.phone.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 11) errors.push('phone');
  if (!b.street1) errors.push('street address');
  if (!b.city) errors.push('city');
  if (!/^\d{5}(-\d{4})?$/.test(b.zip)) errors.push('ZIP code');
  if (b.details.length < 5) errors.push('project details');
  return { b, errors };
}

// ---------------------------------------------------------------- routes

const pendingStates = new Map();
const handleMarketplace = createMarketplace({ HERE, env, acuity, json, send, readBody, clean, tooMany, log, businessTz: CFG.businessTz, jobberForBooking, whenText });
const handleManual = createManual({ HERE, dataDir: CFG.dataDir, acuity, acuityOn: () => Boolean(CFG.acuity.user && CFG.acuity.key), json, send, readBody, clean, tooMany, log, isAdminReq, businessTz: CFG.businessTz });

async function handle(req, res) {
  const url = new URL(req.url, 'http://local');
  const p = url.pathname;
  const origin = req.headers.origin;
  if (origin && CFG.allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  }
  if (req.method === 'OPTIONS') return send(res, 204, '');
  if (await handleMarketplace(req, res, url)) return;
  if (await handleManual(req, res, url)) return;

  if (req.method === 'GET' && (p === '/' || p === '/book' || p === '/index.html')) {
    const html = await readFile(path.join(HERE, 'public', 'index.html'));
    return send(res, 200, html, 'text/html; charset=utf-8', { 'Cache-Control': 'no-cache' });
  }
  if (p === '/health') return json(res, 200, { ok: true });

  if (p === '/api/config') {
    let type = null;
    try { type = await appointmentType(); } catch (e) { log('Acuity appointment type lookup failed:', e.message); }
    const t = await loadTokens();
    return json(res, 200, { service: 'getdwell-booking', acuity: ACUITY_ON, jobber: Boolean(t && t.refresh_token), timezone: CFG.businessTz, type });
  }

  if (p === '/api/dates' && req.method === 'GET') {
    if (!ACUITY_ON) return json(res, 503, { message: 'Acuity is not connected.' });
    const month = url.searchParams.get('month'); const tz = url.searchParams.get('timezone') || CFG.businessTz;
    if (!MONTH_RE.test(month || '') || !okTz(tz)) return json(res, 400, { message: 'Bad month or time zone.' });
    const list = await acuity('/availability/dates', { query: { month, appointmentTypeID: CFG.acuity.typeId, calendarID: CFG.acuity.calendarId, timezone: tz } });
    return json(res, 200, { dates: (list || []).map((d) => d.date).filter((d) => DATE_RE.test(d)) });
  }

  if (p === '/api/times' && req.method === 'GET') {
    if (!ACUITY_ON) return json(res, 503, { message: 'Acuity is not connected.' });
    const date = url.searchParams.get('date'); const tz = url.searchParams.get('timezone') || CFG.businessTz;
    if (!DATE_RE.test(date || '') || !okTz(tz)) return json(res, 400, { message: 'Bad date or time zone.' });
    const list = await acuity('/availability/times', { query: { date, appointmentTypeID: CFG.acuity.typeId, calendarID: CFG.acuity.calendarId, timezone: tz } });
    return json(res, 200, { times: (list || []).map((t) => t.time).filter(Boolean) });
  }

  if (p === '/api/book' && req.method === 'POST') {
    const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '';
    if (tooMany(ip)) return json(res, 429, { message: 'Too many tries. Please wait a few minutes or call us.' });
    const { b, errors } = validateBooking(await readBody(req));
    if (b.website) { log('Spam booking ignored'); return json(res, 200, { ok: true }); } // hidden field filled in = bot
    if (errors.length) return json(res, 400, { message: 'Please check: ' + errors.join(', ') + '.' });

    const ref = crypto.randomBytes(4).toString('hex');
    const when = whenText(b.datetime, CFG.businessTz);
    let appointment = null;

    if (ACUITY_ON) {
      const fields = [];
      const answers = { address: `${b.street1}${b.street2 ? ' ' + b.street2 : ''}, ${b.city}, ${b.state} ${b.zip}`, details: b.details, service: b.service, referral: b.referral };
      for (const [k, id] of Object.entries(CFG.acuity.fieldMap)) if (answers[k]) fields.push({ id: Number(id), value: answers[k] });
      try {
        appointment = await acuity('/appointments', { method: 'POST', body: {
          datetime: b.datetime, appointmentTypeID: Number(CFG.acuity.typeId), ...(CFG.acuity.calendarId ? { calendarID: Number(CFG.acuity.calendarId) } : {}),
          firstName: b.firstName, lastName: b.lastName, email: b.email, phone: b.phone, timezone: b.timezone, ...(fields.length ? { fields } : {}),
        } });
      } catch (e) {
        log(`[${ref}] Acuity booking failed:`, e.status, e.message);
        const taken = e.status === 400 || e.status === 409 || e.status === 422;
        if (taken && /avail|time|slot/i.test(e.message)) return json(res, 409, { message: 'That time was just taken.', code: 'time_taken' });
        return json(res, 502, { message: 'We could not book that time right now.' });
      }
      when.acuityId = appointment.id;
      log(`[${ref}] Acuity appointment ${appointment.id} booked`);
    }

    let jobberResult = { status: 'skipped' };
    const t = await loadTokens();
    if (JOBBER_APP && t && t.refresh_token) {
      try {
        const r = await sendToJobber(b, when);
        jobberResult = { status: 'created', newClient: r.newClient };
        log(`[${ref}] Jobber request ${r.requestId} created${r.newClient ? ' with a new client' : ''}`);
      } catch (e) {
        jobberResult = { status: 'failed' };
        log(`[${ref}] Jobber request failed:`, e.message);
        // Keep the answers so nothing is lost; the office can enter them by hand.
        await mkdir(CFG.dataDir, { recursive: true });
        await appendFile(path.join(CFG.dataDir, 'jobber-failed.jsonl'), JSON.stringify({ at: new Date().toISOString(), ref, error: e.message, booking: b, acuityId: appointment?.id || null }) + '\n', { mode: 0o600 });
      }
    }

    return json(res, 200, {
      ok: true, ref, demo: !ACUITY_ON,
      manageUrl: appointment?.confirmationPage || null,
      jobber: jobberResult.status,
    });
  }

  // ---- Acuity appointment types with IDs and booking links, private ones included (office use only, protected by ADMIN_KEY)
  if (p === '/admin/acuity-types' || p === '/admin/acuity-types.json') {
    const asJson = p.endsWith('.json') || url.searchParams.get('format') === 'json';
    if (!isAdmin(url)) return asJson ? json(res, 403, { message: 'Admin key needed.' }) : send(res, 403, 'Add ?key=YOUR_ADMIN_KEY to the address.');
    if (!(CFG.acuity.user && CFG.acuity.key)) return asJson ? json(res, 400, { message: 'Acuity is not connected: set ACUITY_USER_ID and ACUITY_API_KEY.' }) : send(res, 400, 'Acuity is not connected: set ACUITY_USER_ID and ACUITY_API_KEY.');
    let list;
    try { list = await acuity('/appointment-types'); } catch (e) { return send(res, 502, 'Acuity did not answer: ' + e.message); }
    const types = acuityTypeRows(list, url.searchParams.get('q') || '');
    const noRef = { 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
    if (asJson) return send(res, 200, JSON.stringify({ owner: ACUITY_OWNER, count: types.length, types }), 'application/json; charset=utf-8', noRef);
    return send(res, 200, acuityTypesPage(types, url.searchParams.get('q') || ''), 'text/html; charset=utf-8', noRef);
  }

  // ---- Jobber connection (office use only, protected by ADMIN_KEY)
  if (p === '/jobber/connect') {
    if (!isAdmin(url)) return send(res, 403, 'Add ?key=YOUR_ADMIN_KEY to the address.');
    if (!JOBBER_APP) return send(res, 400, 'Set JOBBER_CLIENT_ID and JOBBER_CLIENT_SECRET first.');
    const state = crypto.randomBytes(16).toString('hex');
    pendingStates.set(state, Date.now());
    const auth = new URL(CFG.jobber.base + '/api/oauth/authorize');
    auth.searchParams.set('response_type', 'code');
    auth.searchParams.set('client_id', CFG.jobber.clientId);
    auth.searchParams.set('redirect_uri', redirectUri(req));
    auth.searchParams.set('state', state);
    return send(res, 302, '', 'text/plain', { Location: auth.toString() });
  }
  if (p === '/jobber/callback') {
    const state = url.searchParams.get('state'); const code = url.searchParams.get('code');
    const started = pendingStates.get(state); pendingStates.delete(state);
    if (!started || Date.now() - started > 15 * 60 * 1000 || !code) return send(res, 400, 'This sign-in link expired. Start again from /jobber/connect.');
    const t = await tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: redirectUri(req) });
    await saveTokens(t);
    log('Jobber connected');
    return send(res, 200, '<!doctype html><meta name="viewport" content="width=device-width"><body style="font:18px system-ui;padding:40px">Jobber is connected. You can close this tab.</body>', 'text/html; charset=utf-8');
  }
  if (p === '/jobber/status') {
    if (!isAdmin(url)) return json(res, 403, { message: 'Admin key needed.' });
    const t = await loadTokens();
    let account = null; let error = null;
    if (t && t.refresh_token) { try { account = (await jobber('{ account { id name } }')).account; } catch (e) { error = e.message; } }
    return json(res, 200, { app: JOBBER_APP, connected: Boolean(account), account, error, version: CFG.jobber.version, acuity: ACUITY_ON });
  }
  if (p === '/jobber/check') {
    if (!isAdmin(url)) return json(res, 403, { message: 'Admin key needed.' });
    const want = { ClientCreateInput: ['firstName', 'lastName', 'emails', 'phones', 'billingAddress'], PropertyCreateInput: ['properties'], RequestCreateInput: ['clientId', 'propertyId', 'title'], RequestCreateNoteInput: ['message'], JobCreateAttributes: [] };
    const q = `{ ${Object.keys(want).map((n, i) => `t${i}: __type(name: "${n}") { name inputFields { name } }`).join(' ')} }`;
    try {
      const d = await jobber(q); const report = {};
      Object.keys(want).forEach((n, i) => { const have = (d[`t${i}`]?.inputFields || []).map((f) => f.name); report[n] = { missing: want[n].filter((f) => !have.includes(f)), available: have }; });
      return json(res, 200, { version: CFG.jobber.version, report });
    } catch (e) { return json(res, 502, { error: e.message }); }
  }

  return json(res, 404, { message: 'Not found' });
}

// ---- Acuity type list for the office lookup page
const ACUITY_OWNER = env.ACUITY_OWNER_ID || '15437659';
const bookingLink = (id) => `https://app.acuityscheduling.com/schedule.php?owner=${encodeURIComponent(ACUITY_OWNER)}&appointmentType=${encodeURIComponent(id)}`;
// A type that books one person's calendar directly (staff use, not shown to customers)
function staffReason(t) {
  const cat = String(t.category || ''), name = String(t.name || '');
  if (/by trade partner/i.test(cat)) return 'Books one trade partner directly';
  if (/by equipment needed/i.test(cat)) return 'Staff picks by equipment needed';
  if (/\(schedule(v)?\)/i.test(name) || /schedulev/i.test(name)) return 'Manual scheduling tool';
  if (/carpenter estimate/i.test(cat) && /\((?:[A-Z]{1,3}|Dm)\)/.test(name)) return 'Books one estimator directly';
  return '';
}
function acuityTypeRows(list, q) {
  const words = String(q).toLowerCase().split(/\s+/).filter(Boolean);
  return (Array.isArray(list) ? list : []).map((t) => ({
    id: t.id, name: String(t.name || ''), price: t.price ?? '', minutes: Number(t.duration) || null,
    category: String(t.category || ''), private: Boolean(t.private), active: t.active !== false,
    staff: staffReason(t), description: stripHtml(t.description || ''), bookingUrl: t.schedulingUrl || bookingLink(t.id), link: bookingLink(t.id),
  })).filter((t) => words.every((w) => `${t.name} ${t.category} ${t.id}`.toLowerCase().includes(w)))
    .sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name) || a.id - b.id);
}
function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function acuityTypesPage(types, q) {
  const rows = types.map((t) => `<tr${t.staff ? ' class="staff"' : ''}><td><b>${esc(t.name)}</b><div class="sub">${esc(t.category)}${t.staff ? ' · <span class="tag">' + esc(t.staff) + '</span>' : ''}</div></td>`
    + `<td class="id"><code>${esc(t.id)}</code> <button type="button" data-copy="${esc(t.id)}">Copy</button></td>`
    + `<td>${t.price !== '' ? '$' + esc(t.price) : ''}</td><td>${t.minutes ? esc(t.minutes) + ' min' : ''}</td>`
    + `<td>${t.active ? (t.private ? 'Private' : 'Public') : 'Inactive'}</td>`
    + `<td><a href="${esc(t.link)}" target="_blank" rel="noopener noreferrer">Open booking page</a></td></tr>`).join('');
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>Acuity appointment types</title>
<style>body{font:16px/1.4 system-ui,sans-serif;margin:0;padding:24px;color:#1d1d1f}h1{font-size:24px;margin:0 0 6px}p{margin:0 0 14px;color:#555}
input{font:inherit;padding:10px 12px;width:min(520px,100%);border:1px solid #bbb;border-radius:8px}table{border-collapse:collapse;width:100%;margin-top:14px}
td,th{text-align:left;padding:10px 8px;border-bottom:1px solid #e5e5e5;vertical-align:top}th{font-size:13px;text-transform:uppercase;color:#666}
.sub{font-size:13px;color:#666;margin-top:2px}.tag{background:#fff2cc;padding:1px 6px;border-radius:4px;color:#6b5200}tr.staff b{color:#555}
code{font-size:15px}button{font:inherit;font-size:13px;padding:3px 8px;border:1px solid #bbb;border-radius:6px;background:#fff;cursor:pointer}a{color:#0b57d0}</style>
<h1>Acuity appointment types</h1><p>${types.length} types, straight from Acuity, private ones included. Highlighted ones book one person directly, for office use.</p>
<form method="get"><input type="hidden" name="key" value=""><input name="q" value="${esc(q)}" placeholder="Search by name, category or ID" autofocus></form>
<table><thead><tr><th>Type</th><th>ID</th><th>Price</th><th>Length</th><th>Shown</th><th>Check it</th></tr></thead><tbody>${rows}</tbody></table>
<script>
const k=new URLSearchParams(location.search).get('key')||'';document.querySelector('input[name=key]').value=k;
document.addEventListener('click',e=>{const b=e.target.closest('[data-copy]');if(!b)return;navigator.clipboard&&navigator.clipboard.writeText(b.dataset.copy).then(()=>{b.textContent='Copied';setTimeout(()=>b.textContent='Copy',1200)})});
</script></html>`;
}

// the office key, from the address (?key=) or the x-admin-key header the office pages send
function isAdminReq(req, url) {
  const k = String(req.headers['x-admin-key'] || url.searchParams.get('key') || '');
  return Boolean(CFG.adminKey) && k.length === CFG.adminKey.length && crypto.timingSafeEqual(Buffer.from(k), Buffer.from(CFG.adminKey));
}
function isAdmin(url) {
  const k = url.searchParams.get('key') || '';
  return Boolean(CFG.adminKey) && k.length === CFG.adminKey.length && crypto.timingSafeEqual(Buffer.from(k), Buffer.from(CFG.adminKey));
}
function redirectUri(req) { return (CFG.publicUrl || `http://${req.headers.host}`) + '/jobber/callback'; }

function send(res, status, body, type = 'text/plain; charset=utf-8', extra = {}) {
  res.writeHead(status, {
    'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', ...extra,
  });
  res.end(body);
}
function json(res, status, obj) { send(res, status, JSON.stringify(obj), 'application/json; charset=utf-8', { 'Cache-Control': 'no-store' }); }

const server = http.createServer((req, res) => {
  handle(req, res).catch((e) => {
    log('Unexpected error:', e.status || '', e.message);
    if (!res.headersSent) json(res, e.status && e.status < 500 ? e.status : 500, { message: e.status === 413 ? 'Too much data.' : 'Something went wrong.' });
  });
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  server.listen(CFG.port, () => log(`Booking server on port ${CFG.port}. Acuity ${ACUITY_ON ? 'on' : 'off (sample times)'}, Jobber app ${JOBBER_APP ? 'set' : 'not set'}, marketplace at /marketplace.`));
}
export { server };
