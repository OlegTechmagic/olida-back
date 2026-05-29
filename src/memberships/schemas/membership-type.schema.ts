import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type MembershipTypeSlug = 'virtual' | 'standard' | 'full_day';
export type BillingInterval = 'monthly' | 'annual';
export type MembershipTypeDocument = HydratedDocument<MembershipType>;

@Schema({ timestamps: true })
export class MembershipType {
  @Prop({ required: true, unique: true, trim: true })
  name: string;

  @Prop({ required: true, unique: true, enum: ['virtual', 'standard', 'full_day'] })
  slug: MembershipTypeSlug;

  @Prop({ required: true, default: false })
  requiresRemoteLockPin: boolean;

  // Phase 4: defaults used only to pre-fill the Create-plan form.
  @Prop({ type: Number, default: 0, min: 0 })
  defaultPrice: number;

  @Prop({ type: Number, default: 0, min: 0 })
  defaultCredits: number;

  @Prop({ type: String, default: 'monthly', enum: ['monthly', 'annual'] })
  defaultBillingInterval: BillingInterval;
}

export const MembershipTypeSchema = SchemaFactory.createForClass(MembershipType);
