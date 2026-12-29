// Applying the services review's edits to the master list.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applyReview, sheetRows } from '../tools/apply-review.mjs';

const master = JSON.parse(readFileSync(new URL('../config/services.json', import.meta.url), 'utf8'));
const byId = (M, id) => M.services.find((s) => s.id === id);
let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log('  ok', name); };

check('nothing changes without edits', () => {
  const { master: M, report } = applyReview(master, {});
  assert.deepEqual(M, master); assert.equal(report.length, 0);
  const rows = sheetRows(M); assert.equal(rows.length, 55);
  assert.deepEqual(rows[7].slice(0, 5), ['Craftsman / Handyman', 'Handyman Services', 'Book online', 'Professional Craftsperson - 2 hours (TN) (one per area)', 'Northshore 47065648 · Chicagoland 47065690 · Less than 20 min 49406610 · 20-40 min 49406417 · Greater than 40 min 64462217']);
  assert.equal(rows[0][2], 'Contact form'); assert.match(rows[7][8], /two hours at \$349/);
});

check('the main service of a kind changes that kind: a Greater than 40 min handyman type, a new price', () => {
  const { master: M } = applyReview(master, { s08: { ids: { gt40: '71234567' }, price: '$325 for the first 2 hours, then $139 an hour', verdict: 'change', note: 'Try $325' } });
  assert.equal(M.kinds.handy.types.gt40, 71234567); assert.equal(M.kinds.handy.types.northshore, 47065648);
  assert.equal(byId(M, 's08').price, '$325 for the first 2 hours, then $139 an hour');
  assert.equal(byId(M, 's10').kind, 'handy'); // Drywall still books a Handyman visit
  assert.match(sheetRows(M, { s08: { verdict: 'change', note: 'Try $325' } })[7][7], /Review: Change\. Try \$325/);
});

check('a service that shares a kind gets its own before its type changes', () => {
  const { master: M, report } = applyReview(master, { s10: { ids: { all: '72000001' }, typeName: 'Drywall Repair - 2 hours', name: 'Drywall & Plaster Repair' } });
  const s = byId(M, 's10');
  assert.equal(s.kind, 'k_s10'); assert.equal(M.kinds.k_s10.type, 72000001); assert.equal(M.kinds.k_s10.label, 'Drywall & Plaster Repair');
  assert.equal(M.kinds.handy.types.northshore, 47065648); assert.equal(byId(M, 's08').kind, 'handy');
  assert.equal(M.types['72000001'].name, 'Drywall Repair - 2 hours');
  assert.ok(report[0].changes.some((c) => c.startsWith('own kind')));
});

check('areas, contact form switch, description and drop', () => {
  const { master: M, report } = applyReview(master, {
    s32: { how: 'request' },
    s16: { areas: ['northshore', 'chicagoland'], desc: 'Interior and exterior painting.' },
    s55: { verdict: 'drop' },
    s09: { areas: ['northshore', 'chicagoland', 'lt20'] },
  });
  assert.equal(byId(M, 's32').booksBy, 'request');
  assert.deepEqual(byId(M, 's16').zips, ['northshore', 'chicagoland']); assert.equal(byId(M, 's16').desc, 'Interior and exterior painting.');
  assert.deepEqual(M.kinds.chore.areas, ['northshore', 'chicagoland', 'lt20']);
  assert.ok(report.find((r) => r.id === 's55').drop); assert.equal(byId(M, 's55').booksBy, 'request');
  const rows = sheetRows(M); assert.equal(rows[31][2], 'Contact form'); assert.equal(rows[15][5], 'Northshore, Chicagoland'); assert.equal(rows[15][8], 'Interior and exterior painting.');
});

check('a contact-form service switched to book online with a type books through a kind of its own', () => {
  const { master: M } = applyReview(master, { s16: { how: 'book', ids: { all: '73000001' } } });
  const s = byId(M, 's16'); assert.equal(s.booksBy, 'book'); assert.equal(s.kind, 'k_s16'); assert.equal(M.kinds.k_s16.type, 73000001);
});

