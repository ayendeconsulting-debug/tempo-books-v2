/**
 * Phase 40.9 — email design tokens. These mirror the Calm ledger theme in
 * packages/ui/src/theme.css (light mode). Every colour an email uses comes
 * from here; the CI style check (scripts/check-style.mjs) rejects hex
 * colours anywhere else in email code.
 */
export const color = {
  accent: '#0E5E6F',
  accentHover: '#0A4654',
  accentTint: '#E7F0F3',
  ink: '#0F1B2D',
  text: '#33404F',
  muted: '#5B6B7B',
  faint: '#8593A3',
  line: '#E3E8EE',
  page: '#F4F6F8',
  card: '#FFFFFF',
  onAccent: '#FFFFFF',
  success: '#1B6B47',
  successTint: '#E6F2EC',
  warning: '#9A5B13',
  warningTint: '#FBF1E4',
  danger: '#B42318',
  dangerTint: '#FDECEA',
  info: '#1D4F91',
  infoTint: '#E8EFF8',
  // Dark-mode overrides (Apple Mail, iOS Mail, Outlook for Mac honour these)
  darkPage: '#0B1220',
  darkCard: '#111A2B',
  darkInk: '#E8ECF1',
  darkText: '#C9D3DC',
  darkMuted: '#94A3B4',
  darkLine: '#24324A',
  darkAccent: '#7CC8D6',
} as const;

/** Inter first, then the safest system fallbacks for each mail client. */
export const fontStack =
  "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";

export const radius = { card: '12px', button: '8px', callout: '8px' } as const;

export type Tone = 'info' | 'success' | 'warning' | 'danger' | 'neutral';

export const toneColors: Record<Tone, { fg: string; bg: string }> = {
  info: { fg: color.info, bg: color.infoTint },
  success: { fg: color.success, bg: color.successTint },
  warning: { fg: color.warning, bg: color.warningTint },
  danger: { fg: color.danger, bg: color.dangerTint },
  neutral: { fg: color.text, bg: color.page },
};
