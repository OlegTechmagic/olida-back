import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import * as mongoose from 'mongoose';

export type UserRole = 'super_admin' | 'region_admin' | 'member';
export type UserDocument = HydratedDocument<User>;

@Schema({ timestamps: true })
export class User {
  @Prop({ required: true, unique: true, lowercase: true, trim: true })
  email: string;

  @Prop({ required: true })
  passwordHash: string;

  @Prop({ required: true, enum: ['super_admin', 'region_admin', 'member'] })
  role: UserRole;

  @Prop({ type: [mongoose.Schema.Types.ObjectId], ref: 'Location', default: [] })
  locationIds: mongoose.Types.ObjectId[];

  @Prop({ required: true })
  firstName: string;

  @Prop({ required: true })
  lastName: string;

  @Prop({ default: true })
  isActive: boolean;

  @Prop({ type: String, default: null })
  passwordResetToken: string | null;

  @Prop({ type: Date, default: null })
  passwordResetExpiresAt: Date | null;

  @Prop({ type: String, default: null })
  refreshTokenHash: string | null;

  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'MembershipType', default: null })
  membershipTypeId: mongoose.Types.ObjectId | null;

  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'MembershipPlan', default: null, index: true })
  membershipPlanId: mongoose.Types.ObjectId | null;

  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'Location', default: null, index: true })
  homeLocationId: mongoose.Types.ObjectId | null;

  @Prop({ type: String, default: null })
  phone: string | null;

  @Prop({ type: String, default: null })
  remoteLockPin: string | null;
}

export const UserSchema = SchemaFactory.createForClass(User);
