import { IsBoolean, IsEmail, IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { PLANS, type BillingCycle, type Plan } from '@tempo/core';

const CYCLES: BillingCycle[] = ['monthly', 'annual'];

export class CreateCheckoutSessionDto {
  @IsIn(PLANS as unknown as string[])
  plan: Plan;

  @IsIn(CYCLES)
  billing_cycle: BillingCycle;

  /** Pre-fills Stripe Checkout. */
  @IsOptional()
  @IsEmail()
  email?: string;

  /** Where Stripe sends the user back if they leave checkout (app path only). */
  @IsOptional()
  @IsString()
  @Matches(/^\/[A-Za-z0-9\-_/?=&]*$/)
  @MaxLength(200)
  cancel_path?: string;
}

export class ConfirmCheckoutDto {
  @IsString()
  session_id: string;
}

export class ChangePlanDto {
  @IsIn(PLANS as unknown as string[])
  plan: Plan;

  @IsIn(CYCLES)
  billing_cycle: BillingCycle;
}

export class CreatePortalSessionDto {
  @IsOptional()
  @IsString()
  return_url?: string;
}

export class SetCompDto {
  @IsIn(PLANS as unknown as string[])
  plan: Plan;

  @IsBoolean()
  enabled: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  note?: string;
}
