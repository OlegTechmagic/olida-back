import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type MembershipTypeSlug = 'virtual' | 'standard' | 'full_day';
export type MembershipTypeDocument = HydratedDocument<MembershipType>;

@Schema({ timestamps: true })
export class MembershipType {
  @Prop({ required: true, unique: true, trim: true })
  name: string;

  @Prop({ required: true, unique: true, enum: ['virtual', 'standard', 'full_day'] })
  slug: MembershipTypeSlug;

  @Prop({ required: true, default: false })
  requiresRemoteLockPin: boolean;
}

export const MembershipTypeSchema = SchemaFactory.createForClass(MembershipType);
