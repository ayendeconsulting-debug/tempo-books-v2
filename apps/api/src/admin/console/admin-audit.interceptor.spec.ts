import { describeAdminAction } from './admin-audit.interceptor';

describe('describeAdminAction (Phase 40.7 audit labels)', () => {
  const id = '3f1c2b9a-1d2e-4f5a-9b8c-7d6e5f4a3b2c';

  it.each([
    ['POST', `/admin/campaigns/${id}/send`, 'campaigns.send', id],
    ['POST', '/admin/campaigns', 'campaigns.create', null],
    ['PATCH', `/admin/leads/${id}`, 'leads.update', id],
    ['DELETE', `/admin/leads/${id}`, 'leads.delete', id],
    ['POST', '/admin/leads/import', 'leads.import', null],
    ['POST', `/admin/businesses/${id}/comp`, 'businesses.comp', id],
    ['POST', '/admin/seed-all', 'seed-all', null],
    ['DELETE', '/admin/clear-transactions', 'clear-transactions.delete', null],
    ['POST', '/referrals/partners', 'referrals.partners.create', null],
    ['POST', '/referrals/commissions/bulk-update', 'referrals.commissions.bulk-update', null],
    ['POST', `/admin/console/businesses/${id}/team/${id}/resend`, 'console.businesses.team.resend', id],
  ])('%s %s → %s', (method, path, action, target) => {
    expect(describeAdminAction(method, path)).toEqual({ action, targetId: target });
  });
});
