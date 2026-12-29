// Manual booking (office scheduling tool): runs the server against a stand-in Acuity.
// Usage: node test/manual-tests.mjs
import http from 'node:http';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync, mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DB = JSON.parse(readFileSync(path.join(HERE, '..', 'config', 'manual-booking.json'), 'utf8'));
let pass = 0;
const DATA = mkdtempSync(path.join(tmpdir(), 'dwell-manual-'));
async function check(name, fn) { await fn(); pass++; console.log('  ok', name); }

const calls = [];
const acuity = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'); let body = '';
  for await (const c of req) body += c;
  const call = { method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), body: body ? JSON.parse(body) : null };
  calls.push(call);
  const send = (s, o) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (req.headers.authorization !== 'Basic ' + Buffer.from('111:secret').toString('base64')) return send(401, { message: 'Unauthorized' });
  if (url.pathname === '/api/v1/appointment-types') return send(200, [
    { id: 73352782, name: 'Professional Carpenter -2 hour minimum (R)', price: '349.00', duration: 120, category: 'Schedule a Carpenter (By Trade Partner)', private: true, active: true, calendarIDs: [501] },
    { id: 83742542, name: 'Professional Carpenter -2 hour minimum (ScheduleV)', price: '349.00', duration: 120, category: 'Schedule a Carpenter (By Trade Partner)', private: true, active: true, calendarIDs: [501, 502] },
    { id: 47065648, name: 'Professional Craftsperson - 2 hours (TN)', price: '349.00', duration: 120, category: 'Schedule a Carpenter (By Territories)', private: true, active: true, calendarIDs: [501, 502, 503] },
    { id: 99000001, name: 'Brand new type', price: '10.00', duration: 30, category: 'Test', private: true, active: true, calendarIDs: [] },
  ]);
  if (url.pathname === '/api/v1/calendars') return send(200, [{ id: 501, name: 'Rob (carpenter)', email: 'x@example.com' }, { id: 502, name: 'Vic (carpenter)' }, { id: 503, name: 'Dana' }]);
  if (url.pathname === '/api/v1/availability/dates') return send(200, [{ date: '2027-01-05' }, { date: '2027-01-06' }]);
  if (url.pathname === '/api/v1/availability/times') return send(200, [{ time: '2027-01-05T08:00:00-0600', slotsAvailable: 1, calendarID: 501 }]);
  if (url.pathname === '/api/v1/appointments' && req.method === 'POST') {
    if (call.body.datetime.startsWith('2027-01-07') && url.searchParams.get('admin') !== 'true') return send(400, { message: 'The time 2027-01-07 7:00am is not available.' });
    return send(200, { id: 9001, datetime: call.body.datetime, calendarID: call.body.calendarID, calendar: 'Rob (carpenter)' });
  }
  if (/^\/api\/v1\/appointments\/\d+$/.test(url.pathname) && req.method === 'PUT') return send(200, { id: 9001 });
  send(404, { message: 'nope' });
});
await new Promise((r) => acuity.listen(0, '127.0.0.1', r));
const aPort = acuity.address().port;

