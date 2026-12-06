/** API shapes used by the admin console (Phase 40.7). */

export interface Insights {
  users: {
    total: number; active: number; incomplete: number; read_only: number; past_due: number; cancelled: number;
    trialToPaidRate: number; churnRate: number; signupsOverTime: { date: string; count: number }[];
  };
  revenue: { mrrCents: number; arrCents: number; arpu: number; paymentFailureRate: number; planBreakdown: { plan: string; mrr: number; count: number }[] };
  engagement: { activeBizCount: number; classifiedThisMonth: number; plaidConnections: number; aiCallsThisMonth: number; aiGlobalCap: number };
  funnel: {
    totalLeads: number; leadsByStatus: { status: string; count: number }[]; leadsByType: { type: string; count: number }[];
    campaignsSent: number; emailsSent: number; emailsSkipped: number; leadToSignupRate: number;
    referralSummary: { totalPartners: number; totalSignups: number; totalConversions: number; totalCommissionAccrued: number };
  };
}

export interface Paged<T> { rows: T[]; total: number; page: number; pageSize: number }

export interface BusinessRow {
  id: string; name: string; mode: string; clerk_org_id: string | null; created_at: string;
  plan: string | null; status: string | null; is_comp: boolean | null; comp_note: string | null;
  billing_cycle: string | null; monthly_amount_cents: number | null; customer_email: string | null;
  current_period_end: string | null; cancel_at_period_end: boolean | null; last_active_at: string | null; team_count: number;
}

export interface SubscriptionRow {
  business_id: string; name: string; plan: string; status: string; billing_cycle: string; is_comp: boolean; comp_note: string | null;
  monthly_amount_cents: number | null; customer_email: string | null; current_period_end: string | null; cancel_at_period_end: boolean;
  scheduled_plan: string | null; scheduled_change_at: string | null; past_due_since: string | null; read_only_since: string | null;
  stripe_customer_id: string | null; stripe_subscription_id: string | null; created_at: string; updated_at: string;
}

export interface AdminUser {
  id: string; name: string; email: string | null; image_url: string | null; created_at: string | null;
  last_active_at: string | null; last_sign_in_at: string | null; two_factor_enabled: boolean; platform_role: string | null; banned: boolean;
}

export function stripeUrl(mode: 'test' | 'live', kind: 'customers' | 'subscriptions', id: string): string {
  return `https://dashboard.stripe.com/${mode === 'test' ? 'test/' : ''}${kind}/${id}`;
}
