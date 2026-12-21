"""Port the canvas MVP (.dc.html) to a standalone Vue 3 page.

Usage: python3 port.py SOURCE.dc.html OUT_DIR
Writes OUT_DIR/index.html. Images: the logo and the three category
illustrations load from getdwell.com; the Best-of mark is a local file.
"""
import re, sys, os

SRC, OUT = sys.argv[1], sys.argv[2]
s = open(SRC, encoding='utf-8').read()

ASSETS = {
    '/_blob/7668a548b4a9dd73669fe62b2e922d73': 'https://getdwell.com/wp-content/uploads/2023/01/get-dwell-logo.svg',
    '/_blob/aec6b6a6f670ec6e03704ddfcf5f6ee0': 'https://getdwell.com/wp-content/uploads/2023/01/home-repair-with-burst.svg',
    '/_blob/0a2db9cd983e8a8a3415c9f3199bc2b9': 'https://getdwell.com/wp-content/uploads/2023/01/home-improvement-with-burst.svg',
    '/_blob/30c049fc5d8caf3fb0f35907787f317e': 'https://getdwell.com/wp-content/uploads/2023/01/home-maintenance-with-burst.svg',
    '/_blob/c849edce61fb9f4b223ffadbb5e91e40': 'best-of.png',
    '/_blob/73593caa639076032aab219eea02bdda': 'icons/improve-remodeling.svg',
    '/_blob/27c9cea1d287db85f1eebe4e84e1ff6a': 'icons/repair-carpentry.svg',
    '/_blob/398072ee96e27cc2256074b371c113e0': 'icons/repair-handyman-services.svg',
    '/_blob/29c7a9c24d3c563e1e57a282483cbd78': 'icons/repair-painting.svg',
    '/_blob/837bff56ed743894d05713e13b438a0a': 'icons/maintain-pressure-washing.svg',
    '/_blob/165f726a6f2acf74a156c1bcd51c6c8f': 'icons/maintain-whole-house-assessment.svg',
    '/_blob/ea4ff3966713db4b16ac8b79059eaa64': 'icons/improve-door-window-installation.svg',
    '/_blob/14d670803aafb233a76bd0076dd195ab': 'icons/repair-electrical.svg',
    '/_blob/936bf0f4ee8041e4dba9156198519b24': 'icons/repair-plumbing.svg',
    '/_blob/bb2156f49aeeb9f8268d64838fa66b41': 'icons/repair-exterior-siding-repair.svg',
    '/_blob/c81d58c6924c2eaef09822690114e3b8': 'icons/repair-roof-repair.svg',
    '/_blob/ef8d82e42c204c7712ffb901b2d637d7': 'icons/repair-gutter-downspout-repair.svg',
    '/_blob/dc320985d6afccd239065004b35d4e9a': 'icons/improve-window-well-cover-installation.svg',
    '/_blob/800894a856f657642c2457f37d1e722f': 'icons/maintain-air-duct-cleaning.svg',
    '/_blob/5005d776cf9654f5ec75c1518c5c85a3': 'icons/maintain-attic-insulation-installation.svg',
    '/_blob/9e872ab8df10840f72d71cb30838234c': 'icons/improve-backsplash-installation.svg',
    '/_blob/c3bf646ac5175cec19477ac5eedbac48': 'icons/repair-masonry-repair.svg',
    '/_blob/bdba9b656c0dedeb8e222f7b08f35e7d': 'icons/repair-deck-repair-refinish.svg',
    '/_blob/a69dc5389bc2213c1ede7f46ba9883a7': 'icons/repair-fence-gate-repair.svg',
    '/_blob/7225ebc8c6fdf5f2c32e743b039f818b': 'icons/repair-mailbox-post-repair.svg',
    '/_blob/4cfedfdff8d8d983738600418ddb125b': 'icons/repair-basement-flood-mediation.svg',
    '/_blob/8c6a0724e626958bbd6848af4e405e97': 'icons/maintain-mold-cleanup-remediation.svg',
}
for k, v in ASSETS.items():
    s = s.replace(k, v)
# hero: the sunburst image lived only on the canvas; draw the burst in CSS instead
s = re.sub(r'\.hero\{background:#004EC2 url\([^)]*\) center/cover no-repeat\}',
           '.hero{background:#004EC2 repeating-conic-gradient(from 0deg at 78% 40%, #0a59cf 0deg 5deg, #004EC2 5deg 12deg)}', s)
assert '/_blob/' not in s, re.findall(r'/_blob/\w+', s)

xdc = s[s.index('<x-dc>') + 6: s.index('</x-dc>')]
helmet = xdc[xdc.index('<helmet>') + 8: xdc.index('</helmet>')]
tpl = xdc[xdc.index('</helmet>') + 9:]
script = s[s.index('data-dc-script'):]
script = script[script.index('>') + 1: script.index('</script>')]

LOOP = []          # stack of loop variable names
ROOT_OK = {'true', 'false', 'null'}