async function start(extra) {
  const port = 19000 + Math.floor(Math.random() * 900);
  const child = spawn(process.execPath, [path.join(HERE, '..', 'server.js')], { env: { ...process.env, PORT: String(port), ADMIN_KEY: 'office-test-key', DATA_DIR: DATA, STRIPE_SECRET_KEY: '', STRIPE_PUBLISHABLE_KEY: '', ...extra }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = ''; child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { out += d; });
  await new Promise((r) => { const t = setInterval(() => { if (out.includes('Booking server on port')) { clearInterval(t); r(); } }, 50); });
  return { child, base: `http://127.0.0.1:${port}`, out: () => out };
}
const live = await start({ ACUITY_BASE_URL: `http://127.0.0.1:${aPort}/api/v1`, ACUITY_USER_ID: '111', ACUITY_API_KEY: 'secret' });
const K = { 'x-admin-key': 'office-test-key' };
const get = async (p, h = K) => { const r = await fetch(live.base + p, { headers: h }); return { status: r.status, body: await r.json().catch(() => null) }; };
const book = async (b) => { const r = await fetch(live.base + '/admin/api/manual/book', { method: 'POST', headers: { ...K, 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); return { status: r.status, body: await r.json() }; };
const who = { firstName: 'Pat', lastName: 'Lee', phone: '847-555-0100', email: 'pat@example.com', address: '12 Elm St, Wilmette 60091', notes: 'Fix the gate', by: 'Sam' };

try {
  await check('the database lists the manual booking types: not on getdwell.com, one person each', async () => {
    const manual = DB.types.filter((t) => t.use === 'manual');
    assert.ok(manual.length >= 40, 'manual types: ' + manual.length);
    assert.ok(manual.every((t) => !t.onWebsite && !t.inNewBookingSite));
    assert.ok(manual.some((t) => t.id === 83742542 && t.code === 'ScheduleV'));
    assert.ok(DB.types.some((t) => t.id === 47065648 && t.use === 'customers'));
    assert.ok(DB.types.filter((t) => t.use === 'unused').length > 10);
    // calendars read from Acuity: each staff type lists the calendars it books
    assert.deepEqual(DB.types.find((t) => t.id === 83742542).calendars, [{ id: 12749140, name: 'Schedule (V)' }]);
    assert.deepEqual(DB.types.find((t) => t.id === 73352782).calendars.map((c) => c.name), ['Ray']);
    assert.ok(DB.types.filter((t) => t.use === 'manual').every((t) => t.calendars.length >= 1));
    assert.ok(DB.types.find((t) => t.id === 74412121).calendars.some((c) => c.name === 'Hardware Store Hero' && c.maybe));
  });
  await check('everything needs the office key', async () => {
    const bare = await fetch(live.base + '/admin/schedule'); assert.equal(bare.status, 200); assert.ok(!(await bare.text()).includes('Professional Carpenter'), 'the page alone has no data');
    assert.equal((await get('/admin/api/manual', {})).status, 403);
    assert.equal((await get('/admin/api/manual', { 'x-admin-key': 'wrong-key-xxxxx' })).status, 403);
    const page = await fetch(live.base + '/admin/schedule?key=office-test-key');
    assert.equal(page.status, 200); assert.equal(page.headers.get('referrer-policy'), 'no-referrer');
    const html = await page.text(); assert.ok(html.includes('Get Dwell scheduling') && !html.includes('office-test-key'));
  });
  await check('live from Acuity: calendars are named, new types show up', async () => {
    const { status, body } = await get('/admin/api/manual');
    assert.equal(status, 200); assert.equal(body.live, true); assert.equal(body.calendars.length, 3);
    const r = body.types.find((t) => t.id === 73352782);
    assert.deepEqual(r.calendars, [{ id: 501, name: 'Rob (carpenter)' }]); assert.equal(r.use, 'manual');
    assert.equal(body.types.find((t) => t.id === 83742542).calendars.length, 2);
    assert.ok(body.types.some((t) => t.id === 99000001 && t.use === 'new'));
    assert.equal(body.types.find((t) => t.id === 61268676).inAcuity, false); // in the database, not in this stand-in Acuity
  });
  await check('open days and times are read for one person', async () => {
    const d = await get('/admin/api/manual/dates?type=73352782&calendar=501&month=2027-01');
    assert.deepEqual(d.body.dates, ['2027-01-05', '2027-01-06']);
    assert.equal(calls.at(-1).query.calendarID, '501'); assert.equal(calls.at(-1).query.appointmentTypeID, '73352782');
    const t = await get('/admin/api/manual/times?type=73352782&calendar=501&date=2027-01-05');
    assert.equal(t.body.times[0].time, '2027-01-05T08:00:00-0600'); assert.equal(t.body.times[0].calendarID, 501);
    assert.equal((await get('/admin/api/manual/times?type=abc&date=2027-01-05')).status, 400);
  });
  await check('missing details are listed', async () => {
    const r = await book({ type: '73352782', calendar: '501' });
    assert.equal(r.status, 400); assert.ok(r.body.missing.includes('first name') && r.body.missing.includes('time') && r.body.missing.some((m) => m.startsWith('email')));
  });
  await check('books the chosen person in Acuity, with the address and notes', async () => {
    const r = await book({ ...who, type: '73352782', calendar: '501', datetime: '2027-01-05T08:00:00-0600' });
    assert.equal(r.status, 200); assert.equal(r.body.id, 9001);
    const post = calls.filter((c) => c.path === '/api/v1/appointments' && c.method === 'POST').at(-1);
    assert.equal(post.body.calendarID, 501); assert.equal(post.body.appointmentTypeID, 73352782); assert.equal(post.query.admin, undefined); assert.equal(post.body.notes, undefined);
    const put = calls.filter((c) => c.method === 'PUT').at(-1);
    assert.match(put.body.notes, /Address: 12 Elm St/); assert.match(put.body.notes, /Fix the gate/); assert.match(put.body.notes, /by Sam/);
  });
  await check('a time that is not open is refused unless the office override is on', async () => {
    const r = await book({ ...who, type: '73352782', calendar: '501', datetime: '2027-01-07T07:00:00-0600' });
    assert.equal(r.status, 409); assert.match(r.body.message, /office override/);
    const o = await book({ ...who, email: '', type: '73352782', calendar: '501', datetime: '2027-01-07T07:00:00', override: true, sendEmail: false });
    assert.equal(o.status, 200);
    const post = calls.filter((c) => c.path === '/api/v1/appointments' && c.method === 'POST').at(-1);
    assert.equal(post.query.admin, 'true'); assert.equal(post.query.noEmail, 'true'); assert.match(post.body.notes, /Booked by hand/); assert.equal(post.body.email, undefined);
    assert.equal((await book({ ...who, type: '73352782', datetime: '2027-01-07T07:00:00', override: true })).status, 400); // the override needs a person
  });
  await check('calendar edits are saved in our list (not in Acuity), and can go back to what Acuity says', async () => {
    const post = (b, h = K) => fetch(live.base + '/admin/api/manual/calendars', { method: 'POST', headers: { ...h, 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
    assert.equal((await post({ type: '73352782', calendars: [502] }, {})).status, 403);
    assert.equal((await post({ type: 'x', calendars: [502] })).status, 400);
    assert.equal((await post({ type: '73352782', calendars: ['abc'] })).status, 400);
    const before = calls.length;
    const r = await post({ type: '73352782', calendars: [501, 502, 502], by: 'Sam' });
    assert.equal(r.status, 200); const d = await r.json();
    assert.deepEqual(d.overrides['73352782'].calendars, [501, 502]); assert.equal(d.overrides['73352782'].by, 'Sam');
    assert.ok(calls.slice(before).every((c) => c.method === 'GET'), 'nothing is written to Acuity');
    const m = (await get('/admin/api/manual')).body;
    assert.deepEqual(m.overrides['73352782'].calendars, [501, 502]);
    assert.deepEqual(m.types.find((t) => t.id === 73352782).calendars, [{ id: 501, name: 'Rob (carpenter)' }]); // Acuity's own list stays as it is
    await post({ type: '96609175', calendars: [] }); // nobody
    assert.deepEqual((await get('/admin/api/manual')).body.overrides['96609175'].calendars, []);
    await post({ type: '96609175', calendars: null }); // back to Acuity's list
    assert.equal((await get('/admin/api/manual')).body.overrides['96609175'], undefined);
    assert.ok(existsSync(path.join(DATA, 'manual-calendars.json')));
  });
  await check('going through the list: keep, don\'t keep and not sure marks are saved with notes', async () => {
    const post = (b, h = K) => fetch(live.base + '/admin/api/manual/marks', { method: 'POST', headers: { ...h, 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
    assert.equal((await post({ type: '73352782', mark: 'keep' }, {})).status, 403);
    assert.equal((await post({ type: '73352782', mark: 'like' })).status, 400);
    const before = calls.length;
    let d = await (await post({ type: '73352782', mark: 'keep', note: 'Ray books these', by: 'Sam' })).json();
    assert.equal(d.marks['73352782'].mark, 'keep'); assert.equal(d.marks['73352782'].note, 'Ray books these');
    d = await (await post({ type: '62506095', mark: 'no' })).json(); assert.equal(d.marks['62506095'].mark, 'no');
    d = await (await post({ type: '62506095', mark: null, note: 'Ask Marius first' })).json(); assert.deepEqual([d.marks['62506095'].mark, d.marks['62506095'].note], [undefined, 'Ask Marius first']);
    d = await (await post({ type: '62506095', mark: null, note: '' })).json(); assert.equal(d.marks['62506095'], undefined);
    assert.ok(calls.slice(before).every((c) => c.method === 'GET'), 'nothing is written to Acuity');
    assert.equal((await get('/admin/api/manual')).body.marks['73352782'].mark, 'keep');
  });
  live.child.kill();
  const off = await start({ ACUITY_USER_ID: '', ACUITY_API_KEY: '' });
  await check('without the Acuity keys the list still loads and booking says what is missing', async () => {
    const r = await fetch(off.base + '/admin/api/manual', { headers: K }); const d = await r.json();
    assert.equal(d.live, false); assert.ok(d.types.length > 100); assert.equal(d.calendars.length, 18);
    assert.deepEqual(d.types.find((t) => t.id === 61268676).calendars, [{ id: 14112106, name: 'Dmitry' }]); // Dm
    assert.deepEqual(d.overrides['73352782'].calendars, [501, 502]); // kept after a restart
    assert.equal(d.marks['73352782'].mark, 'keep'); // marks kept too
    const b = await fetch(off.base + '/admin/api/manual/book', { method: 'POST', headers: { ...K, 'Content-Type': 'application/json' }, body: JSON.stringify({ ...who, type: '73352782', datetime: '2027-01-05T08:00:00-0600' }) });
    assert.equal(b.status, 503); assert.match((await b.json()).message, /ACUITY_USER_ID/);
  });
  off.child.kill();
  console.log(`\n${pass} manual booking checks passed`);
} catch (e) {
  console.error('FAILED:', e.message); console.error(live.out().slice(-1500)); process.exitCode = 1;
} finally { live.child.kill(); acuity.close(); process.exit(process.exitCode || 0); }
