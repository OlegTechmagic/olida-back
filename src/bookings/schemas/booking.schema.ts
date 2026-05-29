import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import * as mongoose from 'mongoose';
import { ROOM_TYPES } from '../../rooms/schemas/room.schema';
import type { RoomType } from '../../rooms/schemas/room.schema';

export type BookingDocument = HydratedDocument<Booking>;

export type BookingType = 'hourly' | 'full_day';
export const BOOKING_TYPES: BookingType[] = ['hourly', 'full_day'];

export type BookingStatus = 'confirmed' | 'cancelled';
export const BOOKING_STATUSES: BookingStatus[] = ['confirmed', 'cancelled'];

@Schema({ timestamps: true })
export class Booking {
  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true })
  userId: mongoose.Types.ObjectId;

  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'Room', required: true, index: true })
  roomId: mongoose.Types.ObjectId;

  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'Location', required: true, index: true })
  locationId: mongoose.Types.ObjectId;

  // Denormalized display snapshot (so My Bookings renders join-free and survives later hiding/renaming).
  @Prop({ required: true })
  roomName: string;

  @Prop({ type: String, required: true, enum: ROOM_TYPES })
  roomType: RoomType;

  @Prop({ required: true })
  locationName: string;

  @Prop({ type: String, default: '' })
  locationAddress: string;

  @Prop({ required: true })
  date: string; // YYYY-MM-DD, location-local

  @Prop({ type: String, required: true, enum: BOOKING_TYPES })
  bookingType: BookingType;

  @Prop({ type: String, default: null })
  startTime: string | null; // HH:mm, null for full_day

  @Prop({ type: String, default: null })
  endTime: string | null; // HH:mm, null for full_day

  @Prop({ type: String, required: true, enum: BOOKING_STATUSES, default: 'confirmed', index: true })
  status: BookingStatus;
}

export const BookingSchema = SchemaFactory.createForClass(Booking);
BookingSchema.index({ roomId: 1, date: 1, status: 1 });
