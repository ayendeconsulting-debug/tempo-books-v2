import { FIRST_REVIEW_TARGET, setupStepsFor, type Plan, type SetupStepId } from '@tempo/core';

/** Facts read from a business's real data (one query, see OnboardingService.signals). */
export interface SetupSignals {
  has_bank: boolean;
  has_import: boolean;
  has_txns: boolean;
  txn_count: number;
  reviewed: number;
  budget: boolean;
  goal: boolean;
  reminders: boolean;
  autopilot_chosen: boolean;
  invoice_sent: boolean;
  invoice_any: boolean;
  bill_any: boolean;
  trip_or_receipt: boolean;
  accountant: boolean;
  opening: boolean;
  hst: boolean;
}

export const EMPTY_SIGNALS: SetupSignals = {
  has_bank: false, has_import: false, has_txns: false, txn_count: 0, reviewed: 0, budget: false, goal: false,
  reminders: false, autopilot_chosen: false, invoice_sent: false, invoice_any: false, bill_any: false,
  trip_or_receipt: false, accountant: false, opening: false, hst: false,
};

/** The first N reviewed, or every transaction there is when there are fewer than N. */
export function reviewedEnough(reviewed: number, txnCount: number): boolean {
  if (reviewed <= 0) return false;
  return reviewed >= Math.min(FIRST_REVIEW_TARGET, Math.max(1, txnCount));
}

/**
 * Which data-driven steps are done right now. Visit steps (check chart,
 * tax estimate) are recorded when the screen is opened, not here.
 */
export function detectDone(plan: Plan, s: SetupSignals): Set<SetupStepId> {
  const done = new Set<SetupStepId>();
  const connected = s.has_bank || s.has_import;
  const rules: Partial<Record<SetupStepId, boolean>> = {
    connect_bank: connected,
    connect_business_accounts: connected,
    confirm_first_sorted: reviewedEnough(s.reviewed, s.txn_count),
    mark_business_personal: reviewedEnough(s.reviewed, s.txn_count),
    set_budget: s.budget,
    create_goal: s.goal,
    payment_reminders: s.reminders,
    autopilot_mode: s.autopilot_chosen,
    first_invoice: s.invoice_sent,
    invoice_or_bill: s.invoice_any || s.bill_any,
    trip_or_receipt: s.trip_or_receipt,
    invite_accountant: s.accountant,
    opening_balances: s.opening,
    hst_setup: s.hst,
  };
  for (const step of setupStepsFor(plan)) {
    if (step.completion === 'data' && rules[step.id]) done.add(step.id);
  }
  return done;
}

/** Real bank or transactions exist: sample data must go. */
export function hasRealData(s: SetupSignals): boolean {
  return s.has_bank || s.has_txns || s.has_import;
}

/**
 * Merge newly detected steps into the stored map (steps stay ticked once
 * done). Returns the new map and whether anything changed.
 */
export function mergeDone(
  stored: Record<string, string>, detected: Iterable<SetupStepId>, now: Date,
): { steps: Record<string, string>; changed: boolean } {
  const steps = { ...stored };
  let changed = false;
  for (const id of detected) {
    if (!steps[id]) { steps[id] = now.toISOString(); changed = true; }
  }
  return { steps, changed };
}
