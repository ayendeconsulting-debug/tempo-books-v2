/**
 * Shape of req.user after JwtStrategy.validate() runs.
 *
 * Clerk JWT claims used:
 *   sub            → userId        (Clerk user ID, e.g. "user_xxx")
 *   org_id         → businessId    (Clerk org ID, maps 1:1 to businesses table)
 *   org_role       → role          (admin = owner/accountant, member = viewer)
 *   platform_role  → platformRole  (set via Clerk publicMetadata — 'admin' for platform admins)
 */
export interface ClerkUser {
  userId:        string;
  /**
   * Business UUID for the active Clerk org. Phase 40.7: empty string for a
   * platform admin calling an admin console endpoint with no org selected.
   */
  businessId:    string;
  role:          string | null;
  platform_role: string | null;
  /**
   * Clerk "fva" claim: minutes since the first and second factor were last
   * verified. Second value -1 means no second factor was used this session.
   */
  fva?:          [number, number] | null;
}

/**
 * Extend Express Request to include typed req.user
 */
declare global {
  namespace Express {
    interface User extends ClerkUser {}
  }
}
