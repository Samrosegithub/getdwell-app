// Runs the booking server against stand-in Acuity and Jobber servers and checks every step.
// Usage: npm test
import http from 'node:http';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const log = [];
let pass = 0;
async function check(name, fn) { await fn(); pass++; console.log('  ok', name); }

// ---------- stand-in Acuity ----------
const acuityCalls = [];
let acuityTaken = false;
const acuity = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'); let body = '';
  for await (const c of req) body += c;
  acuityCalls.push({ method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), body: body ? JSON.parse(body) : null, auth: req.headers.authorization });
  const send = (s, o) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (req.headers.authorization !== 'Basic ' + Buffer.from('111:secret').toString('base64')) return send(401, { message: 'Unauthorized' });
  if (url.pathname === '/api/v1/appointment-types') return send(200, [{ id: 42, name: 'Free Project Consultation', duration: 30, description: '<p>We talk through your project.</p>' }]);
  if (url.pathname === '/api/v1/availability/dates') return send(200, [{ date: '2026-12-21' }, { date: '2026-12-22' }]);
  if (url.pathname === '/api/v1/availability/times') return send(200, [{ time: '2026-12-21T09:00:00-0600', slotsAvailable: 1 }, { time: '2026-12-21T13:30:00-0600', slotsAvailable: 1 }]);
  if (url.pathname === '/api/v1/appointments' && req.method === 'POST') {
    if (acuityTaken) return send(400, { status_code: 400, message: 'The time 2026-12-21 9:00am is not available.', error: 'invalid_datetime' });
    return send(200, { id: 9001, datetime: JSON.parse(body).datetime, confirmationPage: 'https://app.acuityscheduling.com/schedule.php?owner=1&action=appt&id[]=abc' });
  }
  send(404, { message: 'nope' });
});

// ---------- stand-in Jobber ----------
const jobberCalls = [];
let jobber401Once = false;
let jobberRequestError = false;
let refreshCount = 0;
let knownEmail = null;
const jobber = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'); let body = '';
  for await (const c of req) body += c;
  const send = (s, o) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (url.pathname === '/api/oauth/token') {
    const f = Object.fromEntries(new URLSearchParams(body));
    jobberCalls.push({ op: 'token', grant: f.grant_type, refresh: f.refresh_token, code: f.code });
    assert.equal(f.client_id, 'jid'); assert.equal(f.client_secret, 'jsecret');
    if (f.grant_type === 'refresh_token') { refreshCount++; return send(200, { access_token: 'access-' + refreshCount, refresh_token: 'refresh-' + (refreshCount + 1), expires_in: 3600 }); }
    if (f.grant_type === 'authorization_code' && f.code === 'good-code') return send(200, { access_token: 'access-auth', refresh_token: 'refresh-auth', expires_in: 3600 });
    return send(400, { error: 'invalid_grant' });
  }
  if (url.pathname === '/api/graphql') {
    const { query, variables } = JSON.parse(body);
    const op = (query.match(/(?:query|mutation)\s+(\w+)/) || [])[1] || (query.includes('__type') ? 'Introspect' : 'Account');
    jobberCalls.push({ op, variables, token: req.headers.authorization, version: req.headers['x-jobber-graphql-version'] });
    if (jobber401Once) { jobber401Once = false; return send(401, { message: 'expired' }); }
    if (op === 'FindClient') return send(200, { data: { clients: { nodes: knownEmail && variables.q === knownEmail ? [{ id: 'C-OLD', emails: [{ address: knownEmail }] }] : [] } } });
    if (op === 'NewClient') return send(200, { data: { clientCreate: { client: { id: 'C-NEW' }, userErrors: [] } } });
    if (op === 'NewProperty') return send(200, { data: { propertyCreate: { properties: [{ id: 'P-1' }], userErrors: [] } } });
    if (op === 'NewRequest') return send(200, { data: { requestCreate: jobberRequestError ? { request: null, userErrors: [{ message: 'Title is too long', path: ['input', 'title'] }] } : { request: { id: 'R-1', jobberWebUri: 'https://secure.getjobber.com/requests/1' }, userErrors: [] } } });
    if (op === 'NewNote') return send(200, { data: { requestCreateNote: { userErrors: [] } } });
    if (op === 'Introspect') return send(200, { data: { t0: { inputFields: [{ name: 'firstName' }, { name: 'lastName' }, { name: 'emails' }, { name: 'phones' }, { name: 'billingAddress' }] }, t1: { inputFields: [{ name: 'properties' }] }, t2: { inputFields: [{ name: 'clientId' }, { name: 'title' }] }, t3: { inputFields: [{ name: 'message' }] } } });
    return send(200, { data: { account: { id: 'A1', name: 'Get Dwell' } } });
  }
  send(404, {});
});

