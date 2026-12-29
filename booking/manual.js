// Get Dwell scheduling: manual booking (office use only, protected by ADMIN_KEY).
// The office books a specific person directly, with the Acuity appointment types that book one
// person's calendar and don't show on getdwell.com (config/manual-booking.json). Calendars come live
// from Acuity's API. Routes:
//   GET  /admin/schedule                 the page (needs ?key=)
//   GET  /admin/api/manual               the database, merged with Acuity's live types and calendars
//   GET  /admin/api/manual/dates         open days for a type (and calendar) in a month
//   GET  /admin/api/manual/times         open times for a type (and calendar) on a day
//   POST /admin/api/manual/book          books it in Acuity
//   POST /admin/api/manual/calendars     edits which calendars a staff type books, in our list only (Acuity is not changed)
//   POST /admin/api/manual/marks         marks a type while going through the list: keep, don't keep, not sure (with a note)
import path from 'node:path';
import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/, MONTH_RE = /^\d{4}-\d{2}$/, ID_RE = /^\d{1,12}$/;

export function createManual({ HERE, dataDir, acuity, acuityOn, json, send, readBody, clean, tooMany, log, isAdminReq, businessTz }) {
  const TZ = businessTz || 'America/Chicago';
  const DB_FILE = path.join(HERE, 'config', 'manual-booking.json');
  const PAGE = path.join(HERE, 'public', 'schedule.html');
  let liveCache = { at: 0, value: null };
  // the office's edits to which calendars each staff type books: { "<typeId>": { calendars: [ids], by, at } }
  // and the marks from going through the list: { "<typeId>": { mark: 'keep'|'no'|'unsure', note, by, at } }
  const DIR = dataDir || path.join(HERE, 'data');
  const FILES = { calendars: path.join(DIR, 'manual-calendars.json'), marks: path.join(DIR, 'manual-marks.json') };
  async function load(kind) { try { return JSON.parse(await readFile(FILES[kind], 'utf8')) || {}; } catch { return {}; } }
  const loadEdits = () => load('calendars');
  let saving = Promise.resolve();
  function store(kind, obj) {
    saving = saving.then(async () => {
      await mkdir(DIR, { recursive: true });
      const tmp = FILES[kind] + '.tmp'; await writeFile(tmp, JSON.stringify(obj, null, 1)); await rename(tmp, FILES[kind]);
    });
    return saving;
  }
  const saveEdits = (edits) => store('calendars', edits);

  async function db() { return JSON.parse(await readFile(DB_FILE, 'utf8')); }

  // Acuity's types (with the calendars each one books) and its calendars, cached for two minutes
  async function live() {
    if (!acuityOn()) return null;
    if (liveCache.value && Date.now() - liveCache.at < 2 * 60 * 1000) return liveCache.value;
    const [types, cals] = await Promise.all([acuity('/appointment-types'), acuity('/calendars')]);
    const value = {
      types: new Map((Array.isArray(types) ? types : []).map((t) => [Number(t.id), t])),
      calendars: (Array.isArray(cals) ? cals : []).map((c) => ({ id: Number(c.id), name: String(c.name || `Calendar ${c.id}`) })),
    };
    liveCache = { at: Date.now(), value };
    return value;
  }

  async function merged() {
    const base = await db();
    let L = null, liveError = '';
    try { L = await live(); } catch (e) { liveError = e.message; log('Manual booking: could not read Acuity:', e.status || '', e.message); }
    const calName = new Map((L ? L.calendars : []).map((c) => [c.id, c.name]));
    const types = base.types.map((t) => {
      const a = L && L.types.get(Number(t.id));
      const out = { ...t };
      if (L) {
        out.inAcuity = Boolean(a);
        if (a) {
          out.name = String(a.name || t.name); out.price = a.price ?? t.price; out.minutes = Number(a.duration) || t.minutes;
          out.acuityShows = a.active === false ? 'Inactive' : (a.private ? 'Private' : 'Public');
          out.calendars = (Array.isArray(a.calendarIDs) ? a.calendarIDs : []).map((id) => ({ id: Number(id), name: calName.get(Number(id)) || `Calendar ${id}` }));
        }
      }
      return out;
    });
    // types made in Acuity after the database was built
    const known = new Set(base.types.map((t) => Number(t.id)));
    const added = L ? [...L.types.values()].filter((a) => !known.has(Number(a.id)) && a.active !== false).map((a) => ({
      id: Number(a.id), name: String(a.name || ''), category: String(a.category || ''), price: a.price ?? '', minutes: Number(a.duration) || null,
      acuityShows: a.private ? 'Private' : 'Public', use: 'new', calendars: (a.calendarIDs || []).map((id) => ({ id: Number(id), name: calName.get(Number(id)) || `Calendar ${id}` })),
    })) : [];
    return { live: Boolean(L), liveError, overrides: await loadEdits(), marks: await load('marks'), owner: base.owner, read: base.read, calendarsRead: L ? 'live from Acuity' : base.calendarsRead, counts: base.counts, types: [...types, ...added], calendars: L ? L.calendars : (base.calendars || []), inactive: base.inactive || [] };
  }

  return async function handleManual(req, res, url) {
    const p = url.pathname;
    if (p !== '/admin/schedule' && !p.startsWith('/admin/api/manual')) return false;
    const noStore = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex', 'X-Frame-Options': 'DENY' };
    // the page holds no data (everything comes from the API below, which needs the key), so a refresh works after the key leaves the address bar
    if (p === '/admin/schedule' && req.method === 'GET') { send(res, 200, await readFile(PAGE), 'text/html; charset=utf-8', noStore); return true; }
    if (!isAdminReq(req, url)) { json(res, 403, { message: 'Office key needed.' }); return true; }

    if (p === '/admin/api/manual' && req.method === 'GET') { json(res, 200, await merged()); return true; }

    const typeId = url.searchParams.get('type') || '', cal = url.searchParams.get('calendar') || '';
    if ((p === '/admin/api/manual/dates' || p === '/admin/api/manual/times') && req.method === 'GET') {
      if (!acuityOn()) { json(res, 503, { message: 'Acuity is not connected on the server yet (ACUITY_USER_ID and ACUITY_API_KEY).' }); return true; }
      if (!ID_RE.test(typeId) || (cal && !ID_RE.test(cal))) { json(res, 400, { message: 'Bad type or calendar.' }); return true; }
      const q = { appointmentTypeID: typeId, timezone: TZ, ...(cal ? { calendarID: cal } : {}) };
      try {
        if (p.endsWith('/dates')) {
          const month = url.searchParams.get('month') || '';
          if (!MONTH_RE.test(month)) { json(res, 400, { message: 'Bad month.' }); return true; }
          const list = await acuity('/availability/dates', { query: { ...q, month } });
          json(res, 200, { dates: (list || []).map((d) => d.date).filter((d) => DATE_RE.test(d)) });
        } else {
          const date = url.searchParams.get('date') || '';
          if (!DATE_RE.test(date)) { json(res, 400, { message: 'Bad date.' }); return true; }
          const list = await acuity('/availability/times', { query: { ...q, date } });
          json(res, 200, { times: (list || []).map((t) => ({ time: t.time, calendarID: t.calendarID ?? null })).filter((t) => t.time) });
        }
      } catch (e) { json(res, 502, { message: `Acuity said: ${e.message}` }); }
      return true;
    }

    if (p === '/admin/api/manual/calendars' && req.method === 'POST') {
      const raw = await readBody(req);
      const type = clean(raw.type, 12), by = clean(raw.by, 60);
      if (!ID_RE.test(type)) { json(res, 400, { message: 'Bad appointment type.' }); return true; }
      const edits = await loadEdits();
      if (raw.calendars === null) delete edits[type];  // back to what Acuity says
      else {
        if (!Array.isArray(raw.calendars) || raw.calendars.length > 60 || !raw.calendars.every((c) => ID_RE.test(String(c)))) { json(res, 400, { message: 'Bad calendars.' }); return true; }
        edits[type] = { calendars: [...new Set(raw.calendars.map(Number))], by, at: new Date().toISOString() };
      }
      await saveEdits(edits);
      log(`Manual booking: calendars for type ${type} ${raw.calendars === null ? 'reset to Acuity' : 'set to ' + edits[type].calendars.join(', ')}`);
      json(res, 200, { ok: true, overrides: edits }); return true;
    }

    if (p === '/admin/api/manual/marks' && req.method === 'POST') {
      const raw = await readBody(req);
      const type = clean(raw.type, 12), mark = raw.mark === null ? null : clean(raw.mark, 10);
      if (!ID_RE.test(type)) { json(res, 400, { message: 'Bad appointment type.' }); return true; }
      if (mark !== null && !['keep', 'no', 'unsure'].includes(mark)) { json(res, 400, { message: 'Mark must be keep, no or unsure.' }); return true; }
      const marks = await load('marks');
      if (mark === null && !clean(raw.note, 500)) delete marks[type];
      else marks[type] = { ...(mark ? { mark } : {}), ...(clean(raw.note, 500) ? { note: clean(raw.note, 500) } : {}), by: clean(raw.by, 60), at: new Date().toISOString() };
      await store('marks', marks);
      json(res, 200, { ok: true, marks }); return true;
    }

    if (p === '/admin/api/manual/book' && req.method === 'POST') {
      if (tooMany('manual:' + (req.socket.remoteAddress || ''), 40)) { json(res, 429, { message: 'Too many bookings in a few minutes. Wait a moment.' }); return true; }
      if (!acuityOn()) { json(res, 503, { message: 'Acuity is not connected on the server yet (ACUITY_USER_ID and ACUITY_API_KEY).' }); return true; }
      const raw = await readBody(req);
      const b = {
        type: clean(raw.type, 12), calendar: clean(raw.calendar, 12), datetime: clean(raw.datetime, 40),
        firstName: clean(raw.firstName, 60), lastName: clean(raw.lastName, 60), phone: clean(raw.phone, 30), email: clean(raw.email, 120),
        address: clean(raw.address, 200), notes: clean(raw.notes, 1500), override: raw.override === true, sendEmail: raw.sendEmail !== false, by: clean(raw.by, 60),
      };
      const missing = [];
      if (!ID_RE.test(b.type)) missing.push('appointment type');
      if (b.calendar && !ID_RE.test(b.calendar)) missing.push('person');
      if (Number.isNaN(Date.parse(b.datetime))) missing.push('time');
      if (!b.firstName) missing.push('first name');
      if (!b.lastName) missing.push('last name');
      if (!b.phone) missing.push('phone');
      if (!b.email && !b.override) missing.push('email (or tick the office override)');
      if (b.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(b.email)) missing.push('a valid email');
      if (b.override && !b.calendar) missing.push('person (the override books one calendar)');
      if (missing.length) { json(res, 400, { message: 'Missing: ' + missing.join(', ') + '.', missing }); return true; }
      const notes = [b.address && `Address: ${b.address}`, b.notes, `Booked by hand in the Get Dwell scheduling tool${b.by ? ' by ' + b.by : ''}.`].filter(Boolean).join('\n');
      let appt;
      try {
        // With the override, Acuity books it as the office (admin): any time, on the chosen calendar.
        appt = await acuity('/appointments', {
          method: 'POST', query: { ...(b.override ? { admin: 'true' } : {}), ...(b.sendEmail ? {} : { noEmail: 'true' }) },
          body: { datetime: b.datetime, appointmentTypeID: Number(b.type), ...(b.calendar ? { calendarID: Number(b.calendar) } : {}),
            firstName: b.firstName, lastName: b.lastName, phone: b.phone, ...(b.email ? { email: b.email } : {}), timezone: TZ, ...(b.override ? { notes } : {}) },
        });
      } catch (e) {
        log('Manual booking failed:', e.status || '', e.message);
        const taken = /avail|time|slot/i.test(e.message);
        json(res, taken ? 409 : 502, { message: taken ? `That time isn't open in Acuity (${e.message}). Pick another time, or tick the office override.` : `Acuity said: ${e.message}`, code: taken ? 'time_taken' : 'acuity' });
        return true;
      }
      if (!b.override) { try { await acuity(`/appointments/${appt.id}`, { method: 'PUT', body: { notes } }); } catch (e) { log('Manual booking: notes not saved:', e.message); } }
      log(`Manual booking: Acuity appointment ${appt.id} (type ${b.type}${b.calendar ? ', calendar ' + b.calendar : ''}${b.override ? ', office override' : ''})`);
      json(res, 200, { ok: true, id: appt.id, datetime: appt.datetime || b.datetime, calendar: appt.calendar || '', calendarID: appt.calendarID || null, confirmationPage: appt.confirmationPage || null });
      return true;
    }
    json(res, 404, { message: 'Not found' }); return true;
  };
}
