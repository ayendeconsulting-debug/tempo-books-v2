import * as React from 'react';
import {
  Body, Button as REButton, Container, Head, Hr, Html, Img, Link, Preview, Section,
} from '@react-email/components';
import { color, fontStack, radius, toneColors, type Tone } from './tokens';

/* ──────────────────────────────────────────────────────────────────────────
   Phase 40.9 — the one Tempo Books email layout. Every email (account
   notices, invoices, partner mail, marketing) renders inside <Layout>.
   ────────────────────────────────────────────────────────────────────────── */

export type EmailCategory = 'transactional' | 'marketing' | 'internal';

export interface Brand {
  /** Public web app URL, e.g. https://gettempo.ca (no trailing slash). */
  appUrl: string;
  /** Where /email/tempo-mark.png is served. Defaults to appUrl. */
  assetUrl?: string;
  productName: string;
  companyName: string;
  address: string;
  supportEmail: string;
}

export const DEFAULT_BRAND: Brand = {
  appUrl: 'https://gettempo.ca',
  productName: 'Tempo Books',
  companyName: 'Ayende CX Inc.',
  address: '209 Queen Street West, Toronto, ON, Canada',
  supportEmail: 'hello@gettempo.ca',
};

export interface LayoutContext {
  brand: Brand;
  category: EmailCategory;
  /** CASL: required for marketing. One-click unsubscribe link. */
  unsubscribeUrl?: string;
  /** Optional preferences page (defaults to the unsubscribe link). */
  preferencesUrl?: string;
  /** Why this person is getting the email, e.g. "you asked about Tempo Books". */
  reason?: string;
  /** Invoices to a customer's client are sent on behalf of that business. */
  onBehalfOf?: string;
}

const darkCss = `
:root { color-scheme: light dark; supported-color-schemes: light dark; }
@media (prefers-color-scheme: dark) {
  .tb-page { background-color: ${color.darkPage} !important; }
  .tb-card { background-color: ${color.darkCard} !important; border-color: ${color.darkLine} !important; }
  .tb-ink { color: ${color.darkInk} !important; }
  .tb-text { color: ${color.darkText} !important; }
  .tb-muted { color: ${color.darkMuted} !important; }
  .tb-line { border-color: ${color.darkLine} !important; }
  .tb-link { color: ${color.darkAccent} !important; }
  .tb-panel { background-color: ${color.darkPage} !important; }
}
@media only screen and (max-width: 600px) {
  .tb-pad { padding-left: 20px !important; padding-right: 20px !important; }
  .tb-btn { display: block !important; text-align: center !important; }
}
`;

export function Layout({ ctx, preview, children }: { ctx: LayoutContext; preview?: string; children: React.ReactNode }) {
  const { brand } = ctx;
  const asset = (brand.assetUrl ?? brand.appUrl).replace(/\/$/, '');
  return (
    <Html lang="en" dir="ltr">
      <Head>
        <meta name="color-scheme" content="light dark" />
        <meta name="supported-color-schemes" content="light dark" />
        <meta name="x-apple-disable-message-reformatting" />
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap" rel="stylesheet" />
        <style>{darkCss}</style>
      </Head>
      {preview ? <Preview>{preview}</Preview> : null}
      <Body className="tb-page" style={{ margin: 0, padding: 0, backgroundColor: color.page, fontFamily: fontStack, WebkitFontSmoothing: 'antialiased' }}>
        <Container style={{ maxWidth: '600px', width: '100%', margin: '0 auto', padding: '32px 12px' }}>
          {/* Header: app logo */}
          <Section style={{ padding: '0 8px 20px' }}>
            <table role="presentation" cellPadding={0} cellSpacing={0} style={{ borderCollapse: 'collapse' }}>
              <tbody>
                <tr>
                  <td style={{ verticalAlign: 'middle', paddingRight: '10px' }}>
                    <Img src={`${asset}/email/tempo-mark.png`} width="32" height="32" alt="" style={{ display: 'block', borderRadius: '8px' }} />
                  </td>
                  <td style={{ verticalAlign: 'middle' }}>
                    <span className="tb-ink" style={{ fontSize: '18px', fontWeight: 700, color: color.ink, letterSpacing: '-0.3px', fontFamily: fontStack }}>Tempo</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </Section>

          {/* Card */}
          <Section className="tb-card tb-pad" style={{ backgroundColor: color.card, border: `1px solid ${color.line}`, borderTop: `3px solid ${color.accent}`, borderRadius: radius.card, padding: '32px 36px' }}>
            {children}
          </Section>

          <Footer ctx={ctx} />
        </Container>
      </Body>
    </Html>
  );
}

