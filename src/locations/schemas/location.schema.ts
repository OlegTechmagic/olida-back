import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type LocationDocument = HydratedDocument<Location>;

@Schema({ timestamps: true })
export class Location {
  @Prop({ required: true, unique: true, trim: true })
  name: string;

  @Prop({ default: '' })
  address: string;
}

export const LocationSchema = SchemaFactory.createForClass(Location);
