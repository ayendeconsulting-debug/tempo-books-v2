import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { passportJwtSecret } from 'jwks-rsa';
import { Request } from 'express';
import { ClerkUser } from './clerk-user.interface';
import { BusinessesService } from '../businesses/businesses.service';

/**
 * JwtStrategy
 *
 * Validates Clerk-issued JWTs using Clerk's public JWKS endpoint.
 * Resolves the Clerk org_id to a real business UUID from the DB.
 * Attaches ClerkUser (with real businessId UUID) to req.user.
 *
 * Required env var:
 *   CLERK_JWKS_URL – Clerk Dashboard → API Keys → Advanced → JWKS URL
 *
 * JWT template (Clerk Dashboard → Sessions → Customize session token):
 *   {
 *     "org_id":        "{{org.id}}",
 *     "org_role":      "{{org.role}}",
 *     "org_slug":      "{{org.slug}}",
 *     "platform_role": "{{user.public_metadata.platform_role}}"
 *   }
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly businessesService: BusinessesService) {
    super({
      secretOrKeyProvider: passportJwtSecret({
        cache: true,
        rateLimit: true,
        jwksRequestsPerMinute: 10,
        jwksUri: process.env.CLERK_JWKS_URL!,
      }),
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      algorithms: ['RS256'],
      ignoreExpiration: false,
      passReqToCallback: true,
    });
  }

  async validate(req: Request, payload: Record<string, any>): Promise<ClerkUser> {
    const clerkOrgId = payload.org_id as string | undefined;
    const fva = Array.isArray(payload.fva) && payload.fva.length === 2 ? (payload.fva as [number, number]) : null;

    // Phase 40.7: the admin console works across all businesses, so a
    // platform admin may call admin endpoints without an org selected. No
    // business is attached, and only admin paths accept this.
    if (!clerkOrgId && payload.platform_role === 'admin' && isAdminConsolePath(req)) {
      return { userId: payload.sub as string, businessId: '', role: null, platform_role: 'admin', fva };
    }

    if (!clerkOrgId) {
      throw new UnauthorizedException(
        'No organization context in token. Please select an organization in Tempo.',
      );
    }

    const business = await this.businessesService.findByClerkOrgId(clerkOrgId);
    if (!business) {
      throw new UnauthorizedException(
        'Business not provisioned. Please complete the sign-up flow.',
      );
    }

    return {
      userId:        payload.sub          as string,
      businessId:    business.id,
      role:          (payload.org_role    as string) ?? null,
      platform_role: (payload.platform_role as string) ?? null,
      fva,
    };
  }
}

/** Admin endpoints (all behind AdminGuard) that may run with no business. */
export function isAdminConsolePath(req: Request): boolean {
  const path = req.path ?? req.url ?? '';
  return path.startsWith('/admin/') || /^\/referrals\/(partners|events|commissions)(\/|$)/.test(path);
}