check('what is included goes to the master list; follow-ups go to the sheet notes, done ones left out', () => {
  const edits = {
    s08: { included: 'Up to 2 hours of work\n All tools \n', excluded: 'Materials', tasks: [{ t: 'Add a Greater than 40 min type', who: 'Sam', due: '2027-01-08', done: false }, { t: 'Old item', done: true }] },
    s07: { included: 'Adjust the track', verdict: 'change' },
    s25: { included: 'Adjust the track' },
  };
  const { master: M, report } = applyReview(master, edits);
  assert.deepEqual(byId(M, 's08').included, ['Up to 2 hours of work', 'All tools']); assert.deepEqual(byId(M, 's08').excluded, ['Materials']);
  assert.deepEqual(byId(M, 's25').included, ['Adjust the track']);
  assert.ok(report.find((r) => r.id === 's08').changes.some((c) => c.includes('follow-up: Add a Greater than 40 min type - Sam - due 2027-01-08')));
  const rows = sheetRows(M, edits);
  assert.ok(rows[7][7].includes('To do: Add a Greater than 40 min type (Sam, 2027-01-08).'));
  assert.ok(!rows[7][7].includes('Old item'));
  assert.ok(rows[7][7].includes('Included: Up to 2 hours of work; All tools.') && rows[7][7].includes('Not included: Materials.'));
  const again = applyReview(M, { s08: { included: '' } }).master;
  assert.equal(byId(again, 's08').included, undefined);
});

check('a type picked from the list brings its name, price, length and description; contact-form areas are recorded', () => {
  const edits = {
    s11: { ids: { all: '71112223' }, typeInfo: { 71112223: { name: 'Installation - Grab Bars (B)', price: '259', minutes: 120, description: 'We charge $259.00 for the installation.' } } },
    s08: { contactAreas: ['gt40'] },
  };
  const { master: M, report } = applyReview(master, edits);
  assert.equal(byId(M, 's11').kind, 'k_s11'); assert.equal(M.kinds.k_s11.type, 71112223);
  assert.deepEqual(M.types['71112223'], { name: 'Installation - Grab Bars (B)', minutes: 120, price: '259', forms: [], description: 'We charge $259.00 for the installation.', fromReview: true });
  assert.deepEqual(byId(M, 's08').contactAreas, ['gt40']); assert.deepEqual(M.kinds.handy.contactAreas, ['gt40']);
  assert.ok(report.find((r) => r.id === 's08').changes.includes('contact form in: gt40'));
  const rows = sheetRows(M, edits);
  assert.ok(rows[7][7].includes('Contact form in Greater than 40 min (decided in review).'));
  const st = applyReview(master, { s10: { contactAreas: ['gt40'] } }).master;
  assert.equal(byId(st, 's10').kind, 'k_s10'); assert.deepEqual(st.kinds.k_s10.contactAreas, ['gt40']); assert.equal(st.kinds.handy.contactAreas, undefined);
  const pa = applyReview(master, { s15: { perArea: true, areas: ['northshore', 'chicagoland'], ids: { northshore: '37636284', chicagoland: '37636284', lt20: '', m20to40: '', gt40: '' } } }).master;
  assert.deepEqual(pa.kinds.base.types, { northshore: 37636284, chicagoland: 37636284, lt20: null, m20to40: null, gt40: null }); assert.equal(pa.kinds.base.type, undefined);
  assert.equal(rows[10][8], 'We charge $259.00 for the installation.');
});
check('a new type drafted in the review is kept as a draft to create in Acuity, and goes in the sheet notes', () => {
  const edits = { s31: { newTypes: [{ key: 'nt1', name: 'Plumbing Repair - 2 hour minimum', price: '349', minutes: 120, description: 'A licensed plumber for leaks and drains.', areas: ['northshore', 'chicagoland'], calendars: [9485711], category: '1. Schedule a Plumber', private: true }] } };
  const { master: M, report } = applyReview(master, edits);
  assert.equal(M.draftTypes.length, 1);
  assert.deepEqual([M.draftTypes[0].service, M.draftTypes[0].minutes, M.draftTypes[0].areas, M.draftTypes[0].calendars, M.draftTypes[0].status], ['s31', 120, ['northshore', 'chicagoland'], [9485711], 'to create in Acuity']);
  assert.ok(report.find((r) => r.id === 's31').changes.some((c) => c.startsWith('new Acuity type to create: Plumbing Repair')));
  const s31 = M.services.find((s) => s.id === 's31'), k = M.kinds[s31.kind];
  assert.ok(!k || (!k.type && !Object.values(k.types || {}).some(Boolean)), 'a draft does not make it bookable');
  const rows = sheetRows(M, edits, []);
  assert.match(rows[M.services.indexOf(s31)][7], /To create in Acuity: Plumbing Repair - 2 hour minimum \(\$349, 120 min\) for Northshore, Chicagoland\./);
  const cleared = applyReview(M, { s31: { newTypes: [] } }).master; assert.equal(cleared.draftTypes, undefined);
});


console.log(`${passed} apply-review checks passed`);
