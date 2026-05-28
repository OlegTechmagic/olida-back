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

  @Prop({ type: [mongoose.Schema.Types.ObjectId], default: [] })
  regionIds: mongoose.Types.ObjectId[];

  @Prop({ required: true })
  firstName: string;

  @Prop({ required: true })
  lastName: string;

  @Prop({ default: true })
  isActive: boolean;

  @Prop({ default: null })
  passwordResetToken: string | null;

  @Prop({ default: null })
  passwordResetExpiresAt: Date | null;

  @Prop({ default: null })
  refreshTokenHash: string | null;
}

export const UserSchema = SchemaFactory.createForClass(User);
