import { IsIn, IsInt, IsNumber, IsOptional, IsString, MaxLength, Min, MinLength } from 'class-validator';
import { PLAN_INTERVALS, PLAN_STATUSES } from '../schemas/membership-plan.schema';
import type { PlanBillingInterval, PlanStatus } from '../schemas/membership-plan.schema';

// templateId is intentionally absent — base type is immutable after creation
// (and the global ValidationPipe whitelist strips it if sent).
export class UpdatePlanDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  price?: number;

  @IsOptional()
  @IsIn(PLAN_INTERVALS)
  billingInterval?: PlanBillingInterval;

  @IsOptional()
  @IsInt()
  @Min(0)
  credits?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @IsIn(PLAN_STATUSES)
  status?: PlanStatus;
}
