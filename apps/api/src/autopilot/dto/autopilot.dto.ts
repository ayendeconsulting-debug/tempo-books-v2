import { Type } from 'class-transformer';
import {
  IsArray, IsBoolean, IsIn, IsInt, IsNumber, IsObject, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested,
} from 'class-validator';

export class ChoiceSplitLineDto {
  @IsUUID() account_id: string;
  @IsNumber() @Min(0.01) @Max(100) pct: number;
  @IsOptional() @IsUUID() tax_code_id?: string | null;
}

export class ChoiceDto {
  @IsIn(['category', 'personal', 'split', 'transfer', 'invoice', 'ignore'])
  kind: 'category' | 'personal' | 'split' | 'transfer' | 'invoice' | 'ignore';
  @IsOptional() @IsUUID() account_id?: string | null;
  @IsOptional() @IsUUID() tax_code_id?: string | null;
  @IsOptional() @IsBoolean() is_personal?: boolean | null;
  @IsOptional() @IsUUID() personal_category_id?: string | null;
  @IsOptional() @IsInt() @Min(1) @Max(99) business_pct?: number | null;
  @IsOptional() @IsUUID() transfer_raw_id?: string | null;
  @IsOptional() @IsUUID() transfer_account_id?: string | null;
  @IsOptional() @IsUUID() invoice_id?: string | null;
  @IsOptional() @IsUUID() rule_id?: string | null;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => ChoiceSplitLineDto) split?: ChoiceSplitLineDto[] | null;
}

export class ConfirmDto {
  /** Leave out to accept the suggestion as it is. */
  @IsOptional() @ValidateNested() @Type(() => ChoiceDto) choice?: ChoiceDto;
}

export class BulkConfirmDto {
  @IsArray() @IsUUID('all', { each: true }) ids: string[];
}

export class ApplySimilarDto {
  @ValidateNested() @Type(() => ChoiceDto) choice: ChoiceDto;
  @IsOptional() @IsArray() @IsUUID('all', { each: true }) ids?: string[];
}

export class SettingsDto {
  @IsIn(['off', 'suggest', 'auto']) mode: 'off' | 'suggest' | 'auto';
}

export class RuleDto {
  @IsOptional() @IsString() @MaxLength(160) name?: string;
  @IsObject() conditions: Record<string, any>;
  @IsObject() actions: Record<string, any>;
  @IsOptional() @IsInt() @Min(1) @Max(1000) priority?: number;
  @IsOptional() @IsBoolean() is_active?: boolean;
}

export class UpdateRuleDto {
  @IsOptional() @IsString() @MaxLength(160) name?: string;
  @IsOptional() @IsObject() conditions?: Record<string, any>;
  @IsOptional() @IsObject() actions?: Record<string, any>;
  @IsOptional() @IsInt() @Min(1) @Max(1000) priority?: number;
  @IsOptional() @IsBoolean() is_active?: boolean;
}

export class RuleFromMerchantDto {
  @IsString() @MaxLength(120) merchant_key: string;
  @IsOptional() @IsString() @MaxLength(160) merchant?: string;
  @ValidateNested() @Type(() => ChoiceDto) choice: ChoiceDto;
}

export class LedgerLinkDto {
  @IsUUID() ledger_account_id: string;
}