function listen(s) { return new Promise((r) => s.listen(0, '127.0.0.1', () => r(s.address().port))); }
async function startServer(extraEnv) {
  const port = 20000 + Math.floor(Math.random() * 20000);
  const child = spawn(process.execPath, [path.join(HERE, '..', 'server.js')], { env: { ...process.env, PORT: String(port), ...extraEnv }, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.on('data', (d) => log.push(String(d))); child.stderr.on('data', (d) => log.push(String(d)));
  for (let i = 0; i < 50; i++) { try { await fetch(`http://127.0.0.1:${port}/health`); return { child, base: `http://127.0.0.1:${port}` }; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  throw new Error('server did not start\n' + log.join(''));
}
const post = (base, p, obj) => fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(obj) });
const booking = (o = {}) => ({ datetime: '2026-12-21T09:00:00-0600', timezone: 'America/Chicago', firstName: 'Margaret', lastName: 'Lee', email: 'margaret@example.com', phone: '(847) 555-0134', emailOptIn: true, street1: '512 Elm St', street2: '', city: 'Winnetka', state: 'IL', zip: '60093', service: 'Bathroom Remodeling & Renovation', details: 'Redo the upstairs bathroom, new tile and vanity.', referral: 'Google', ...o });

const aPort = await listen(acuity); const jPort = await listen(jobber);
const dataDir = await mkdtemp(path.join(tmpdir(), 'gd-booking-'));
const { child, base } = await startServer({
  ACUITY_BASE_URL: `http://127.0.0.1:${aPort}/api/v1`, ACUITY_USER_ID: '111', ACUITY_API_KEY: 'secret', ACUITY_APPOINTMENT_TYPE_ID: '42',
  ACUITY_FIELD_MAP: '{"details": 777}',
  JOBBER_BASE_URL: `http://127.0.0.1:${jPort}`, JOBBER_CLIENT_ID: 'jid', JOBBER_CLIENT_SECRET: 'jsecret', JOBBER_REFRESH_TOKEN: 'refresh-1',
  ADMIN_KEY: 'admin-key-123', DATA_DIR: dataDir, PUBLIC_URL: 'https://book.example.com',
});

try {
  console.log('Booking server tests');
  await check('serves the booking page', async () => {
    const r = await fetch(base + '/'); assert.equal(r.status, 200); assert.match(await r.text(), /Select a Date|Get Dwell/);
  });
  await check('config reads the Acuity appointment type', async () => {
    const j = await (await fetch(base + '/api/config')).json();
    assert.equal(j.service, 'getdwell-booking'); assert.equal(j.acuity, true); assert.equal(j.jobber, true);
    assert.equal(j.type.name, 'Free Project Consultation'); assert.equal(j.type.duration, 30); assert.equal(j.type.description, 'We talk through your project.');
  });
  await check('open days come from Acuity with the right type and time zone', async () => {
    const j = await (await fetch(base + '/api/dates?month=2026-12&timezone=America/New_York')).json();
    assert.deepEqual(j.dates, ['2026-12-21', '2026-12-22']);
    const c = acuityCalls.find((x) => x.path === '/api/v1/availability/dates');
    assert.equal(c.query.appointmentTypeID, '42'); assert.equal(c.query.month, '2026-12'); assert.equal(c.query.timezone, 'America/New_York');
  });
  await check('open times come from Acuity', async () => {
    const j = await (await fetch(base + '/api/times?date=2026-12-21&timezone=America/Chicago')).json();
    assert.deepEqual(j.times, ['2026-12-21T09:00:00-0600', '2026-12-21T13:30:00-0600']);
  });
  await check('bad input is refused', async () => {
    assert.equal((await fetch(base + '/api/dates?month=12-2026')).status, 400);
    assert.equal((await fetch(base + '/api/times?date=2026-12-21&timezone=Mars/Base')).status, 400);
    const r = await post(base, '/api/book', booking({ email: 'nope', zip: '12' }));
    assert.equal(r.status, 400); assert.match((await r.json()).message, /email.*ZIP/);
  });
  await check('a booking creates the Acuity appointment and a new Jobber client, property, request and note', async () => {
    const r = await post(base, '/api/book', booking()); const j = await r.json();
    assert.equal(r.status, 200, JSON.stringify(j)); assert.equal(j.ok, true); assert.equal(j.jobber, 'created');
    assert.equal(j.manageUrl, 'https://app.acuityscheduling.com/schedule.php?owner=1&action=appt&id[]=abc');
    const appt = acuityCalls.find((x) => x.path === '/api/v1/appointments').body;
    assert.equal(appt.datetime, '2026-12-21T09:00:00-0600'); assert.equal(appt.appointmentTypeID, 42); assert.equal(appt.email, 'margaret@example.com');
    assert.deepEqual(appt.fields, [{ id: 777, value: 'Redo the upstairs bathroom, new tile and vanity.' }]);
    const ops = jobberCalls.map((c) => c.op);
    assert.deepEqual(ops, ['token', 'FindClient', 'NewClient', 'NewProperty', 'NewRequest', 'NewNote']);
    assert.equal(jobberCalls[0].refresh, 'refresh-1');
    const nc = jobberCalls.find((c) => c.op === 'NewClient');
    assert.equal(nc.token, 'Bearer access-1'); assert.equal(nc.version, '2025-04-16');
    assert.deepEqual(nc.variables.input.emails, [{ description: 'MAIN', primary: true, address: 'margaret@example.com' }]);
    assert.equal(nc.variables.input.billingAddress.postalCode, '60093');
    const np = jobberCalls.find((c) => c.op === 'NewProperty');
    assert.equal(np.variables.clientId, 'C-NEW'); assert.equal(np.variables.input.properties[0].address.city, 'Winnetka');
    const nr = jobberCalls.find((c) => c.op === 'NewRequest');
    assert.deepEqual(nr.variables.input, { clientId: 'C-NEW', propertyId: 'P-1', title: 'Bathroom Remodeling & Renovation consultation, Dec 21, 9:00 AM' });
    const nn = jobberCalls.find((c) => c.op === 'NewNote');
    assert.match(nn.variables.input.message, /Monday, December 21, 2026 at 9:00 AM CST \(Acuity #9001\)/);
    assert.match(nn.variables.input.message, /What they need done: Redo the upstairs bathroom/);
    assert.match(nn.variables.input.message, /Heard about us: Google/);
  });
  await check('the rotated Jobber sign-in is saved', async () => {
    const t = JSON.parse(await readFile(path.join(dataDir, 'jobber-tokens.json'), 'utf8'));
    assert.equal(t.access_token, 'access-1'); assert.equal(t.refresh_token, 'refresh-2');
  });
  await check('a returning customer is matched by email (no duplicate client)', async () => {
    jobberCalls.length = 0; knownEmail = 'margaret@example.com';
    const j = await (await post(base, '/api/book', booking())).json();
    assert.equal(j.jobber, 'created');
    assert.deepEqual(jobberCalls.map((c) => c.op), ['FindClient', 'NewProperty', 'NewRequest', 'NewNote']);
    assert.equal(jobberCalls.find((c) => c.op === 'NewRequest').variables.input.clientId, 'C-OLD');
  });
  await check('an expired Jobber sign-in is refreshed and the call retried', async () => {
    jobberCalls.length = 0; jobber401Once = true;
    const j = await (await post(base, '/api/book', booking({ email: 'new2@example.com' }))).json();
    assert.equal(j.jobber, 'created');
    const ops = jobberCalls.map((c) => c.op);
    assert.deepEqual(ops.slice(0, 3), ['FindClient', 'token', 'FindClient']);
    assert.equal(jobberCalls[1].refresh, 'refresh-2');
  });
  await check('if Jobber refuses, the booking still succeeds and the answers are saved', async () => {
    jobberRequestError = true;
    const j = await (await post(base, '/api/book', booking({ email: 'new3@example.com' }))).json();
    jobberRequestError = false;
    assert.equal(j.ok, true); assert.equal(j.jobber, 'failed');
    const saved = (await readFile(path.join(dataDir, 'jobber-failed.jsonl'), 'utf8')).trim().split('\n').map((l) => JSON.parse(l));
    assert.equal(saved.at(-1).booking.email, 'new3@example.com'); assert.match(saved.at(-1).error, /Title is too long/); assert.equal(saved.at(-1).acuityId, 9001);
  });
  await check('a time taken in the meantime returns "time taken"', async () => {
    acuityTaken = true; jobberCalls.length = 0;
    const r = await post(base, '/api/book', booking({ email: 'late@example.com' }));
    acuityTaken = false;
    assert.equal(r.status, 409); assert.equal((await r.json()).code, 'time_taken');
    assert.equal(jobberCalls.length, 0, 'no Jobber request when the time was not booked');
  });
  await check('the hidden spam field stops bots quietly', async () => {
    const before = acuityCalls.length;
    const j = await (await post(base, '/api/book', booking({ website: 'http://spam' }))).json();
    assert.equal(j.ok, true); assert.equal(acuityCalls.length, before);
  });
  await check('office pages need the admin key', async () => {
    assert.equal((await fetch(base + '/jobber/status')).status, 403);
    assert.equal((await fetch(base + '/jobber/connect?key=wrong-key-1234')).status, 403);
    const s = await (await fetch(base + '/jobber/status?key=admin-key-123')).json();
    assert.equal(s.connected, true); assert.equal(s.account.name, 'Get Dwell');
    const c = await (await fetch(base + '/jobber/check?key=admin-key-123')).json();
    assert.deepEqual(c.report.RequestCreateInput.missing, ['propertyId']);
  });
  await check('connecting Jobber: sign-in link, return trip and saved sign-in', async () => {
    const r = await fetch(base + '/jobber/connect?key=admin-key-123', { redirect: 'manual' });
    assert.equal(r.status, 302);
    const loc = new URL(r.headers.get('location'));
    assert.equal(loc.pathname, '/api/oauth/authorize'); assert.equal(loc.searchParams.get('client_id'), 'jid');
    assert.equal(loc.searchParams.get('redirect_uri'), 'https://book.example.com/jobber/callback');
    assert.equal((await fetch(base + '/jobber/callback?code=good-code&state=forged')).status, 400);
    const ok = await fetch(base + `/jobber/callback?code=good-code&state=${loc.searchParams.get('state')}`);
    assert.equal(ok.status, 200);
    const t = JSON.parse(await readFile(path.join(dataDir, 'jobber-tokens.json'), 'utf8'));
    assert.equal(t.refresh_token, 'refresh-auth');
  });
  await check('too many bookings from one address are slowed down', async () => {
    let last = 0; for (let i = 0; i < 6; i++) last = (await post(base, '/api/book', booking({ email: `x${i}@example.com` }))).status;
    assert.equal(last, 429);
  });
  console.log(`\n${pass} checks passed`);
} catch (e) {
  console.error('\nFAILED:', e.message, '\n--- server log ---\n' + log.join(''));
  process.exitCode = 1;
} finally {
  child.kill(); acuity.close(); jobber.close();
}
