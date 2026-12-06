import {
  Activity, BadgeDollarSign, Bot, Building2, FileClock, FlaskConical, LayoutDashboard,
  Link2, Mail, MailCheck, Megaphone, Plug, Server, Users, Workflow, type LucideIcon,
} from 'lucide-react';

export interface NavItem { href: string; label: string; icon: LucideIcon }
export interface NavGroup { id: string; label: string; items: NavItem[] }

/** Phase 40.7 — admin console sections. */
export const NAV: NavGroup[] = [
  { id: 'main', label: '', items: [{ href: '/', label: 'Overview', icon: LayoutDashboard }] },
  {
    id: 'customers', label: 'Customers', items: [
      { href: '/customers', label: 'Businesses', icon: Building2 },
      { href: '/customers/users', label: 'Users', icon: Users },
      { href: '/billing', label: 'Billing', icon: BadgeDollarSign },
    ],
  },
  { id: 'product', label: 'Product', items: [{ href: '/autopilot', label: 'Autopilot', icon: Bot }] },
  {
    id: 'growth', label: 'Growth', items: [
      { href: '/growth/leads', label: 'Leads', icon: Activity },
      { href: '/growth/campaigns', label: 'Campaigns', icon: Megaphone },
      { href: '/growth/templates', label: 'Email templates', icon: Mail },
      { href: '/growth/emails', label: 'Email previews', icon: MailCheck },
      { href: '/growth/journeys', label: 'Journeys', icon: Workflow },
      { href: '/growth/referrals', label: 'Referrals', icon: Link2 },
      { href: '/growth/integrations', label: 'Integrations', icon: Plug },
    ],
  },
  {
    id: 'platform', label: 'Platform', items: [
      { href: '/demos', label: 'Demos', icon: FlaskConical },
      { href: '/system', label: 'System health', icon: Server },
      { href: '/system/audit-log', label: 'Audit log', icon: FileClock },
    ],
  },
];

/** The nav item for a path (longest match wins). */
export function activeHref(pathname: string): string | null {
  let best: string | null = null;
  for (const g of NAV) for (const i of g.items) {
    const hit = i.href === '/' ? pathname === '/' : pathname === i.href || pathname.startsWith(i.href + '/');
    if (hit && (!best || i.href.length > best.length)) best = i.href;
  }
  return best;
}
