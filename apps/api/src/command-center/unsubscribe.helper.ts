import * as crypto from 'crypto';

/** CASL unsubscribe buckets for marketing email (transactional has none). */
export type UnsubscribeCategory = 'tips' | 'broadcasts' | 'partnership' | 'cold';

export const UNSUBSCRIBE_CATEGORIES: UnsubscribeCategory[] = ['tips', 'broadcasts', 'partnership', 'cold'];

/** Signed, non-expiring token that identifies an email address. */
export function generateToken(email: string, secret: string): string {
  const emailB64 = Buffer.from(email.toLowerCase().trim()).toString('base64url');
  const hmac = crypto.createHmac('sha256', secret).update(emailB64).digest('base64url');
  return `${emailB64}.${hmac}`;
}

export function verifyToken(token: string, secret: string): string | null {
  try {
    const dotIndex = token.lastIndexOf('.');
    if (dotIndex === -1) return null;
    const emailB64 = token.slice(0, dotIndex);
    const providedHmac = token.slice(dotIndex + 1);
    const expectedHmac = crypto.createHmac('sha256', secret).update(emailB64).digest('base64url');
    const a = Buffer.from(providedHmac);
    const b = Buffer.from(expectedHmac);
    if (a.length !== b.length) return null;
    if (!crypto.timingSafeEqual(a, b)) return null;
    return Buffer.from(emailB64, 'base64url').toString('utf-8');
  } catch {
    return null;
  }
}
