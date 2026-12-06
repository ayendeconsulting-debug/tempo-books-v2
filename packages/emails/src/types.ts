import type * as React from 'react';
import type { EmailCategory } from './layout';

/** One email Tempo sends. Props are plain data so the API and the admin gallery can share them. */
export interface EmailDef<P = any> {
  id: string;
  name: string;
  description: string;
  category: EmailCategory;
  /** Who gets it, in plain words, for the admin gallery. */
  audience: string;
  /** What sends it, in plain words. */
  trigger: string;
  subject: (p: P) => string;
  preview: (p: P) => string;
  body: (p: P) => React.ReactElement;
  /** Realistic sample data for previews and test sends. */
  sample: P;
  /** CASL reason line for marketing emails. */
  reason?: string;
}

export function defineEmail<P>(def: EmailDef<P>): EmailDef<P> {
  return def;
}
