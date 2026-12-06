import * as React from 'react';
import { A, Button, Divider, H1, H2, Image, P } from './layout';

/* ──────────────────────────────────────────────────────────────────────────
   Phase 40.9 — marketing content blocks. Admin-written templates are a list
   of these blocks; they always render inside the shared layout, so no
   marketing email can drift from the brand. Text is plain text with
   {{variables}}, **bold** and [link text](https://url). Blank lines start
   a new paragraph. No raw HTML is ever accepted.
   ────────────────────────────────────────────────────────────────────────── */

export type Block =
  | { type: 'heading'; text: string; level?: 1 | 2 }
  | { type: 'text'; text: string }
  | { type: 'button'; label: string; url: string }
  | { type: 'image'; src: string; alt: string; href?: string }
  | { type: 'divider' };

export const BLOCK_TYPES = ['heading', 'text', 'button', 'image', 'divider'] as const;

export type Vars = Record<string, string | number | null | undefined>;

/** Replace {{name}} with its value (unknown names become empty). */
export function fillVars(s: string, vars: Vars): string {
  return s.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k: string) => {
    const v = vars[k];
    return v === null || v === undefined ? '' : String(v);
  });
}

/** Every {{variable}} a set of blocks (and subject) uses. */
export function blockVariables(blocks: Block[], subject = ''): string[] {
  const found = new Set<string>();
  const scan = (s?: string) => { for (const m of (s ?? '').matchAll(/\{\{\s*(\w+)\s*\}\}/g)) found.add(m[1]); };
  scan(subject);
  for (const b of blocks) {
    if (b.type === 'heading' || b.type === 'text') scan(b.text);
    if (b.type === 'button') { scan(b.label); scan(b.url); }
    if (b.type === 'image') { scan(b.src); scan(b.alt); scan(b.href); }
  }
  return [...found];
}

const SAFE_URL = /^(https?:\/\/|mailto:)/i;

/** Inline **bold** and [text](url). Everything else stays plain text. */
function inline(text: string): Array<string | React.ReactElement> {
  const out: Array<string | React.ReactElement> = [];
  const re = /\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let key = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1]) out.push(<strong key={key++}>{m[1]}</strong>);
    else if (SAFE_URL.test(m[3])) out.push(<A key={key++} href={m[3]}>{m[2]}</A>);
    else out.push(m[2]);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  // single newlines become line breaks
  return out.flatMap((n, i): Array<string | React.ReactElement> => typeof n === 'string'
    ? n.split('\n').flatMap((part, j) => (j ? [<br key={`b${i}-${j}`} />, part] : [part]))
    : [n]);
}

export function Blocks({ blocks, vars }: { blocks: Block[]; vars: Vars }) {
  return (
    <>
      {blocks.map((b, i) => {
        switch (b.type) {
          case 'heading': {
            const t = fillVars(b.text, vars);
            return b.level === 2 ? <H2 key={i}>{t}</H2> : <H1 key={i}>{t}</H1>;
          }
          case 'text':
            return fillVars(b.text, vars).split(/\n\s*\n/).filter((p) => p.trim()).map((p, j) => <P key={`${i}-${j}`}>{inline(p.trim())}</P>);
          case 'button': {
            const url = fillVars(b.url, vars);
            return SAFE_URL.test(url) ? <Button key={i} href={url}>{fillVars(b.label, vars)}</Button> : null;
          }
          case 'image': {
            const src = fillVars(b.src, vars);
            const href = b.href ? fillVars(b.href, vars) : undefined;
            return /^https:\/\//i.test(src) ? <Image key={i} src={src} alt={fillVars(b.alt, vars)} href={href && SAFE_URL.test(href) ? href : undefined} /> : null;
          }
          case 'divider':
            return <Divider key={i} />;
          default:
            return null;
        }
      })}
    </>
  );
}

/** Validate untrusted block JSON from the admin API. Returns an error or null. */
export function validateBlocks(input: unknown): string | null {
  if (!Array.isArray(input)) return 'Blocks must be a list.';
  if (input.length === 0) return 'Add at least one block.';
  if (input.length > 60) return 'Too many blocks (60 max).';
  for (const [i, b] of input.entries()) {
    const n = i + 1;
    if (!b || typeof b !== 'object') return `Block ${n} is not valid.`;
    const t = (b as any).type;
    if (!BLOCK_TYPES.includes(t)) return `Block ${n} has an unknown type.`;
    const str = (k: string, max = 5000) => typeof (b as any)[k] === 'string' && (b as any)[k].trim() && (b as any)[k].length <= max;
    if ((t === 'heading' || t === 'text') && !str('text')) return `Block ${n} needs text.`;
    if (t === 'button' && (!str('label', 80) || !str('url', 2000))) return `Block ${n} needs a label and a link.`;
    if (t === 'button' && !SAFE_URL.test((b as any).url) && !/^\{\{\w+\}\}/.test((b as any).url)) return `Block ${n}: links must start with https:// (or be a {{variable}}).`;
    if (t === 'image' && (!str('src', 2000) || !str('alt', 200))) return `Block ${n} needs an image link and a description.`;
    if (t === 'image' && !/^https:\/\//i.test((b as any).src) && !/^\{\{\w+\}\}/.test((b as any).src)) return `Block ${n}: images must use an https:// link.`;
  }
  return null;
}
