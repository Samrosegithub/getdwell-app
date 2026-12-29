// Apply the services review's edits to the master list (config/services.json).
//
//   node tools/apply-review.mjs <edits.json> [--write]
//
// edits.json is what the review page saved: { "s08": { name, how, price, priceChi, areas, ids, typeName, typeInfo, newTypes, desc, included, excluded, contactAreas, verdict, note, tasks }, ... }
// Without --write it prints what would change. With --write it saves config/services.json and
// config/sheet-rows.json (the services sheet's rows, Category to Description, in sheet order) for the sheet update.
// A description edited in the review replaces the Acuity description on the booking site (not in Acuity itself).
//
// Rules
// - name, how (book | request), price, priceChi and areas are the service's own.
// - ids: { area: typeId } for visits with one Acuity type per area, or { all: typeId }.
// - A service that shares its kind of visit with others (Drywall books a Handyman visit) gets a kind of its
//   own, copied from the shared one, before its areas, Acuity type or price change, so the others stay as they were.
// - What's included / not included (one item per line) go into the master list, so the booking site can show them.
// - Verdicts, notes and open follow-ups (who, due date) go to the sheet's Notes column. A "drop" verdict is reported, never applied on its own.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MASTER = path.join(HERE, '..', 'config', 'services.json');

export function applyReview(master, edits) {
  const M = structuredClone(master);
  const AREAS = Object.keys(M.areas);
  const report = [];
  const users = (k) => M.services.filter((s) => s.kind === k);
  const mainOf = (k) => (M.kinds[k] && M.kinds[k].main && M.services.find((s) => s.id === M.kinds[k].main)) || users(k).find((s) => s.booksBy === 'book') || users(k)[0];
  const ownKind = (s) => {
    const from = s.kind ? M.kinds[s.kind] : { label: s.service, type: null };
    if (s.kind && users(s.kind).length === 1) return M.kinds[s.kind];
    const key = 'k_' + s.id;
    M.kinds[key] = { ...structuredClone(from), label: s.service, from: s.kind || null, main: s.id };
    s.kind = key;
    return M.kinds[key];
  };
  for (const s of M.services) {
    const e = edits[s.id];
    if (!e) continue;
    const changes = [];
    if (e.name !== undefined && e.name.trim() && e.name !== s.service) { changes.push(`name: ${s.service} -> ${e.name}`); s.service = e.name.trim(); if (s.kind && s.kind.startsWith('k_') && M.kinds[s.kind]) M.kinds[s.kind].label = s.service; }
    if (e.how !== undefined && e.how !== s.booksBy) { changes.push(`books by: ${s.booksBy} -> ${e.how}`); s.booksBy = e.how; }
    const touchesKind = (e.ids && Object.keys(e.ids).length) || e.areas !== undefined || (e.price !== undefined && e.price !== s.price) || (e.priceChi !== undefined && e.priceChi !== s.priceChi) || (e.contactAreas !== undefined && JSON.stringify(e.contactAreas || []) !== JSON.stringify(s.contactAreas || []));
    if (s.booksBy === 'book' && (touchesKind || !s.kind)) {
      const before = s.kind;
      const k = (before && users(before).length > 1 && mainOf(before) !== s) || !before ? ownKind(s) : M.kinds[before];
      if (s.kind !== before) changes.push(`own kind of visit: ${s.kind} (was ${before || 'none'})`);
      if (e.ids && Object.keys(e.ids).length) {
        const clean = Object.fromEntries(Object.entries(e.ids).map(([a, v]) => [a, String(v || '').replace(/\D/g, '')]));
        if ('all' in clean) { k.type = clean.all ? Number(clean.all) : null; delete k.types; }
        else { k.types = Object.fromEntries(AREAS.map((a) => [a, clean[a] ? Number(clean[a]) : (k.types && k.types[a]) || null])); delete k.type; }
        changes.push(`Acuity type: ${JSON.stringify(k.types || k.type)}`);
        // a type picked from the review's list comes with its Acuity name, price, length and description
        for (const [id, info] of Object.entries(e.typeInfo || {})) {
          if (M.types[String(id)] || !Object.values(clean).includes(String(id))) continue;
          M.types[String(id)] = { name: info.name, minutes: Number(info.minutes) || 60, price: String(info.price ?? '0'), forms: [], ...(info.description ? { description: info.description } : {}), fromReview: true };
          changes.push(`new Acuity type ${id}: ${info.name}`);
        }
        if (e.typeName && k.type && !M.types[String(k.type)]) M.types[String(k.type)] = { name: e.typeName, minutes: 60, price: '0', forms: [], fromReview: true };
      }
      if (e.areas !== undefined) {
        const a = AREAS.filter((x) => e.areas.includes(x));
        if (a.length === AREAS.length) delete k.areas; else k.areas = a;
        changes.push(`areas: ${a.length === AREAS.length ? 'all 5' : a.join(', ') || 'none'}`);
      }
      if (e.contactAreas !== undefined) { const cf = AREAS.filter((x) => (e.contactAreas || []).includes(x)); if (cf.length) k.contactAreas = cf; else delete k.contactAreas; }
    }
    // new appointment types drafted in the review, still to be created in Acuity (they don't book until they have an ID)
    if (e.newTypes !== undefined) {
      M.draftTypes = (M.draftTypes || []).filter((d) => d.service !== s.id);
      for (const d of e.newTypes || []) {
        const areas = AREAS.filter((x) => (d.areas || []).includes(x));
        M.draftTypes.push({ service: s.id, name: d.name, minutes: Number(d.minutes) || 60, price: String(d.price || '0'), ...(d.description ? { description: d.description } : {}), areas, calendars: (d.calendars || []).map(Number), ...(d.category ? { category: d.category } : {}), private: d.private !== false, status: 'to create in Acuity' });
        changes.push(`new Acuity type to create: ${d.name} ($${d.price || 0}, ${Number(d.minutes) || 60} min) for ${areas.length === AREAS.length ? 'all 5 areas' : areas.join(', ')}`);
      }
      if (!M.draftTypes.length) delete M.draftTypes;
    }
    if (e.areas !== undefined) { const a = AREAS.filter((x) => e.areas.includes(x)); s.zips = a.length === AREAS.length ? 'all' : a.length ? a : null; }
    // areas decided as contact form (no Acuity type there on purpose)
    if (e.contactAreas !== undefined) {
      const cf = AREAS.filter((x) => (e.contactAreas || []).includes(x));
      if (JSON.stringify(cf) !== JSON.stringify(s.contactAreas || [])) {
        changes.push(`contact form in: ${cf.length ? cf.join(', ') : 'none'}`);
        if (cf.length) s.contactAreas = cf; else delete s.contactAreas;
      }
    }
    if (e.price !== undefined && e.price !== s.price) { changes.push(`price: ${s.price || '(none)'} -> ${e.price || '(none)'}`); s.price = e.price; }
    if (e.priceChi !== undefined && e.priceChi !== s.priceChi) { changes.push(`Chicagoland price: ${s.priceChi || '(none)'} -> ${e.priceChi || '(none)'}`); s.priceChi = e.priceChi; }
    if (e.desc !== undefined && e.desc !== (s.desc || '')) { changes.push('description: ' + (e.desc ? 'changed' : 'back to the Acuity description')); if (e.desc) s.desc = e.desc; else delete s.desc; }
    const list = t => String(t || '').split('\n').map(x => x.trim()).filter(Boolean);
    for (const [f, label] of [['included', 'what’s included'], ['excluded', 'not included']]) {
      if (e[f] === undefined) continue;
      const v = list(e[f]);
      if (JSON.stringify(v) === JSON.stringify(s[f] || [])) continue;
      changes.push(`${label}: ${v.length ? v.join('; ') : 'cleared'}`);
      if (v.length) s[f] = v; else delete s[f];
    }
    for (const t of (e.tasks || []).filter(t => (t.t || '').trim())) changes.push(`follow-up${t.done ? ' (done)' : ''}: ${t.t}${t.who ? ' - ' + t.who : ''}${t.due ? ' - due ' + t.due : ''}`);
    if (e.verdict) changes.push(`verdict: ${e.verdict}`);
    if (e.note) changes.push(`note: ${e.note}`);
    report.push({ id: s.id, service: s.service, changes, drop: e.verdict === 'drop' });
  }
  return { master: M, report };
}

