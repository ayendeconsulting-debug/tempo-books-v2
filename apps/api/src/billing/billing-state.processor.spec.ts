import { BillingStateProcessor } from './billing-state.processor';
import { FakeRepo } from '../test-utils/fake-repo';
import { Subscription } from '../entities/subscription.entity';

describe('BillingStateProcessor', () => {
  const now = new Date('2026-12-10T09:00:00Z');
  const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000);

  it('moves businesses past due for more than 7 days to read_only, never comp', async () => {
    const repo = new FakeRepo<Subscription>([
      { business_id: 'late', status: 'past_due', is_comp: false, past_due_since: daysAgo(8) },
      { business_id: 'grace', status: 'past_due', is_comp: false, past_due_since: daysAgo(3) },
      { business_id: 'comp', status: 'past_due', is_comp: true, past_due_since: daysAgo(30) },
      { business_id: 'ok', status: 'active', is_comp: false, past_due_since: null },
    ] as any);
    const moved = await new BillingStateProcessor(repo as any, { appUrl: 'https://x', sendReadOnly: jest.fn() } as any).moveOverduePastDueToReadOnly(now);
    expect(moved).toBe(1);
    const by = (id: string) => repo.rows.find((r) => r.business_id === id)!;
    expect(by('late')).toMatchObject({ status: 'read_only', read_only_since: now });
    expect(by('grace').status).toBe('past_due');
    expect(by('comp').status).toBe('past_due');
    expect(by('ok').status).toBe('active');
  });
});
