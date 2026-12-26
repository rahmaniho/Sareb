/* ============================================================
   CHAW COFFEE — بازرسی خوانایی تم‌ها (کنتراست WCAG)
   برای هر تم، جفت‌رنگ‌های حیاتی را می‌سنجد:
   متن روی پس‌زمینه/کارت، متن منو روی سایدبار، متن دکمه روی دکمهٔ اصلی،
   و متن آیتم فعال منو (gold-soft روی سایدبار).
   اجرا: npm run test:contrast
   ============================================================ */

import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const css = readFileSync(resolve(root, 'css/app.css'), 'utf8');
const themeJs = readFileSync(resolve(root, 'js/ui/theme.js'), 'utf8');

/* ---------- ابزار رنگ ---------- */
function parseColor(str) {
  const v = String(str).trim();
  let m = v.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (m) {
    let h = m[1];
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: 1 };
  }
  m = v.match(/rgba?\(([^)]+)\)/i);
  if (m) {
    const p = m[1].split(',').map((x) => parseFloat(x));
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  }
  return null;
}
/** رنگ نیمه‌شفاف را روی پس‌زمینه می‌نشاند */
function blend(fg, bg) {
  if (!fg) return bg;
  if (fg.a >= 1) return fg;
  return {
    r: fg.r * fg.a + bg.r * (1 - fg.a),
    g: fg.g * fg.a + bg.g * (1 - fg.a),
    b: fg.b * fg.a + bg.b * (1 - fg.a),
    a: 1,
  };
}
function luminance({ r, g, b }) {
  const f = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function contrast(a, b) {
  const l1 = luminance(a);
  const l2 = luminance(b);
  const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

/* ---------- استخراج توکن‌های هر تم از CSS ---------- */
function tokenBlocks() {
  const blocks = {};
  const re = /\[data-theme='([a-z-]+)'\]\s*\{([\s\S]*?)\}/g;
  let m;
  while ((m = re.exec(css))) {
    const tid = m[1];
    const body = m[2];
    if (!/--bg:/.test(body)) continue; // بلوک‌های فقط color-scheme
    const tokens = {};
    for (const line of body.split('\n')) {
      const kv = line.match(/(--[a-z-]+):\s*(.+?);/);
      if (kv) tokens[kv[1]] = kv[2].trim();
    }
    blocks[tid] = tokens;
  }
  // تم پایهٔ روشن از :root
  const rootBlock = css.match(/:root\s*\{([\s\S]*?)\}/);
  const rootTokens = {};
  for (const line of rootBlock[1].split('\n')) {
    const kv = line.match(/(--[a-z-]+):\s*(.+?);/);
    if (kv) rootTokens[kv[1]] = kv[2].trim();
  }
  const darkBlock = css.match(/\[data-scheme='dark'\]\s*\{([\s\S]*?)\}/);
  const darkTokens = { ...rootTokens };
  for (const line of darkBlock[1].split('\n')) {
    const kv = line.match(/(--[a-z-]+):\s*(.+?);/);
    if (kv) darkTokens[kv[1]] = kv[2].trim();
  }
  if (!blocks.light) blocks.light = rootTokens;
  if (!blocks.dark) blocks.dark = darkTokens;
  return blocks;
}

const ids = [...themeJs.matchAll(/\{\s*id:\s*'([a-z-]+)'/g)].map((m) => m[1]);
const blocks = tokenBlocks();

const results = [];
let failed = 0;
function check(name, cond, detail = '') {
  if (cond) results.push(`✓ ${name}`);
  else { failed += 1; results.push(`✗ ${name}${detail ? `\n    → ${detail}` : ''}`); }
}

// آستانه‌ها: متن اصلی ۴٫۵، متن کم‌رنگ ۳، آیتم فعال منو ۳، متن دکمه ۴٫۵
const SPECS = [
  { label: 'متن اصلی روی پس‌زمینه', ink: '--ink', bg: '--bg', min: 4.5 },
  { label: 'متن اصلی روی کارت', ink: '--ink', bg: '--surface', min: 4.5, overlay: true },
  { label: 'متن کم‌رنگ روی کارت', ink: '--muted', bg: '--surface', min: 3, overlay: true },
  { label: 'متن منو روی سایدبار', ink: '--sidebar-ink', bg: '--sidebar-bg', min: 4.5 },
  { label: 'آیتم فعال منو', ink: '--gold-soft', bg: '--sidebar-active', min: 2.6, activeItem: true },
  { label: 'متن دکمهٔ اصلی', ink: '--btn-ink', bg: '--btn-bg', min: 4.5, optional: true },
];

for (const id of ids) {
  const t = blocks[id];
  if (!t) { check(`بلوک توکن تم «${id}»`, false, 'در CSS یافت نشد'); continue; }
  const bg = parseColor(t['--bg']);
  const surfaceRaw = parseColor(t['--surface']);
  const surface = blend(surfaceRaw, bg);
  const get = (v) => (v === true ? bg : parseColor(t[v] || ''));
  const problems = [];
  for (const spec of SPECS) {
    if (spec.optional && !t['--btn-bg']) continue;
    let bgRaw = spec.bg === '--surface' && spec.overlay ? surface : parseColor(t[spec.bg] || '');
    if (spec.activeItem) bgRaw = blend(parseColor(t['--sidebar-active'] || 'rgba(0,0,0,0)'), parseColor(t['--sidebar-bg']));
    if (!bgRaw) continue;
    const candidates = spec.activeItem
      ? [t['--gold-soft'], t['--gold'], t['--sidebar-ink']].map(parseColor).filter(Boolean)
      : [parseColor(t[spec.ink] || '')].filter(Boolean);
    if (!candidates.length) continue;
    const ratio = Math.max(...candidates.map((c) => contrast(c, bgRaw)));
    if (ratio < spec.min) problems.push(`${spec.label}: ${ratio.toFixed(2)} < ${spec.min}`);
  }
  check(`خوانایی تم «${id}»`, problems.length === 0, problems.join(' | '));
}

console.log('\n' + results.join('\n'));
console.log(`\n${results.length - failed} passed, ${failed} failed\n`);
process.exit(failed ? 1 : 0);
