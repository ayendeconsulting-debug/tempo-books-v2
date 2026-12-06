import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';

/**
 * AdminGuard – restricts endpoints to users with platform_role: 'admin'
 * set in their Clerk publicMetadata.
 *
 * The platform_role claim is injected into the JWT via the Clerk session
 * token template: { "platform_role": "{{user.public_metadata.platform_role}}" }
 *
 * To grant admin access: Clerk Dashboard → Users → Public Metadata →
 * { "platform_role": "admin" }
 *
 * Phase 40.7: admins must have signed in with a second factor. Clerk puts
 * the factor verification age in the session token ("fva"); a second value
 * of -1 means this session never passed two-step verification. Set
 * ADMIN_REQUIRE_2FA=strict to also refuse tokens without "fva", or false
 * only for local development.
 *
 * Must run after JwtAuthGuard so that req.user is populated.
 * Usage: @UseGuards(AuthGuard('jwt'), AdminGuard)
 */
@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const platformRole: string | undefined = request.user?.platform_role;

    if (platformRole !== 'admin') {
      throw new ForbiddenException('Admin access required');
    }

    if (requireTwoFactor() && !passedTwoFactor(request.user?.fva)) {
      throw new ForbiddenException({
        statusCode: 403,
        error: 'TwoFactorRequired',
        message: 'Sign in with two-step verification to use the admin console.',
      });
    }

    return true;
  }
}

export function requireTwoFactor(): boolean {
  return (process.env.ADMIN_REQUIRE_2FA ?? 'true').toLowerCase() !== 'false';
}

/**
 * True when the session passed a second factor. Older Clerk session tokens
 * may not carry "fva"; the admin console then checks the account's
 * two-step setting itself before it ever calls the API.
 */
export function passedTwoFactor(fva: [number, number] | null | undefined): boolean {
  if (!fva) return (process.env.ADMIN_REQUIRE_2FA ?? '').toLowerCase() !== 'strict';
  return typeof fva[1] === 'number' && fva[1] >= 0;
}
