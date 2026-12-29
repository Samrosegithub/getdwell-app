// Marketplace "Book online": runs the server against stand-in Acuity and Stripe servers.
// Usage: node test/marketplace-tests.mjs
import http from 'node:http';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';

const HERE = path.dirname(fileURLToPath(import.meta.url));
let pass = 0;
async function check(name, fn) { await fn(); pass++; console.log('  ok', name); }

// ---------- stand-in Acuity ----------
const acuityCalls = [];
let taken = false;
const acuity = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'); let body = '';
  for await (const c of req) body += c;
  const call = { method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), body: body ? JSON.parse(body) : null };
  acuityCalls.push(call);
  const send = (s, o) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (req.headers.authorization !== 'Basic ' + Buffer.from('111:secret').toString('base64')) return send(401, { message: 'Unauthorized' });
  if (url.pathname === '/api/v1/appointment-types') return send(200, [{ id: 47065648, name: 'Professional Craftsperson - 2 hours (TN)', price: '349.00', duration: 120, description: 'Fresh from Acuity: two-hour minimum.', formIDs: [1149236] }, { id: 99999, name: 'Unused type', price: '1.00', duration: 30, description: 'x' }, { id: 73352782, name: 'Professional Carpenter -2 hour minimum (R)', price: '349.00', duration: 120, category: 'Schedule a Carpenter (By Trade Partner)', private: true, description: '<b>Staff</b> & co' }]);
  if (url.pathname === '/api/v1/availability/dates') return send(200, [{ date: '2026-12-22' }, { date: '2026-12-23' }]);
  if (url.pathname === '/api/v1/availability/times') return send(200, [{ time: '2026-12-22T08:00:00-0600', slotsAvailable: 1 }, { time: '2026-12-22T10:00:00-0600', slotsAvailable: 1 }]);
  if (url.pathname === '/api/v1/appointments' && req.method === 'POST') {
    if (taken) return send(400, { status_code: 400, message: 'The time 2026-12-22 8:00am is not available.', error: 'invalid_datetime' });
    return send(200, { id: 5551, datetime: call.body.datetime, calendarID: 7, calendar: 'Mike R.', confirmationPage: 'https://app.acuityscheduling.com/schedule.php?owner=15437659&action=appt&id[]=x' });
  }
  if (/^\/api\/v1\/appointments\/\d+$/.test(url.pathname) && req.method === 'PUT') return send(200, { id: Number(url.pathname.split('/').pop()), notes: call.body.notes });
  send(404, { message: 'nope' });
});

// ---------- stand-in Stripe ----------
const stripeCalls = [];
const intents = {};
let siN = 0;
const stripe = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'); let body = '';
  for await (const c of req) body += c;
  const form = Object.fromEntries(new URLSearchParams(body));
  stripeCalls.push({ method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), form, auth: req.headers.authorization });
  const send = (s, o) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (req.headers.authorization !== 'Bearer sk_test_123') return send(401, { error: { message: 'Invalid API Key' } });
  if (url.pathname === '/v1/customers' && req.method === 'GET') return send(200, { data: url.searchParams.get('email') === 'old@example.com' ? [{ id: 'cus_old' }] : [] });
  if (url.pathname === '/v1/customers' && req.method === 'POST') return send(200, { id: 'cus_new' });
  if (url.pathname === '/v1/setup_intents' && req.method === 'POST') {
    const id = 'seti_' + (++siN);
    intents[id] = { id, status: 'requires_payment_method', customer: form.customer, client_secret: id + '_secret_x', metadata: { email: form['metadata[email]'] } };
    return send(200, intents[id]);
  }
  const m = url.pathname.match(/^\/v1\/setup_intents\/(seti_\w+)$/);
  if (m && intents[m[1]]) {
    if (req.method === 'POST') { for (const [k, v] of Object.entries(form)) { const mm = k.match(/^metadata\[(.+)\]$/); if (mm) intents[m[1]].metadata[mm[1]] = v; } }
    const si = intents[m[1]];
    return send(200, { ...si, payment_method: si.status === 'succeeded' ? { id: 'pm_1', type: 'card', card: { brand: 'visa', last4: '4242' } } : null });
  }
  if (/^\/v1\/customers\/cus_\w+$/.test(url.pathname) && req.method === 'POST') return send(200, { id: url.pathname.split('/').pop() });
  send(404, { error: { message: 'nope' } });
});

