import { IsIn, IsInt, IsMongoId, IsNumber, IsOptional, IsString, MaxLength, Min, MinLength } from 'class-validator';
import { PLAN_INTERVALS } from '../schemas/membership-plan.schema';
import type { PlanBillingInterval } from '../schemas/membership-plan.schema';

export class CreatePlanDto {
  @IsMongoId()
  templateId: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name: string;

  @IsNumber()
  @Min(0)
  price: number;

  @IsIn(PLAN_INTERVALS)
  billingInterval: PlanBillingInterval;

  @IsInt()
  @Min(0)
  credits: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}
