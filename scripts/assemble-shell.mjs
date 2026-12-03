#!/usr/bin/env node
/**
 * Builds a shell's (desktop / mobile) source from the website's source, so the shells never fall behind the website again.
 *
 *   node scripts/assemble-shell.mjs desktop [--out <dir>] [--check]
 *
 * 1. copies apps/website/src into <out>/src, leaving out what the shell lists under "exclude" in apps/<shell>/shell.json
 *    (public marketing pages, school websites, server-only routes, tests);
 * 2. copies apps/<shell>/overlay/src over it: the few files that are really different in that shell, plus the files only it has.
 * Without --out the result goes to apps/<shell>/src (the shell's own folder). With --check nothing is written: it lists the
 * files that would change, and exits 1 when apps/<shell>/src is not what the assembly produces.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shell = process.argv[2];
if (!shell || shell.startsWith('-')) { console.error('usage: assemble-shell.mjs <desktop|mobile> [--out dir] [--check]'); process.exit(2); }
const outIdx = process.argv.indexOf('--out');
const check = process.argv.includes('--check');
const shellDir = path.join(root, 'apps', shell);
const manifest = JSON.parse(fs.readFileSync(path.join(shellDir, 'shell.json'), 'utf8'));
const target = path.resolve(outIdx > 0 ? process.argv[outIdx + 1] : path.join(shellDir, 'src'));
const excluded = (rel) => (manifest.exclude ?? []).some((e) => rel === e || rel.startsWith(e.endsWith('/') ? e : `${e}/`)) || /\.test\.tsx?$/.test(rel);

function* walk(dir, base = '') {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = base ? `${base}/${entry.name}` : entry.name;
    if (entry.isDirectory()) yield* walk(path.join(dir, entry.name), rel);
    else yield rel;
  }
}

const plan = new Map(); // relative path -> absolute source
for (const rel of walk(path.join(root, 'apps/website/src'))) if (!excluded(rel)) plan.set(rel, path.join(root, 'apps/website/src', rel));
const overlayDir = path.join(shellDir, manifest.overlay ?? 'overlay', 'src');
if (fs.existsSync(overlayDir)) for (const rel of walk(overlayDir)) plan.set(rel, path.join(overlayDir, rel));

let changed = 0;
for (const [rel, from] of plan) {
  const to = path.join(target, rel);
  const want = fs.readFileSync(from);
  const have = fs.existsSync(to) ? fs.readFileSync(to) : null;
  if (have && have.equals(want)) continue;
  changed += 1;
  if (check) { console.log(`${have ? 'differs' : 'missing'}: ${rel}`); continue; }
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.writeFileSync(to, want);
}
console.log(`${shell}: ${plan.size} files assembled, ${changed} ${check ? 'out of date' : 'written'}.`);
process.exit(check && changed ? 1 : 0);
