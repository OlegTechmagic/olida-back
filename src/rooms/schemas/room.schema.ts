import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import * as mongoose from 'mongoose';

export type RoomDocument = HydratedDocument<Room>;

export type RoomType = 'interior' | 'window' | 'suite' | 'group';
export const ROOM_TYPES: RoomType[] = ['interior', 'window', 'suite', 'group'];

@Schema({ timestamps: true })
export class Room {
  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'Location', required: true, index: true })
  locationId: mongoose.Types.ObjectId;

  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ type: String, default: '' })
  description: string;

  @Prop({ required: true, enum: ROOM_TYPES })
  type: RoomType;

  @Prop({ required: true, min: 0 })
  hourlyRate: number;

  @Prop({ required: true, min: 0 })
  dailyRate: number;

  @Prop({ default: true })
  isVisible: boolean;

  @Prop({ default: false })
  isFullDayAvailable: boolean;
}

export const RoomSchema = SchemaFactory.createForClass(Room);
RoomSchema.index({ locationId: 1, name: 1 }, { unique: true });