function Footer({ ctx }: { ctx: LayoutContext }) {
  const { brand } = ctx;
  const small: React.CSSProperties = { margin: '0 0 6px', fontSize: '12px', lineHeight: '18px', color: color.faint, fontFamily: fontStack };
  const link: React.CSSProperties = { color: color.muted, textDecoration: 'underline' };
  return (
    <Section style={{ padding: '20px 16px 0', textAlign: 'center' }}>
      {ctx.onBehalfOf ? (
        <p className="tb-muted" style={small}>Sent by {brand.productName} on behalf of {ctx.onBehalfOf}. Reply to this email to reach them.</p>
      ) : null}
      {ctx.category === 'marketing' ? (
        <p className="tb-muted" style={small}>
          {ctx.reason ? `You're getting this because ${ctx.reason}. ` : ''}
          {ctx.unsubscribeUrl ? (
            <>
              <Link className="tb-link" href={ctx.unsubscribeUrl} style={link}>Unsubscribe</Link>
              {' · '}
              <Link className="tb-link" href={ctx.preferencesUrl ?? ctx.unsubscribeUrl} style={link}>Email preferences</Link>
            </>
          ) : null}
        </p>
      ) : ctx.category === 'transactional' && !ctx.onBehalfOf ? (
        <p className="tb-muted" style={small}>This is a notice about your {brand.productName} account, so it is sent even if you have unsubscribed from marketing email.</p>
      ) : null}
      <p className="tb-muted" style={small}>
        {brand.productName} · {brand.companyName} · {brand.address}
      </p>
      <p className="tb-muted" style={{ ...small, margin: 0 }}>
        <Link className="tb-link" href={`mailto:${brand.supportEmail}`} style={link}>{brand.supportEmail}</Link>
      </p>
    </Section>
  );
}

/* ── Building blocks (the only ones emails may use) ─────────────────────── */

export function H1({ children }: { children: React.ReactNode }) {
  return <h1 className="tb-ink" style={{ margin: '0 0 16px', fontSize: '22px', lineHeight: '30px', fontWeight: 700, letterSpacing: '-0.3px', color: color.ink, fontFamily: fontStack }}>{children}</h1>;
}

export function H2({ children }: { children: React.ReactNode }) {
  return <h2 className="tb-ink" style={{ margin: '24px 0 10px', fontSize: '16px', lineHeight: '24px', fontWeight: 600, color: color.ink, fontFamily: fontStack }}>{children}</h2>;
}

export function P({ children, muted, small, style }: { children: React.ReactNode; muted?: boolean; small?: boolean; style?: React.CSSProperties }) {
  return (
    <p className={muted ? 'tb-muted' : 'tb-text'} style={{ margin: '0 0 16px', fontSize: small ? '13px' : '15px', lineHeight: small ? '20px' : '24px', color: muted ? color.muted : color.text, fontFamily: fontStack, ...style }}>
      {children}
    </p>
  );
}

export function A({ href, children }: { href: string; children: React.ReactNode }) {
  return <Link className="tb-link" href={href} style={{ color: color.accent, textDecoration: 'underline' }}>{children}</Link>;
}

/** The one button style. */
export function Button({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Section style={{ margin: '8px 0 24px' }}>
      <REButton className="tb-btn" href={href} style={{
        backgroundColor: color.accent, color: color.onAccent, borderRadius: radius.button, padding: '12px 22px',
        fontSize: '15px', fontWeight: 600, lineHeight: '20px', textDecoration: 'none', fontFamily: fontStack, display: 'inline-block',
      }}>
        {children}
      </REButton>
    </Section>
  );
}