// ---------- stand-in Jobber ----------
const jobberCalls = [];
const jobberSrv = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'); let body = '';
  for await (const c of req) body += c;
  const send = (s, o) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (url.pathname === '/api/oauth/token') return send(200, { access_token: 'jat', refresh_token: 'jrt2', expires_in: 3600 });
  if (url.pathname === '/api/graphql') {
    const j = JSON.parse(body); const name = (j.query.match(/(?:query|mutation) (\w+)/) || [])[1];
    jobberCalls.push({ name, variables: j.variables, auth: req.headers.authorization });
    const data = {
      FindClient: { clients: { nodes: [] } },
      NewClient: { clientCreate: { client: { id: 'C1' }, userErrors: [] } },
      NewProperty: { propertyCreate: { properties: [{ id: 'P1' }], userErrors: [] } },
      NewRequest: { requestCreate: { request: { id: 'R1', jobberWebUri: 'https://secure.getjobber.com/requests/1' }, userErrors: [] } },
      NewNote: { requestCreateNote: { userErrors: [] } },
    }[name];
    return send(200, { data });
  }
  send(404, {});
});

function listen(s) { return new Promise((r) => s.listen(0, '127.0.0.1', () => r(s.address().port))); }
const aPort = await listen(acuity), sPort = await listen(stripe), jPort = await listen(jobberSrv);
const dataDir = await mkdtemp(path.join(tmpdir(), 'mkt-'));
const port = 18000 + Math.floor(Math.random() * 1000);
const child = spawn(process.execPath, [path.join(HERE, '..', 'server.js')], { env: { ...process.env, PORT: String(port),
  ACUITY_BASE_URL: `http://127.0.0.1:${aPort}/api/v1`, ACUITY_USER_ID: '111', ACUITY_API_KEY: 'secret',
  STRIPE_BASE_URL: `http://127.0.0.1:${sPort}`, STRIPE_SECRET_KEY: 'sk_test_123', STRIPE_PUBLISHABLE_KEY: 'pk_test_abc',
  JOBBER_BASE_URL: `http://127.0.0.1:${jPort}`, JOBBER_CLIENT_ID: 'jid', JOBBER_CLIENT_SECRET: 'jsec', JOBBER_REFRESH_TOKEN: 'jrt1', DATA_DIR: dataDir, ADMIN_KEY: 'office-test-key',
}, stdio: ['ignore', 'pipe', 'pipe'] });
let out = ''; child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { out += d; });
await new Promise((r) => { const t = setInterval(() => { if (out.includes('Booking server on port')) { clearInterval(t); r(); } }, 50); });
const base = `http://127.0.0.1:${port}`;
const get = async (p) => { const r = await fetch(base + p); return { status: r.status, body: await r.json().catch(() => null), text: r.headers.get('content-type') } };
const post = async (p, o) => { const r = await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(o) }); return { status: r.status, body: await r.json() }; };
const who = { firstName: 'Margaret', lastName: 'Ellis', email: 'Margaret@example.com', phone: '847-555-0100' };
const job = { ...who, street: '12 Elm St', city: 'Wilmette', datetime: '2026-12-22T08:00:00-0600', answers: { desc: 'Hang a TV and fix a door', heard: 'Google', notes: 'Park in the driveway' } };

