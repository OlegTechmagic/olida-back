import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Location, LocationDocument } from './schemas/location.schema';

@Injectable()
export class LocationsService {
  constructor(@InjectModel(Location.name) private model: Model<LocationDocument>) {}

  listAll(): Promise<LocationDocument[]> {
    return this.model.find().sort({ name: 1 }).exec();
  }

  findById(id: string): Promise<LocationDocument | null> {
    return this.model.findById(id).exec();
  }
}
