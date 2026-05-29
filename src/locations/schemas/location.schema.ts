import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type LocationDocument = HydratedDocument<Location>;

export type Amenity = 'wifi' | 'parking' | 'coffee' | 'whiteboard';
export const AMENITIES: Amenity[] = ['wifi', 'parking', 'coffee', 'whiteboard'];

export interface OperatingHoursEntry {
  open: string | null;
  close: string | null;
}

@Schema({ timestamps: true })
export class Location {
  @Prop({ required: true, unique: true, trim: true })
  name: string;

  @Prop({ type: String, default: '' })
  address: string;

  @Prop({ type: String, default: null })
  contactPhone: string | null;

  @Prop({ type: String, default: null })
  contactEmail: string | null;

  // Mon..Sun. Both null = closed that day. Otherwise both 'HH:mm' with open < close.
  @Prop({
    type: [{ open: { type: String, default: null }, close: { type: String, default: null } }],
    default: () => Array.from({ length: 7 }, () => ({ open: null, close: null })),
  })
  operatingHours: OperatingHoursEntry[];

  @Prop({ type: [String], default: [], enum: AMENITIES })
  amenities: Amenity[];

  // Stored filenames only. The DTO mapper builds the public URL.
  @Prop({ type: [String], default: [] })
  photoFilenames: string[];

  @Prop({ default: true, index: true })
  isVisible: boolean;
}

export const LocationSchema = SchemaFactory.createForClass(Location);