try {
  await check('the marketplace page is served with the API and the Stripe key filled in', async () => {
    const r = await fetch(base + '/marketplace/'); const html = await r.text();
    assert.equal((await fetch(base + '/marketplace', { redirect: 'manual' })).status, 301);
    assert.equal((await fetch(base + '/marketplace/best-of.png')).status, 200);
    assert.equal(r.status, 200);
    assert.ok(html.includes('window.DWELL_API="/api/mkt"') && html.includes('window.DWELL_STRIPE_PK="pk_test_abc"'));
    const ic = await fetch(base + '/marketplace/icons/repair-handyman-services.svg'); assert.equal(ic.status, 200);
    const bad = await fetch(base + '/marketplace/icons/..%2Fserver.js'); assert.notEqual(bad.status, 200);
  });
  await check('open days use the Handyman type for the North Shore (Wilmette)', async () => {
    const r = await get('/api/mkt/dates?kind=handy&zip=60091&month=2026-12');
    assert.deepEqual(r.body.dates, ['2026-12-22', '2026-12-23']);
    const c = acuityCalls.at(-1); assert.equal(c.query.appointmentTypeID, '47065648'); assert.equal(c.query.timezone, 'America/Chicago');
  });
  await check('Chicago zips use the Chicago Handyman type, Glenview its own', async () => {
    await get('/api/mkt/times?kind=handy&zip=60614&date=2026-12-22'); assert.equal(acuityCalls.at(-1).query.appointmentTypeID, '47065690');
    await get('/api/mkt/times?kind=handy&zip=60025&date=2026-12-22'); assert.equal(acuityCalls.at(-1).query.appointmentTypeID, '49406610');
  });
  await check('appointment type descriptions come from Acuity and only for types in use', async () => {
    let r; for (let n = 0; n < 20; n++) { r = await get('/api/mkt/types'); if (r.body['47065648'] && /Fresh/.test(r.body['47065648'].description)) break; await new Promise((ok) => setTimeout(ok, 50)); }
    assert.equal(r.body['47065648'].description, 'Fresh from Acuity: two-hour minimum.');
    assert.ok(!r.body['99999']); assert.ok(r.body['37636341'] && r.body['37636341'].description.length > 20);
  });
  await check('times come back from Acuity', async () => {
    const r = await get('/api/mkt/times?kind=elec&zip=60091&date=2026-12-22');
    assert.equal(r.body.times.length, 2); assert.equal(acuityCalls.at(-1).query.appointmentTypeID, '47065734');
  });
  await check('each of the 5 service areas uses its own type (master list)', async () => {
    const typeFor = async (kind, zip) => { const r = await get(`/api/mkt/times?kind=${kind}&zip=${zip}&date=2026-12-22`); return r.body.code || acuityCalls.at(-1).query.appointmentTypeID; };
    // Northshore, Chicagoland, Less than 20 min, 20-40 min, Greater than 40 min
    assert.deepEqual([await typeFor('handy', '60091'), await typeFor('handy', '60657'), await typeFor('handy', '60025'), await typeFor('handy', '60062'), await typeFor('handy', '60010')],
      ['47065648', '47065690', '49406610', '49406417', '64462217']);
    assert.deepEqual([await typeFor('carp', '60201'), await typeFor('carp', '60302'), await typeFor('carp', '60077'), await typeFor('carp', '60004'), await typeFor('carp', '60067')],
      ['6104291', '47065521', '49406395', '47065581', 'not_offered']);
    assert.deepEqual([await typeFor('chore', '60093'), await typeFor('chore', '60618'), await typeFor('chore', '60053'), await typeFor('chore', '60089'), await typeFor('chore', '60014')],
      ['55839414', '58801012', '56481505', 'not_offered', '58800997']);
    assert.equal(await typeFor('handy', '60104'), '47065690'); // near west is part of Chicagoland now
    assert.equal(await typeFor('handy', '60623'), '47065690'); // added in the master list
    assert.equal(await typeFor('mail', '60010'), '40528316'); assert.equal(await typeFor('mailnew', '60010'), '62522379');
    assert.equal(await typeFor('base', '60091'), '37636284'); assert.equal(await typeFor('wha', '60623'), '85083215');
  });
  await check('zips not on any list follow the Greater than 40 min rules; area gaps and services with no type yet are refused clearly', async () => {
    const typeFor = async (kind, zip) => { const r = await get(`/api/mkt/times?kind=${kind}&zip=${zip}&date=2026-12-22`); return r.body.code || acuityCalls.at(-1).query.appointmentTypeID; };
    assert.equal(await typeFor('handy', '53140'), '64462217'); // falls back to Greater than 40 min: the TF handyperson type
    assert.equal((await get('/api/mkt/dates?kind=carp&zip=53140&month=2026-12')).body.code, 'not_offered'); // no carpenter type there
    assert.equal(await typeFor('chore', '60002'), '58800997'); // not in the 5 areas: the Greater than 40 min chore type, as on getdwell.com
    assert.equal(await typeFor('elec', '53140'), '47065734');
    assert.equal((await get('/api/mkt/dates?kind=base&zip=60614&month=2026-12')).body.code, 'not_offered'); // Northshore only
    assert.equal(await typeFor('handy', '60010'), '64462217'); // Greater than 40 min handyman, linked 2026-12-28
    assert.equal(await typeFor('drone', '60091'), '34596234'); assert.equal(await typeFor('fence', '60614'), '13507991');
    assert.equal(await typeFor('atticA', '60091'), '34596479'); assert.equal((await get('/api/mkt/dates?kind=atticA&zip=60010&month=2026-12')).body.code, 'not_offered'); // no attic type over 40 min
    for (const k of ['plumb', 'press', 'winwash', 'doors', 'duct'])
      assert.equal((await get(`/api/mkt/dates?kind=${k}&zip=60091&month=2026-12`)).body.code, 'not_online', k);
    assert.equal((await get('/api/mkt/dates?kind=nope&zip=60091&month=2026-12')).body.code, 'bad_kind');
  });
  let si;
  await check('saving a card makes a Stripe customer and a SetupIntent, and charges nothing', async () => {
    const r = await post('/api/mkt/card-setup', { kind: 'handy', zip: '60091', ...who });
    assert.equal(r.status, 200); si = r.body.setupIntentId; assert.ok(r.body.clientSecret.startsWith(si));
    const made = stripeCalls.find((c) => c.path === '/v1/setup_intents' && c.method === 'POST');
    assert.equal(made.form.usage, 'off_session'); assert.equal(made.form['metadata[email]'], 'margaret@example.com');
    assert.ok(!stripeCalls.some((c) => /payment_intents|charges/.test(c.path)));
  });
  await check('booking is refused until the card is really saved', async () => {
    const r = await post('/api/mkt/book', { kind: 'handy', zip: '60091', ...job, setupIntentId: si });
    assert.equal(r.status, 402); assert.equal(r.body.code, 'card_not_saved');
    const r2 = await post('/api/mkt/book', { kind: 'handy', zip: '60091', ...job });
    assert.equal(r2.body.code, 'card_needed');
  });
  await check('a paid booking lands in Acuity as a client booking with the form answers, then staff notes', async () => {
    intents[si].status = 'succeeded';
    const before = acuityCalls.length;
    const r = await post('/api/mkt/book', { kind: 'handy', zip: '60091', ...job, setupIntentId: si });
    assert.equal(r.status, 200); assert.equal(r.body.id, 5551); assert.deepEqual(r.body.card, { brand: 'visa', last4: '4242' });
    const [bookCall, notesCall] = acuityCalls.slice(before);
    assert.equal(bookCall.method, 'POST'); assert.equal(bookCall.path, '/api/v1/appointments');
    assert.equal(bookCall.query.admin, undefined, 'not booked as admin, so Acuity sends its usual notifications');
    assert.equal(bookCall.query.noEmail, undefined, 'confirmation emails stay on');
    assert.equal(bookCall.body.appointmentTypeID, 47065648); assert.equal(bookCall.body.calendarID, undefined, 'Acuity assigns the staff calendar');
    assert.equal(bookCall.body.phone, '847-555-0100');
    const f = Object.fromEntries(bookCall.body.fields.map((x) => [x.id, x.value]));
    assert.equal(f[18853494], '12 Elm St, Wilmette, IL 60091'); assert.equal(f[6251451], 'Hang a TV and fix a door'); assert.equal(f[6251453], 'Google');
    assert.equal(notesCall.method, 'PUT'); assert.equal(notesCall.query.admin, 'true');
    assert.match(notesCall.body.notes, /visa ending 4242 \(customer cus_new\)/); assert.match(notesCall.body.notes, /Park in the driveway/);
    const cust = stripeCalls.find((c) => c.path === '/v1/customers/cus_new');
    assert.equal(cust.form['invoice_settings[default_payment_method]'], 'pm_1'); assert.equal(intents[si].metadata.acuity_appointment_id, '5551');
    assert.equal(r.body.jobber, 'created');
  });
  await check('the booking also lands in Jobber: client, property, and a request with the visit and every answer', async () => {
    const names = jobberCalls.map((c) => c.name);
    assert.deepEqual(names.slice(0, 5), ['FindClient', 'NewClient', 'NewProperty', 'NewRequest', 'NewNote']);
    const cl = jobberCalls[1].variables.input; assert.equal(cl.emails[0].address, 'Margaret@example.com'); assert.equal(cl.billingAddress.postalCode, '60091');
    const rq = jobberCalls[3].variables.input; assert.match(rq.title, /^Handyman visit booked online, Dec 22, 8:00/);
    const note = jobberCalls[4].variables.input.message;
    assert.match(note, /Acuity #5551/); assert.match(note, /visa ending 4242 \(customer cus_new\)/); assert.match(note, /Hang a TV and fix a door/); assert.match(note, /Heard about us: Google/);
  });
  await check('the same saved card cannot book a second appointment', async () => {
    const r = await post('/api/mkt/book', { kind: 'handy', zip: '60091', ...job, setupIntentId: si });
    assert.equal(r.body.code, 'card_used');
  });
  await check('a card saved for someone else is refused', async () => {
    const r1 = await post('/api/mkt/card-setup', { kind: 'handy', zip: '60091', ...who }); intents[r1.body.setupIntentId].status = 'succeeded';
    const r = await post('/api/mkt/book', { kind: 'handy', zip: '60091', ...job, email: 'someone@else.com', setupIntentId: r1.body.setupIntentId });
    assert.equal(r.body.code, 'card_mismatch');
  });
  await check('Whole Home Assessment uses its own form questions', async () => {
    const r1 = await post('/api/mkt/card-setup', { kind: 'wha', zip: '60614', ...who }); intents[r1.body.setupIntentId].status = 'succeeded';
    const before = acuityCalls.length;
    const r = await post('/api/mkt/book', { kind: 'wha', zip: '60614', ...job, city: 'Chicago', answers: { age: '1920', years: '5', goals: 'Plan repairs' }, setupIntentId: r1.body.setupIntentId });
    assert.equal(r.status, 200);
    const c = acuityCalls[before]; assert.equal(c.body.appointmentTypeID, 85083215);
    const f = Object.fromEntries(c.body.fields.map((x) => [x.id, x.value]));
    assert.equal(f[17748196], 'Chicago'); assert.equal(f[12298926], '1920'); assert.equal(f[12298931], 'Plan repairs');
  });
  await check('a time taken in the meantime says so, and the card can be used for another time', async () => {
    const r1 = await post('/api/mkt/card-setup', { kind: 'elec', zip: '60091', ...who }); intents[r1.body.setupIntentId].status = 'succeeded';
    taken = true; const r = await post('/api/mkt/book', { kind: 'elec', zip: '60091', ...job, setupIntentId: r1.body.setupIntentId });
    assert.equal(r.status, 409); assert.equal(r.body.code, 'time_taken');
    taken = false; const ok = await post('/api/mkt/book', { kind: 'elec', zip: '60091', ...job, setupIntentId: r1.body.setupIntentId });
    assert.equal(ok.status, 200);
  });
  await check('missing answers are listed', async () => {
    const r = await post('/api/mkt/book', { kind: 'handy', zip: '60091', ...job, answers: {}, city: '' });
    assert.equal(r.status, 400); assert.match(r.body.message, /city.*what you need done.*how you heard/);
  });
  await check('without Stripe keys, card steps say to call instead of failing silently', async () => {
    const p2 = port + 1;
    const c2 = spawn(process.execPath, [path.join(HERE, '..', 'server.js')], { env: { ...process.env, PORT: String(p2), ACUITY_BASE_URL: `http://127.0.0.1:${aPort}/api/v1`, ACUITY_USER_ID: '111', ACUITY_API_KEY: 'secret', STRIPE_SECRET_KEY: '', STRIPE_PUBLISHABLE_KEY: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
    let o2 = ''; c2.stdout.on('data', (d) => { o2 += d; });
    await new Promise((r) => { const t = setInterval(() => { if (o2.includes('Booking server on port')) { clearInterval(t); r(); } }, 50); });
    const r = await fetch(`http://127.0.0.1:${p2}/api/mkt/card-setup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'handy', zip: '60091', ...who }) });
    assert.equal(r.status, 503); assert.match((await r.json()).message, /847-922-3418/);
    const page = await (await fetch(`http://127.0.0.1:${p2}/marketplace/`)).text(); assert.ok(page.includes('window.DWELL_STRIPE_PK=""'));
    c2.kill();
  });
  await check('office lookup lists every Acuity type with its ID and booking link, behind the admin key', async () => {
    assert.equal((await fetch(base + '/admin/acuity-types.json')).status, 403);
    assert.equal((await fetch(base + '/admin/acuity-types.json?key=wrong-key-xxxxx')).status, 403);
    const r = await fetch(base + '/admin/acuity-types.json?key=office-test-key');
    assert.equal(r.status, 200); assert.equal(r.headers.get('referrer-policy'), 'no-referrer');
    const d = await r.json(); assert.equal(d.count, 3);
    const staff = d.types.find((t) => t.id === 73352782);
    assert.equal(staff.private, true); assert.match(staff.staff, /trade partner/i);
    assert.equal(staff.link, 'https://app.acuityscheduling.com/schedule.php?owner=15437659&appointmentType=73352782');
    assert.equal(d.types.find((t) => t.id === 47065648).staff, '');
    const q = await (await fetch(base + '/admin/acuity-types.json?key=office-test-key&q=carpenter%20(r)')).json(); assert.equal(q.count, 1);
    const page = await (await fetch(base + '/admin/acuity-types?key=office-test-key')).text();
    assert.ok(page.includes('appointmentType=73352782') && page.includes('Books one trade partner directly'));
    assert.ok(!page.includes('office-test-key'), 'the key is not written into the page');
  });
  console.log(`\n${pass} marketplace checks passed`);
} catch (e) {
  console.error('FAILED:', e.message); console.error(out.slice(-2000)); process.exitCode = 1;
} finally {
  child.kill(); acuity.close(); stripe.close(); jobberSrv.close();
}
