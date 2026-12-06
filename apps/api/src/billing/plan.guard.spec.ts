import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PlanGuard } from './plan.guard';
import { FakeRepo } from '../test-utils/fake-repo';
import { Subscription } from '../entities/subscription.entity';
import { REQUIRED_FEATURE_KEY } from './requires-feature.decorator';

function ctx(user: any, feature?: string): any {
  const handler = () => undefined;
  if (feature) Reflect.defineMetadata(REQUIRED_FEATURE_KEY, feature, handler);
  return {
    getHandler: () => handler,
    getClass: () => class {},
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  };
}

describe('PlanGuard', () => {
  let repo: FakeRepo<Subscription>;
  let guard: PlanGuard;

  beforeEach(() => {
    repo = new FakeRepo<Subscription>([
      { business_id: 'basic', plan: 'basic', status: 'active' },
      { business_id: 'pro', plan: 'pro', status: 'active' },
      { business_id: 'biz', plan: 'business', status: 'past_due' },
      { business_id: 'unpaid', plan: 'business', status: 'incomplete' },
    ] as any);
    guard = new PlanGuard(new Reflector(), repo as any, { planLimit: jest.fn(), aiUsage: jest.fn() } as any);
  });

  it('lets untagged routes through', async () => {
    await expect(guard.canActivate(ctx({ businessId: 'basic' }))).resolves.toBe(true);
  });

  it('blocks Basic from the ledger with a clear message', async () => {
    try {
      await guard.canActivate(ctx({ businessId: 'basic' }, 'reports'));
      fail('expected 403');
    } catch (err) {
      expect(err).toBeInstanceOf(ForbiddenException);
      const body = (err as ForbiddenException).getResponse() as any;
      expect(body.error).toBe('PlanFeatureRequired');
      expect(body.upgrade_to).toBe('pro');
      expect(body.message).toContain("Basic plan doesn't include Financial reports");
    }
  });

  it('allows Pro reports and Business payroll (also while past due)', async () => {
    await expect(guard.canActivate(ctx({ businessId: 'pro' }, 'reports'))).resolves.toBe(true);
    await expect(guard.canActivate(ctx({ businessId: 'biz' }, 'payroll'))).resolves.toBe(true);
  });

  it('keeps personal budgeting off the Business plan', async () => {
    await expect(guard.canActivate(ctx({ businessId: 'biz' }, 'budgets'))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('needs a paid plan for any tagged route', async () => {
    await expect(guard.canActivate(ctx({ businessId: 'unpaid' }, 'bank_sync'))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('gives platform admins only what the plan allows (Phase 40.7)', async () => {
    await expect(guard.canActivate(ctx({ businessId: 'basic', platform_role: 'admin' }, 'payroll'))).rejects.toThrow();
  });
});
