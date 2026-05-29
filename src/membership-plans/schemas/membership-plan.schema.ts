import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import * as mongoose from 'mongoose';

export type PlanBillingInterval = 'monthly' | 'annual';
export type PlanStatus = 'active' | 'inactive';
export const PLAN_INTERVALS: PlanBillingInterval[] = ['monthly', 'annual'];
export const PLAN_STATUSES: PlanStatus[] = ['active', 'inactive'];

export type MembershipPlanDocument = HydratedDocument<MembershipPlan>;

@Schema({ timestamps: true })
export class MembershipPlan {
  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'MembershipType', required: true, index: true })
  templateId: mongoose.Types.ObjectId;

  @Prop({ required: true, unique: true, trim: true })
  name: string;

  @Prop({ required: true, min: 0 })
  price: number;

  @Prop({ required: true, enum: PLAN_INTERVALS })
  billingInterval: PlanBillingInterval;

  @Prop({ required: true, min: 0 })
  credits: number;

  @Prop({ type: String, default: '' })
  description: string;

  @Prop({ required: true, enum: PLAN_STATUSES, default: 'active', index: true })
  status: PlanStatus;
}

export const MembershipPlanSchema = SchemaFactory.createForClass(MembershipPlan);