// The services sheet's rows (columns A to I), in the master list's order (sheet rows 2 to 56)
export const descOf = (M, s) => {
  if (s.desc) return s.desc;
  const k = s.kind ? M.kinds[s.kind] : null;
  const id = k ? (k.type || Object.values(k.types || {}).find(Boolean)) : null;
  return id && M.types[String(id)] ? M.types[String(id)].description || '' : '';
};
export function sheetRows(M, edits = {}, oldRows = []) {
  const AL = Object.fromEntries(Object.entries(M.areas).map(([k, v]) => [k, v.label]));
  const total = Object.values(M.areas).reduce((n, a) => n + a.zips.length, 0);
  const typeName = (id) => (M.types[String(id)] || {}).name || `Acuity type ${id}`;
  const main = {};
  for (const [k, v] of Object.entries(M.kinds)) if (v.main) main[k] = v.main;
  for (const s of M.services) if (s.booksBy === 'book' && s.kind && !main[s.kind]) main[s.kind] = s.id;
  return M.services.map((s, i) => {
    const old = oldRows[i] || [];
    const k = s.kind ? M.kinds[s.kind] : null;
    let d = 'Contact form (Jobber, same as getdwell.com/contact)', id = null;
    // a contact-form service that also has an Acuity estimate type keeps it on record
    const kept = String(old[3] || '').match(/\. Acuity also has .+$/);
    if (s.booksBy !== 'book' && kept) d += kept[0];
    else if (s.booksBy !== 'book' && old[4] && /\d{6,}/.test(String(old[4]))) d += `. Acuity also has ${String(old[3]).replace(/^Contact form.*?has /, '')} ${String(old[4]).replace(/\D/g, '')}`;
    // a service that books another service's visit needs a type of its own: its cells stay empty
    if (s.booksBy === 'book' && s.kind && main[s.kind] !== s.id) d = null;
    else if (s.booksBy === 'book') {
      if (k && k.types) {
        const on = Object.entries(k.types).filter(([, t]) => t);
        d = on.length ? `${typeName(on[0][1])} (one per area)` : null;
        id = on.map(([a, t]) => `${AL[a]} ${t}`).join(' · ') || null;
      } else if (k && k.type) { d = typeName(k.type); id = String(k.type); }
      else d = null;
    }
    const zips = s.zips === 'all' ? `All 5 areas (${total} zips)` : Array.isArray(s.zips) ? s.zips.map((a) => AL[a]).join(', ') : s.zips ? `${AL[s.zips]} only (${M.areas[s.zips].zips.length} zips)` : null;
    const e = edits[s.id] || {};
    const todo = (e.tasks || []).filter(t => (t.t || '').trim() && !t.done).map(t => `To do: ${t.t.trim()}${t.who || t.due ? ' (' + [t.who, t.due].filter(Boolean).join(', ') + ')' : ''}.`).join(' ');
    const cfa = (s.contactAreas || []).length ? `Contact form in ${s.contactAreas.map((a) => (M.areas[a] || {}).label || a).join(', ')} (decided in review).` : '';
    const inc = [(s.included || []).length ? `Included: ${s.included.join('; ')}.` : '', (s.excluded || []).length ? `Not included: ${s.excluded.join('; ')}.` : ''].filter(Boolean).join(' ');
    const drafts = (M.draftTypes || []).filter((d) => d.service === s.id).map((d) => `To create in Acuity: ${d.name} ($${d.price}, ${d.minutes} min) for ${d.areas.length === Object.keys(M.areas).length ? 'all 5 areas' : d.areas.map((a) => AL[a]).join(', ')}.`).join(' ');
    const review = [e.verdict ? `Review: ${e.verdict[0].toUpperCase() + e.verdict.slice(1)}.` : '', e.note || '', todo, cfa, inc, drafts].filter(Boolean).join(' ');
    let notes = old[7] || null;
    if (review) notes = notes && !notes.includes(review) ? `${notes} | ${review}` : review;
    return [s.category, s.service, s.booksBy === 'book' ? 'Book online' : 'Contact form', d, id, zips, old[6] || null, notes, (s.booksBy === 'book' && descOf(M, s)) || s.desc || null];
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [file, flag] = process.argv.slice(2);
  if (!file) { console.error('usage: node tools/apply-review.mjs <edits.json> [--write]'); process.exit(1); }
  const edits = JSON.parse(readFileSync(file, 'utf8'));
  const master = JSON.parse(readFileSync(MASTER, 'utf8'));
  const { master: M, report } = applyReview(master, edits);
  for (const r of report) console.log(`${r.id} ${r.service}${r.drop ? '  [DROP: not applied, confirm first]' : ''}\n  ${r.changes.join('\n  ') || '(no changes)'}`);
  if (flag === '--write') {
    writeFileSync(MASTER, JSON.stringify(M, null, 1));
    const rowsFile = process.env.SHEET_ROWS || path.join(HERE, '..', 'config', 'sheet-rows.json');
    const oldRows = existsSync(rowsFile) ? JSON.parse(readFileSync(rowsFile, 'utf8')) : [];
    writeFileSync(path.join(HERE, '..', 'config', 'sheet-rows.json'), JSON.stringify(sheetRows(M, edits, oldRows)));
    console.log('saved config/services.json and config/sheet-rows.json');
  }
}