def expr(path):
    path = path.strip()
    root = re.split(r'[.\[]', path)[0]
    if root in ROOT_OK or re.fullmatch(r'-?\d+(\.\d+)?', path):
        return path
    if any(root == lv for lv in LOOP):
        return path
    return 'v.' + path

def hole_attr(val):
    """Attribute value -> (bound?, vue expression or literal)."""
    m = re.fullmatch(r'\{\{\s*([^}]+?)\s*\}\}', val)
    if m:
        return True, expr(m.group(1))
    if '{{' in val:
        parts = re.split(r'(\{\{\s*[^}]+?\s*\}\})', val)
        out = []
        for p in parts:
            mm = re.fullmatch(r'\{\{\s*([^}]+?)\s*\}\}', p)
            if mm:
                out.append('${' + expr(mm.group(1)) + '}')
            elif p:
                out.append(p.replace('`', '\\`'))
        return True, '`' + ''.join(out) + '`'
    return False, val

ATTR_RE = re.compile(r'([^\s=/>]+)(?:\s*=\s*("([^"]*)"|\'([^\']*)\'))?')
TAG_RE = re.compile(r'<(/?)([a-zA-Z][\w-]*)((?:\s+[^\s=/>]+(?:\s*=\s*(?:"[^"]*"|\'[^\']*\'))?)*)\s*(/?)>')

out = []
pos = 0
stack = []  # (tag, pushed_loopvar)
for m in TAG_RE.finditer(tpl):
    text = tpl[pos:m.start()]
    out.append(re.sub(r'\{\{\s*([^}]+?)\s*\}\}', lambda mm: '{{ ' + expr(mm.group(1)) + ' }}', text))
    pos = m.end()
    closing, tag, attrs, selfclose = m.group(1), m.group(2), m.group(3), m.group(4)
    if closing:
        if tag in ('sc-if', 'sc-for'):
            t, pushed = stack.pop()
            if pushed:
                LOOP.pop()
            out.append('</template>')
        else:
            out.append(f'</{tag}>')
        continue
    alist = []
    for am in ATTR_RE.finditer(attrs):
        name = am.group(1)
        val = am.group(3) if am.group(3) is not None else (am.group(4) if am.group(4) is not None else None)
        alist.append((name, val))
    if tag == 'sc-if':
        d = dict(alist)
        out.append(f'<template v-if="{hole_attr(d["value"])[1]}">')
        stack.append((tag, False))
        continue
    if tag == 'sc-for':
        d = dict(alist)
        lst = hole_attr(d['list'])[1]
        var = d['as']
        out.append(f'<template v-for="({var}, idx_{var}) in {lst}" :key="idx_{var}">')
        LOOP.append(var)
        stack.append((tag, True))
        continue
    is_checkbox = tag == 'input' and any(n == 'type' and v == 'checkbox' for n, v in alist)
    parts = []
    for name, val in alist:
        if name.startswith('hint-'):
            continue
        if val is None:
            parts.append(name)
            continue
        bound, x = hole_attr(val)
        low = name.lower()
        if low in ('onclick', 'onchange', 'oninput'):
            if low == 'onclick':
                ev = 'click'
            elif tag in ('input', 'textarea') and not is_checkbox:
                ev = 'input'
            else:
                ev = 'change'
            parts.append(f'@{ev}="{x}"')
        elif bound:
            parts.append(f':{name}="{x}"')
        else:
            parts.append(f'{name}="{val}"')
    a = (' ' + ' '.join(parts)) if parts else ''
    out.append(f'<{tag}{a}{" /" if selfclose else ""}>')
out.append(tpl[pos:])
vue_tpl = ''.join(out)
assert not LOOP and not stack

title = re.search(r'<title>(.*?)</title>', s).group(1).replace(' (date tiles)', '').replace(' (phone)', '')
html = f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
{helmet.strip()}
<style>[v-cloak]{{display:none}}</style>
</head>
<body>
<div id="app" v-cloak></div>
<script type="text/x-template" id="tpl">
{vue_tpl.strip()}
</script>
<script src="https://unpkg.com/vue@3.4.38/dist/vue.global.prod.js"></script>
<script>
class DCLogic {{
  constructor(props) {{ this.props = props || {{}}; }}
  setState(u) {{ Object.assign(this.state, u); }}
}}
{script.strip()}
(function () {{
  var q = new URLSearchParams(location.search);
  var whenStyle = q.get('when') === 'tiles' ? 'tiles' : (q.get('when') === 'list' ? 'list' : 'tiles');
  Vue.createApp({{
    template: '#tpl',
    setup: function () {{
      var comp = new Component({{ whenStyle: whenStyle }});
      comp.state = Vue.reactive(comp.state);
      var v = Vue.computed(function () {{ return comp.renderVals(); }});
      return {{ v: v }};
    }}
  }}).mount('#app');
}})();
</script>
</body>
</html>
'''
os.makedirs(OUT, exist_ok=True)
open(os.path.join(OUT, 'index.html'), 'w', encoding='utf-8').write(html)
print('wrote', os.path.join(OUT, 'index.html'), len(html))
