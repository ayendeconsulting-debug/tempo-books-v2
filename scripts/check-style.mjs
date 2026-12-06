#!/usr/bin/env node
/**
 * Phase 40.9 — style check (runs in CI).
 *
 * Keeps the admin console, the shared UI package and every email on the
 * Calm ledger tokens:
 *  1. No raw hex colours outside the token files.
 *  2. No Tailwind palette colours (bg-green-600, text-gray-500 ...): use the
 *     theme utilities (bg-primary, text-muted-foreground ...).
 *  3. No font-family declarations outside the token files.
 *  4. Nowhere in apps/ or packages/: the retired green (#0F6E56) or serif
 *     headings (Georgia / Times).
 *
 * Exit code 1 lists every violation as file:line.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const root = process.cwd();
const SKIP_DIRS = new Set(['node_modules', '.next', 'dist', 'build', 'coverage', '.turbo']);

/** Strict areas: tokens only. */
const STRICT = [
  { dir: 'apps/admin/src', allow: [] },
  { dir: 'packages/ui/src', allow: ['packages/ui/src/theme.css'] },
  { dir: 'packages/emails/src', allow: ['packages/emails/src/tokens.ts'] },
];

/** Everywhere: retired brand values. */
const GLOBAL_DIRS = ['apps', 'packages'];
const GLOBAL_EXT = /\.(tsx?|css|html|svg|json|mjs)$/;

const HEX = /(?<![\w&])#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/g;
const PALETTE = /\b(?:bg|text|border|ring|fill|stroke|from|via|to|outline|divide|placeholder|accent|caret|decoration|shadow)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b/g;
// A literal font list (fontFamily: 'Arial', font-family: Georgia). References to
// tokens (fontStack, var(--font-sans)) and 'inherit' are fine.
const FONT = /font-family\s*:\s*(?!var\(|inherit)[^;}]+|fontFamily\s*:\s*['"`](?!inherit|var\()/gi;
const RETIRED = /#0F6E56|#1D9E75|\bGeorgia\b|Times New Roman/gi;

function walk(dir, out = []) {
  let entries;
  try { entries = readdirSync(dir); } catch { return out; }
  for (const name of entries) {
    if (SKIP_DIRS.has(name)) continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

const rel = (p) => relative(root, p).split(sep).join('/');
const problems = [];

function scan(file, text, re, label) {
  const lines = text.split('\n');
  lines.forEach((line, i) => {
    if (/style-check-ignore/.test(line)) return;
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(line))) problems.push(`${rel(file)}:${i + 1}  ${label}: ${m[0]}`);
  });
}

for (const { dir, allow } of STRICT) {
  for (const file of walk(join(root, dir))) {
    const r = rel(file);
    if (!/\.(tsx?|css)$/.test(r) || allow.includes(r) || /\.test\.tsx?$/.test(r)) continue;
    const text = readFileSync(file, 'utf8');
    scan(file, text, HEX, 'raw hex colour (use a theme token)');
    scan(file, text, PALETTE, 'Tailwind palette colour (use a theme utility)');
    scan(file, text, FONT, 'font-family outside the tokens');
  }
}

for (const dir of GLOBAL_DIRS) {
  for (const file of walk(join(root, dir))) {
    const r = rel(file);
    if (!GLOBAL_EXT.test(r) || r.endsWith('check-style.mjs') || /\.test\.tsx?$/.test(r)) continue;
    scan(file, readFileSync(file, 'utf8'), RETIRED, 'retired brand value');
  }
}

if (problems.length) {
  console.error(`Style check failed (${problems.length}):\n` + problems.map((p) => `  ${p}`).join('\n'));
  console.error('\nUse the Calm ledger tokens (packages/ui/src/theme.css, packages/emails/src/tokens.ts).');
  console.error('A line that truly needs a literal (e.g. a third-party brand colour) can end with a "style-check-ignore" comment.');
  process.exit(1);
}
console.log('Style check passed.');
