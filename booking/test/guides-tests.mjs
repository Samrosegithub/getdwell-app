// Guides from getdwell.com's feed, against a stand-in feed. Usage: node test/guides-tests.mjs
import http from 'node:http';
import assert from 'node:assert/strict';
import { toBlocks, createGuides, GUIDE_SLUGS } from '../guides.js';
let pass = 0; const check = async (n, f) => { await f(); pass++; console.log('  ok', n); };
await check('article HTML becomes headings, paragraphs and lists, as plain text', () => {
  assert.deepEqual(toBlocks('<!-- wp:heading --><h2 class="a">Tubs &amp; showers</h2><p>Don&#8217;t <strong>skip</strong> <a href="x">this</a>.<br>OK</p><ul><li>One</li><li><p>Two</p></li></ul><div>Loose</div><script>alert(1)</script><p>&lt;img onerror=x&gt;</p>'),
    [{ k: 'h', t: 'Tubs & showers' }, { k: 'p', t: 'Don’t skip this. OK' }, { k: 'ul', items: ['One', 'Two'] }, { k: 'p', t: 'Loose' }, { k: 'p', t: '<img onerror=x>' }]);
});
let hits = 0, mode = 'ok';
const feed = http.createServer((req, res) => { hits++; if (mode === 'down') { res.writeHead(500); return res.end(); } res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(mode === 'none' ? [] : [{ content: { rendered: '<p>Hello</p>' } }])); });
await new Promise((r) => feed.listen(0, '127.0.0.1', r));
const make = (ttlMs) => createGuides({ base: `http://127.0.0.1:${feed.address().port}`, json: (res, s, o) => { res.s = s; res.o = o; }, log: () => {}, ttlMs });
const ask = async (g, slug) => { const r = {}; await g(r, slug); return r; };
await check('loads once, then uses its copy', async () => { const g = make(60000); assert.deepEqual((await ask(g, GUIDE_SLUGS[0])).o.blocks, [{ k: 'p', t: 'Hello' }]); await ask(g, GUIDE_SLUGS[0]); assert.equal(hits, 1); });
await check('only the listed guides', async () => { const n = hits; assert.equal((await ask(make(1), 'some-other-post')).s, 404); assert.equal(hits, n); });
await check('feed down: last good copy, or a clear error', async () => { mode = 'ok'; const g = make(-1); await ask(g, GUIDE_SLUGS[1]); mode = 'down'; assert.equal((await ask(g, GUIDE_SLUGS[1])).s, 200); assert.equal((await ask(g, GUIDE_SLUGS[2])).s, 502); mode = 'none'; assert.equal((await ask(g, GUIDE_SLUGS[3])).s, 502); });
feed.close(); console.log(`\n${pass} guide checks passed`);
