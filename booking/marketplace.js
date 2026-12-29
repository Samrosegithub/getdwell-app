// Marketplace "Book online"
// - Picks the Acuity appointment type for each service and zip code from
//   config/services.json, the master list (built from the Marketplace services
//   sheet): five service areas, and the type each kind of visit uses in each area.
//   A kind with no type for an area is booked by request instead.
// - Saves the customer's card with Stripe (a SetupIntent: nothing is charged now).
// - Books the appointment in Acuity as a normal client booking, so Acuity sends
//   the same confirmations, staff notifications and calendar syncs as a booking
//   made on the website. Staff notes on the appointment say where the card is.
import path from 'node:path';
import { readFileSync, existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createGuides } from './guides.js';

export function createMarketplace({ HERE, env, acuity, json, send, readBody, clean, tooMany, log, businessTz, jobberForBooking, whenText }) {
  const MASTER = JSON.parse(readFileSync(path.join(HERE, 'config', 'services.json'), 'utf8'));
  const ACUITY = Boolean(env.ACUITY_USER_ID && env.ACUITY_API_KEY);
  const STRIPE = {
    base: (env.STRIPE_BASE_URL || 'https://api.stripe.com').replace(/\/$/, ''),
    secret: env.STRIPE_SECRET_KEY || env.STRIPE_API_KEY || env.STRIPE_KEY || env.STRIPE_SECRET || '',
    pk: env.STRIPE_PUBLISHABLE_KEY || env.STRIPE_PUBLIC_KEY || env.STRIPE_PK || '',
  };
  const STRIPE_ON = Boolean(STRIPE.secret && STRIPE.pk);
  const PAGE_DIR = env.MARKETPLACE_DIR || path.join(HERE, '..', 'public', 'marketplace-mvp');
  if (!existsSync(path.join(PAGE_DIR, 'index.html'))) log(`Marketplace page not found in ${PAGE_DIR}. Deploy from the repository root, or set MARKETPLACE_DIR.`);
  const TZ = businessTz || 'America/Chicago';

  // Book-online kinds (handy, carp, chore, ...) -> Acuity type, by area or the same everywhere
  const KINDS = MASTER.kinds;
  // Optional override once more types exist in Acuity, without a code change:
  // {"plumb": 12345, "handy": {"gt40": 67890}}. Area keys: northshore, chicagoland, lt20, m20to40, gt40.
  const OVERRIDE = safeJson(env.ACUITY_KIND_TYPES, {});
  // Acuity intake-form field ids, by form
  const FIELDS = {
    1149236: { address: 18853494, desc: 6251451, heard: 6251453 },
    2198804: { address: 17748194, city: 17748196, age: 12298926, years: 12298927, goals: 12298931, extra: 12298933 },
  };

  // Startup check, so the server log says which accounts it reached (never the keys themselves)
  const mode = (k) => (/_live_/.test(k) ? 'live' : /_test_/.test(k) ? 'test' : 'unknown');
  setTimeout(async () => {
    if (ACUITY) {
      try { const me = await acuity('/me'); log(`Marketplace: Acuity connected (account ${me.id}${me.timezone ? ', ' + me.timezone : ''}).`); }
      catch (e) { log(`Marketplace: Acuity check failed (${e.status || ''} ${e.message}). Check ACUITY_USER_ID and ACUITY_API_KEY.`); }
      await refreshTypes();
    } else log('Marketplace: Acuity keys missing (ACUITY_USER_ID, ACUITY_API_KEY).');
    if (STRIPE.secret) {
      try { const a = await stripe('/v1/account'); log(`Marketplace: Stripe connected (account ${a.id}, ${mode(STRIPE.secret)} mode).`); }
      catch (e) { log(`Marketplace: Stripe check failed (${e.message}).`); }
      if (!STRIPE.pk) log('Marketplace: STRIPE_PUBLISHABLE_KEY is missing, so the card box cannot load.');
      else if (mode(STRIPE.pk) !== mode(STRIPE.secret)) log(`Marketplace: Stripe keys don't match: secret key is ${mode(STRIPE.secret)}, publishable key is ${mode(STRIPE.pk)}.`);
    } else log('Marketplace: Stripe secret key missing.');
  }, 0);

  // Appointment types' names, prices, lengths and descriptions, straight from Acuity, so the booking page
  // shows Acuity's current copy (a description changed in the services review still wins on the page).
  async function refreshTypes() {
    if (!ACUITY) return;
    try {
      const list = await acuity('/appointment-types');
      let n = 0;
      for (const t of Array.isArray(list) ? list : []) {
        const cur = MASTER.types[String(t.id)];
        if (!cur && !usedTypeIds().has(Number(t.id))) continue;
        MASTER.types[String(t.id)] = { ...(cur || { forms: [] }), name: t.name, acuityName: t.name, price: String(t.price ?? (cur && cur.price) ?? '0'),
          minutes: Number(t.duration) || (cur && cur.minutes) || 60, description: String(t.description || '').replace(/[ \t]+/g, ' ').trim(),
          forms: Array.isArray(t.formIDs) && t.formIDs.length ? t.formIDs : (cur && cur.forms) || [], fromAcuity: true };
        n++;
      }
      log(`Marketplace: read ${n} appointment types from Acuity.`);
    } catch (e) { log(`Marketplace: could not read appointment types from Acuity (${e.message}); using the saved copy.`); }
  }
  function usedTypeIds() {
    const ids = new Set();
    for (const k of Object.values(KINDS)) { if (k.type) ids.add(Number(k.type)); for (const t of Object.values(k.types || {})) if (t) ids.add(Number(t)); }
    return ids;
  }

  function safeJson(t, f) { if (!t) return f; try { return JSON.parse(t); } catch { log('ACUITY_KIND_TYPES is not valid JSON, ignoring it'); return f; } }
  function areaOf(zip) { for (const [a, v] of Object.entries(MASTER.areas)) if (v.zips.includes(zip)) return a; return null; }

  // -> { typeId, type, area, label } or { error, code, status }
  function resolve(kind, zip) {
    const k = KINDS[kind];
    if (!k) return { status: 400, code: 'bad_kind', error: 'Unknown service.' };
    if (!/^\d{5}$/.test(zip || '')) return { status: 400, code: 'bad_zip', error: 'Please enter a 5-digit zip code.' };
    // company policy (same as getdwell.com): a zip that isn't on any list follows the Greater than 40 min territory's rules
    const listed = areaOf(zip), area = listed || 'gt40', fallback = !listed;
    const o = OVERRIDE[kind];
    let typeId = o ? (typeof o === 'object' ? o[area] : o) : null;
    const anyType = Boolean(o || k.type || Object.values(k.types || {}).some(Boolean));
    if (!anyType) return { status: 404, code: 'not_online', error: 'This service is booked by request for now.' };
    // only one territory with a type while the others use the contact form: the whole service uses the contact form
    const offered = k.areas || Object.keys(MASTER.areas);
    const typedIn = offered.filter((a) => !(k.contactAreas || []).includes(a) && ((o ? (typeof o === 'object' ? o[a] : o) : null) || (k.types ? k.types[a] : k.type)));
    if (offered.length > 1 && typedIn.length === 1) return { status: 404, code: 'not_online', error: 'This service is booked through our contact form.' };
    if (!typeId) {
      if (k.areas && !k.areas.includes(area)) return { status: 404, code: 'not_offered', error: 'This service isn’t booked online in your area yet.' };
      if ((k.contactAreas || []).includes(area)) return { status: 404, code: 'not_offered', error: 'In your area this service is booked through our contact form.' };
      typeId = k.types ? k.types[area] : k.type;
    }
    if (!typeId) return { status: 404, code: 'not_offered', error: 'This service isn’t booked online in your area yet.' };
    const type = MASTER.types[String(typeId)] || { name: k.label, price: '0', forms: [] };
    return { typeId: Number(typeId), type, area, areaLabel: MASTER.areas[area].label, label: k.label, ...(fallback ? { fallback: true } : {}) };
  }
  const needsCard = (r) => Number(r.type.price) > 0;

  async function stripe(p, { method = 'GET', form } = {}) {
    const res = await fetch(STRIPE.base + p, {
      method,
      headers: { Authorization: 'Bearer ' + STRIPE.secret, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form ? new URLSearchParams(form) : undefined,
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error((j.error && j.error.message) || `Stripe error ${res.status}`), { status: res.status });
    return j;
  }

  const ipOf = (req) => (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '';
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const MONTH_RE = /^\d{4}-\d{2}$/;
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  function person(raw) {
    const p = { firstName: clean(raw.firstName, 60), lastName: clean(raw.lastName, 60), email: clean(raw.email, 120), phone: clean(raw.phone, 30) };
    const errors = [];
    if (!p.firstName) errors.push('first name');
    if (!p.lastName) errors.push('last name');
    if (!EMAIL_RE.test(p.email)) errors.push('email');
    const d = p.phone.replace(/\D/g, '');
    if (d.length < 10 || d.length > 11) errors.push('phone');
    return { p, errors };
  }

  async function page(res) {
    let html = await readFile(path.join(PAGE_DIR, 'index.html'), 'utf8');
    const cfg = `<script>window.DWELL_API=${JSON.stringify('/api/mkt')};window.DWELL_STRIPE_PK=${JSON.stringify(STRIPE_ON ? STRIPE.pk : '')};</script>`;
    html = html.replace('<script', cfg + '<script');
    return send(res, 200, html, 'text/html; charset=utf-8', { 'Cache-Control': 'no-cache' });
  }

  const handleGuide = createGuides({ base: (env.WORDPRESS_URL || 'https://getdwell.com').replace(/\/$/, ''), json, log });

  // Returns true when it handled the request
  return async function handleMarketplace(req, res, url) {
    const p = url.pathname;
    if (req.method === 'GET' && p === '/marketplace') { send(res, 301, '', 'text/plain', { Location: '/marketplace/' + url.search }); return true; }
    if (req.method === 'GET' && p === '/marketplace/') {
      if (!ACUITY) log('Marketplace page served without Acuity keys: times will not load.');
      await page(res); return true;
    }
    const file = p.match(/^\/marketplace\/((?:icons\/)?[a-z0-9-]+\.(svg|png))$/);
    if (req.method === 'GET' && file) {
      try { send(res, 200, await readFile(path.join(PAGE_DIR, file[1])), file[2] === 'svg' ? 'image/svg+xml' : 'image/png', { 'Cache-Control': 'public, max-age=86400' }); }
      catch { json(res, 404, { message: 'Not found' }); }
      return true;
    }
    if (!p.startsWith('/api/mkt/')) return false;

    if (p === '/api/mkt/types') {
      const ids = usedTypeIds(), out = {};
      for (const id of ids) { const t = MASTER.types[String(id)]; if (t) out[id] = { name: t.name, price: t.price, minutes: t.minutes, description: t.description || '' }; }
      json(res, 200, out); return true;
    }
    if (p === '/api/mkt/config') { json(res, 200, { acuity: ACUITY, card: STRIPE_ON, stripeKey: STRIPE_ON ? STRIPE.pk : '' }); return true; }

    if (p.startsWith('/api/mkt/guide/') && req.method === 'GET') { await handleGuide(res, p.slice('/api/mkt/guide/'.length)); return true; }

    if (p === '/api/mkt/dates' && req.method === 'GET') {
      const r = resolve(url.searchParams.get('kind'), url.searchParams.get('zip'));
      if (r.error) { json(res, r.status, { message: r.error, code: r.code }); return true; }
      if (!ACUITY) { json(res, 503, { message: 'Acuity is not connected.' }); return true; }
      const month = url.searchParams.get('month') || '';
      if (!MONTH_RE.test(month)) { json(res, 400, { message: 'Bad month.' }); return true; }
      const list = await acuity('/availability/dates', { query: { month, appointmentTypeID: r.typeId, timezone: TZ } });
      json(res, 200, { dates: (list || []).map((d) => d.date).filter((d) => DATE_RE.test(d)) }); return true;
    }

    if (p === '/api/mkt/times' && req.method === 'GET') {
      const r = resolve(url.searchParams.get('kind'), url.searchParams.get('zip'));
      if (r.error) { json(res, r.status, { message: r.error, code: r.code }); return true; }
      if (!ACUITY) { json(res, 503, { message: 'Acuity is not connected.' }); return true; }
      const date = url.searchParams.get('date') || '';
      if (!DATE_RE.test(date)) { json(res, 400, { message: 'Bad date.' }); return true; }
      const list = await acuity('/availability/times', { query: { date, appointmentTypeID: r.typeId, timezone: TZ } });
      json(res, 200, { times: (list || []).map((t) => t.time).filter(Boolean) }); return true;
    }

    // Step 1 of a paid booking: Stripe customer + SetupIntent (saves the card, charges nothing)
    if (p === '/api/mkt/card-setup' && req.method === 'POST') {
      if (tooMany('card:' + ipOf(req), 12)) { json(res, 429, { message: 'Too many tries. Please wait a few minutes or call us.' }); return true; }
      const raw = await readBody(req);
      const r = resolve(clean(raw.kind, 20), clean(raw.zip, 5));
      if (r.error) { json(res, r.status, { message: r.error, code: r.code }); return true; }
      if (!needsCard(r)) { json(res, 400, { message: 'No card is needed for this visit.' }); return true; }
      if (!STRIPE_ON) { json(res, 503, { message: 'Card payments are not set up yet. Please call 847-922-3418.' }); return true; }
      const { p: who, errors } = person(raw);
      if (errors.length) { json(res, 400, { message: 'Please check: ' + errors.join(', ') + '.' }); return true; }
      const found = await stripe('/v1/customers?' + new URLSearchParams({ email: who.email, limit: '1' }));
      const customer = (found.data && found.data[0]) || await stripe('/v1/customers', { method: 'POST', form: {
        name: `${who.firstName} ${who.lastName}`, email: who.email, phone: who.phone, 'metadata[source]': 'getdwell marketplace',
      } });
      const si = await stripe('/v1/setup_intents', { method: 'POST', form: {
        customer: customer.id, usage: 'off_session', 'automatic_payment_methods[enabled]': 'true',
        'metadata[email]': who.email.toLowerCase(), 'metadata[kind]': clean(raw.kind, 20), 'metadata[zip]': clean(raw.zip, 5),
        description: `Get Dwell: ${r.label} (card saved, charged after the work is done)`,
      } });
      json(res, 200, { clientSecret: si.client_secret, setupIntentId: si.id }); return true;
    }

    // Step 2: book in Acuity (as a client booking), then add staff notes
    if (p === '/api/mkt/book' && req.method === 'POST') {
      if (tooMany('book:' + ipOf(req), 15)) { json(res, 429, { message: 'Too many tries. Please wait a few minutes or call us.' }); return true; }
      const raw = await readBody(req);
      if (raw.website) { log('Spam booking ignored'); json(res, 200, { ok: true }); return true; } // hidden field: bots fill it in
      const r = resolve(clean(raw.kind, 20), clean(raw.zip, 5));
      if (r.error) { json(res, r.status, { message: r.error, code: r.code }); return true; }
      if (!ACUITY) { json(res, 503, { message: 'Online booking is not connected yet. Please call 847-922-3418.' }); return true; }
      const { p: who, errors } = person(raw);
      const a = raw.answers || {};
      const ans = {}; for (const f of ['desc', 'heard', 'age', 'years', 'goals', 'extra', 'notes']) ans[f] = clean(a[f], 2000);
      const street = clean(raw.street, 120), city = clean(raw.city, 60), zip = clean(raw.zip, 5);
      const datetime = clean(raw.datetime, 40);
      if (Number.isNaN(Date.parse(datetime))) errors.push('time');
      if (!street) errors.push('street address');
      if (!city) errors.push('city');
      const form = (r.type.forms || [])[0];
      if (form === 1149236 && !ans.desc) errors.push('what you need done');
      if (form === 1149236 && !ans.heard) errors.push('how you heard about us');
      if (errors.length) { json(res, 400, { message: 'Please check: ' + errors.join(', ') + '.' }); return true; }

      let card = null, si = null;
      if (needsCard(r)) {
        if (!STRIPE_ON) { json(res, 503, { message: 'Card payments are not set up yet. Please call 847-922-3418.' }); return true; }
        const siId = clean(raw.setupIntentId, 80);
        if (!/^seti_[A-Za-z0-9]+$/.test(siId)) { json(res, 400, { message: 'Please add a card to book this visit.', code: 'card_needed' }); return true; }
        si = await stripe(`/v1/setup_intents/${siId}?expand[]=payment_method`);
        if (si.status !== 'succeeded' || !si.customer || !si.payment_method) { json(res, 402, { message: 'Your card wasn’t saved. Please try again.', code: 'card_not_saved' }); return true; }
        if ((si.metadata && si.metadata.email) !== who.email.toLowerCase()) { json(res, 400, { message: 'Please add your card again.', code: 'card_mismatch' }); return true; }
        if (si.metadata && si.metadata.acuity_appointment_id) { json(res, 400, { message: 'Please add your card again.', code: 'card_used' }); return true; }
        const pm = si.payment_method;
        card = pm.card ? { brand: pm.card.brand, last4: pm.card.last4 } : { brand: pm.type, last4: '' };
      }

      const address = `${street}, ${city}, IL ${zip}`;
      const ids = FIELDS[form] || {};
      const values = { address, city, ...ans };
      const fields = Object.entries(ids).filter(([k]) => values[k]).map(([k, id]) => ({ id, value: values[k] }));

      let appt;
      try {
        // Not admin and not noEmail: Acuity treats it like a booking from the website, so it checks
        // the time is still open, assigns a staff calendar, sends confirmations and notifications,
        // and syncs to the connected calendars.
        appt = await acuity('/appointments', { method: 'POST', body: {
          datetime, appointmentTypeID: r.typeId, firstName: who.firstName, lastName: who.lastName,
          email: who.email, phone: who.phone, timezone: TZ, ...(fields.length ? { fields } : {}),
        } });
      } catch (e) {
        log('Acuity booking failed:', e.status, e.message);
        if ((e.status === 400 || e.status === 409 || e.status === 422) && /avail|time|slot/i.test(e.message)) { json(res, 409, { message: 'That time was just taken. Please pick another time.', code: 'time_taken' }); return true; }
        json(res, 502, { message: 'We couldn’t book that time right now. Please call 847-922-3418.' }); return true;
      }
      log(`Acuity appointment ${appt.id} booked (${r.label}, type ${r.typeId}, area ${r.area})`);

      const notes = [
        `Booked online from the Get Dwell marketplace (${r.label}).`,
        `Address: ${address}.`,
        card ? `Card on file in Stripe: ${card.brand} ending ${card.last4} (customer ${si.customer}). Charge it after the work is done.` : 'No card needed for this visit.',
        ans.notes ? `Customer note: ${ans.notes}` : '',
      ].filter(Boolean).join('\n');
      try { await acuity(`/appointments/${appt.id}`, { method: 'PUT', query: { admin: 'true' }, body: { notes } }); }
      catch (e) { log(`Could not add notes to Acuity appointment ${appt.id}:`, e.message); }

      if (si) {
        try {
          await stripe(`/v1/setup_intents/${si.id}`, { method: 'POST', form: { 'metadata[acuity_appointment_id]': String(appt.id) } });
          await stripe(`/v1/customers/${si.customer}`, { method: 'POST', form: {
            'invoice_settings[default_payment_method]': si.payment_method.id, phone: who.phone,
            'address[line1]': street, 'address[city]': city, 'address[state]': 'IL', 'address[postal_code]': zip, 'address[country]': 'US',
            'metadata[last_acuity_appointment_id]': String(appt.id),
          } });
        } catch (e) { log('Stripe follow-up failed (appointment is booked):', e.message); }
      }

      // Jobber: client (found by email or new), property, and a request holding the visit and every answer
      let jobber = { status: 'skipped' };
      if (jobberForBooking) {
        const when = whenText(appt.datetime || datetime, TZ); when.acuityId = appt.id;
        const visitTitle = `${r.label} visit booked online, ${when.short}`;
        const lines = [
          'Booked online in the Get Dwell marketplace.',
          `Visit: ${r.label}, ${when.long} (Acuity #${appt.id}${appt.calendar ? ', ' + appt.calendar : ''})`,
          `Price: ${r.type.name}${Number(r.type.price) ? ' ($' + r.type.price + ')' : ''}`,
          card ? `Card on file in Stripe: ${card.brand} ending ${card.last4} (customer ${si.customer}). Charge it after the work is done.` : 'No card needed for this visit.',
          ans.desc ? `What they need done: ${ans.desc}` : '',
          ans.goals ? `Hoping the assessment helps with: ${ans.goals}` : '',
          ans.age ? `Home age: ${ans.age}` : '', ans.years ? `Lived there: ${ans.years}` : '', ans.extra ? `Other notes: ${ans.extra}` : '',
          ans.notes ? `Customer note: ${ans.notes}` : '',
          `Address: ${address}`, `Phone: ${who.phone}`, `Email: ${who.email}`,
          ans.heard ? `Heard about us: ${ans.heard}` : '',
        ].filter(Boolean);
        jobber = await jobberForBooking({ firstName: who.firstName, lastName: who.lastName, email: who.email, phone: who.phone, street1: street, city, state: 'IL', zip, service: r.label },
          when, { title: visitTitle, lines }, 'mkt-' + appt.id);
      }

      json(res, 200, { ok: true, id: appt.id, datetime: appt.datetime || datetime, card, jobber: jobber.status, manageUrl: appt.confirmationPage || null }); return true;
    }

    json(res, 404, { message: 'Not found' }); return true;
  };
}