export function Callout({ tone = 'info', children }: { tone?: Tone; children: React.ReactNode }) {
  const t = toneColors[tone];
  return (
    <Section style={{ backgroundColor: t.bg, borderRadius: radius.callout, padding: '12px 16px', margin: '0 0 20px' }}>
      <p style={{ margin: 0, fontSize: '14px', lineHeight: '21px', color: t.fg, fontFamily: fontStack }}>{children}</p>
    </Section>
  );
}

/** Label / value rows, e.g. amount, plan, date. */
export function Details({ rows }: { rows: Array<[string, React.ReactNode]> }) {
  return (
    <Section className="tb-panel" style={{ backgroundColor: color.page, borderRadius: radius.callout, padding: '6px 16px', margin: '0 0 24px' }}>
      <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ borderCollapse: 'collapse' }}>
        <tbody>
          {rows.map(([k, v], i) => (
            <tr key={k}>
              <td className="tb-muted tb-line" style={{ padding: '10px 0', fontSize: '13px', color: color.muted, fontFamily: fontStack, borderTop: i ? `1px solid ${color.line}` : 'none' }}>{k}</td>
              <td className="tb-ink tb-line" style={{ padding: '10px 0', fontSize: '14px', fontWeight: 600, color: color.ink, textAlign: 'right', fontFamily: fontStack, borderTop: i ? `1px solid ${color.line}` : 'none' }}>{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}

/** A simple data table (invoice lines, statement rows). */
export function DataTable({ head, rows, alignRight = [] }: { head: string[]; rows: React.ReactNode[][]; alignRight?: number[] }) {
  const cell = (i: number): React.CSSProperties => ({ padding: '9px 8px', fontSize: '13px', fontFamily: fontStack, textAlign: alignRight.includes(i) ? 'right' : 'left' });
  return (
    <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ borderCollapse: 'collapse', margin: '0 0 20px' }}>
      <thead>
        <tr>{head.map((h, i) => <th key={h} className="tb-muted tb-line" style={{ ...cell(i), fontWeight: 600, color: color.muted, borderBottom: `1px solid ${color.line}` }}>{h}</th>)}</tr>
      </thead>
      <tbody>
        {rows.map((r, ri) => (
          <tr key={ri}>{r.map((c, i) => <td key={i} className="tb-text tb-line" style={{ ...cell(i), color: color.text, borderBottom: `1px solid ${color.line}` }}>{c}</td>)}</tr>
        ))}
      </tbody>
    </table>
  );
}

export function Divider() {
  return <Hr className="tb-line" style={{ borderColor: color.line, borderTopWidth: '1px', margin: '24px 0' }} />;
}

export function Image({ src, alt, href, width = 528 }: { src: string; alt: string; href?: string; width?: number }) {
  const img = <Img src={src} alt={alt} width={String(width)} style={{ display: 'block', maxWidth: '100%', height: 'auto', borderRadius: radius.callout, margin: '0 0 20px' }} />;
  return href ? <Link href={href}>{img}</Link> : img;
}

/** One-time code, large and easy to copy. */
export function Code({ children }: { children: React.ReactNode }) {
  return (
    <Section className="tb-panel" style={{ backgroundColor: color.page, borderRadius: radius.callout, padding: '16px', margin: '0 0 20px', textAlign: 'center' }}>
      <p className="tb-ink" style={{ margin: 0, fontSize: '28px', lineHeight: '34px', fontWeight: 700, letterSpacing: '6px', color: color.ink, fontFamily: fontStack }}>{children}</p>
    </Section>
  );
}

export function Signoff({ name = 'The Tempo Books team', title }: { name?: string; title?: string }) {
  return (
    <P style={{ margin: '8px 0 0' }}>
      {name}
      {title ? <><br /><span className="tb-muted" style={{ color: color.muted, fontSize: '13px' }}>{title}</span></> : null}
    </P>
  );
}
