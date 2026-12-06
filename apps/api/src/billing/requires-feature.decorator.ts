import { SetMetadata } from '@nestjs/common';
import type { Feature } from '@tempo/core';

export const REQUIRED_FEATURE_KEY = 'tempo:requiredFeature';

/**
 * Mark a controller or route as part of a plan feature. PlanGuard returns
 * 403 with a plain-English message when the business plan lacks it.
 * The feature list lives in @tempo/core (PLAN_FEATURES).
 */
export const RequiresFeature = (feature: Feature) => SetMetadata(REQUIRED_FEATURE_KEY, feature);
