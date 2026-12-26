// بررسی استاتیک: هر import نسبی وجود دارد و نام‌های واردشده در ماژول مقصد export شده‌اند
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const files = [];
(function walk(dir) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) { if (!/node_modules|\.git|vendor/.test(p)) walk(p); }
    else if (f.endsWith('.js') || f.endsWith('.mjs')) files.push(p);
  }
})(join(root, 'js'));

function exportsOf(file) {
  const src = readFileSync(file, 'utf8');
  const names = new Set();
  for (const m of src.matchAll(/^export\s+(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z0-9_$]+)/gm)) names.add(m[1]);
  for (const m of src.matchAll(/^export\s*\{([^}]+)\}/gm)) {
    for (const part of m[1].split(',')) {
      const t = part.trim(); if (!t) continue;
      names.add(t.split(/\s+as\s+/).pop().trim());
    }
  }
  if (/^export\s+default/m.test(src)) names.add('default');
  return names;
}

let problems = 0;
for (const file of files) {
  const src = readFileSync(file, 'utf8');
  for (const m of src.matchAll(/import\s+([^;]+?)\s+from\s+['"]([^'"]+)['"]/g)) {
    const spec = m[2];
    if (!spec.startsWith('.')) continue;
    const target = resolve(dirname(file), spec);
    if (!existsSync(target)) { console.log(`MISSING FILE ${file.replace(root + '/', '')} -> ${spec}`); problems++; continue; }
    if (!target.endsWith('.js')) continue;
    const ex = exportsOf(target);
    const clause = m[1];
    const braced = clause.match(/\{([^}]*)\}/);
    if (braced) {
      for (const part of braced[1].split(',')) {
        const name = part.trim().split(/\s+as\s+/)[0].trim();
        if (!name) continue;
        if (!ex.has(name)) { console.log(`MISSING EXPORT ${file.replace(root + '/', '')} -> ${spec} :: ${name}`); problems++; }
      }
    }
  }
}
console.log(problems ? `\n${problems} import problem(s)` : 'ALL IMPORTS OK');
process.exit(problems ? 1 : 0);
