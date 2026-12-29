// Get Dwell guides shown inside the marketplace page. The text comes live from
// getdwell.com's public WordPress feed (no login), so an edit there shows up here
// within the hour. Only the articles listed below can be asked for. The page gets
// plain text blocks, never HTML, so nothing in an article can run on this site.
export const GUIDE_SLUGS = [
  'what-to-ask-before-hiring-a-bathroom-remodeling-contractor-in-chicago',
  'bathroom-remodeling-and-renovation-mistakes-homeowners-regret-most',
  'what-should-be-included-in-a-bathroom-remodeling-estimate',
  'renovate-or-remodel-in-2026',
];
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', hellip: '…' };
const chr = (n) => { try { return String.fromCodePoint(n); } catch { return ''; } };
const decode = (s) => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));/gi, (m, h, d, n) => (h ? chr(parseInt(h, 16)) : d ? chr(Number(d)) : NAMED[n.toLowerCase()] ?? m));

// article HTML -> [{ k: 'h' | 'p', t } | { k: 'ul', items: [text] }]
export function toBlocks(html) {
  const src = String(html || '').replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|form|figure|noscript|iframe|svg|button)\b[\s\S]*?<\/\1\s*>/gi, '');
  const out = []; let buf = '', kind = 'p';
  const flush = () => {
    const t = decode(buf).replace(/\s+/g, ' ').trim(); buf = '';
    if (!t) return;
    const last = out[out.length - 1];
    if (kind !== 'li') out.push({ k: kind, t });
    else if (last && last.k === 'ul') last.items.push(t);
    else out.push({ k: 'ul', items: [t] });
  };
  let inLi = 0;
  for (const m of src.matchAll(/<(\/?)([a-z][a-z0-9]*)\b[^>]*>|([^<]+)|</gi)) {
    if (!m[2]) { buf += m[3] ?? '<'; continue; }
    const tag = m[2].toLowerCase(), close = m[1] === '/';
    if (tag === 'br') { buf += ' '; continue; }
    if (!/^(h[1-6]|p|li|ul|ol|div|section|article|blockquote|table|tr|td|th|hr)$/.test(tag)) continue; // inline: keep its text
    flush();
    if (tag === 'li') inLi = Math.max(0, inLi + (close ? -1 : 1));
    kind = /^h[1-6]$/.test(tag) && !close ? 'h' : inLi ? 'li' : 'p';
  }
  flush();
  return out;
}

export function createGuides({ base, json, log, ttlMs = 60 * 60 * 1000 }) {
  const cache = new Map(), busy = new Map();
  async function load(slug) {
    const r = await fetch(`${base}/wp-json/wp/v2/posts?slug=${slug}&_fields=slug,content`, { signal: AbortSignal.timeout(10000), headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error('feed answered ' + r.status);
    const post = (await r.json())?.[0];
    const blocks = toBlocks(post?.content?.rendered);
    if (!blocks.length) throw new Error('article not in the feed');
    cache.set(slug, { at: Date.now(), blocks });
    return blocks;
  }
  return async function handleGuide(res, slug) {
    if (!GUIDE_SLUGS.includes(slug)) return json(res, 404, { message: 'No such guide.' });
    const hit = cache.get(slug);
    if (hit && Date.now() - hit.at < ttlMs) return json(res, 200, { blocks: hit.blocks });
    try {
      if (!busy.has(slug)) busy.set(slug, load(slug).finally(() => busy.delete(slug)));
      return json(res, 200, { blocks: await busy.get(slug) });
    } catch (e) {
      log(`Guide ${slug} did not load from ${base}: ${e.message}`);
      if (hit) return json(res, 200, { blocks: hit.blocks }); // last good copy
      return json(res, 502, { message: 'The full article is not available right now.', code: 'guide' });
    }
  };
}
