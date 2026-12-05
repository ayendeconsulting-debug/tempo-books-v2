#!/usr/bin/env node
// Fails when a tracked text file has a UTF-8 BOM, CRLF line endings,
// invalid UTF-8, or mojibake (UTF-8 that was decoded as cp1252 and re-saved).
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const TEXT = /\.(ts|tsx|js|mjs|cjs|jsx|json|css|scss|md|mdx|html|yml|yaml|toml|sql|txt|env\.example)$/i;
const SKIP = /(^|\/)(pnpm-lock\.yaml|node_modules\/|dist\/|\.next\/)/;

// Sequences that only appear when UTF-8 bytes were read as cp1252/latin-1.
// Written as escapes so this file does not match its own patterns.
const MOJIBAKE = [
  new RegExp('\\u00E2\\u20AC[\\u0090-\\u00BF\\u2018-\\u203A\\u0152-\\u0178\\u02C6\\u02DC\\u2122]'),
  new RegExp('\\u00C3[\\u0080-\\u00BF\\u2018-\\u203A\\u0152-\\u0178]'),
  new RegExp('\\u00C2[\\u00A0-\\u00BF]'),
  new RegExp('\\u00F0\\u0178'),
  new RegExp('\\uFFFD'),
];

const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
  .split('\0')
  .filter((f) => f && TEXT.test(f) && !SKIP.test(f));

const problems = [];

// Line endings are checked on what git stores (the index), so a Windows
// checkout with core.autocrlf does not trip the check.
for (const row of execFileSync('git', ['ls-files', '--eol'], { encoding: 'utf8' }).split('\n')) {
  const m = row.match(/^i\/(crlf|mixed)\s.*\t(.+)$/);
  if (m && TEXT.test(m[2]) && !SKIP.test(m[2])) problems.push(`${m[2]}: ${m[1].toUpperCase()} line endings in repository`);
}
const decoder = new TextDecoder('utf-8', { fatal: true });

for (const file of files) {
  let buf;
  try { buf = readFileSync(file); } catch { continue; }
  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) problems.push(`${file}: UTF-8 BOM`);
  let text;
  try { text = decoder.decode(buf); } catch { problems.push(`${file}: invalid UTF-8`); continue; }
  const lines = text.split('\n');
  lines.forEach((line, i) => {
    if (MOJIBAKE.some((re) => re.test(line))) problems.push(`${file}:${i + 1}: mojibake`);
  });
}

if (problems.length) {
  console.error(`Encoding check failed (${problems.length}):\n` + problems.map((p) => '  ' + p).join('\n'));
  process.exit(1);
}
console.log(`Encoding check passed (${files.length} files).`);
