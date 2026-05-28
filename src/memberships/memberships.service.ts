import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { MembershipType, MembershipTypeDocument } from './schemas/membership-type.schema';

@Injectable()
export class MembershipsService {
  constructor(
    @InjectModel(MembershipType.name) private model: Model<MembershipTypeDocument>,
  ) {}

  listAll(): Promise<MembershipTypeDocument[]> {
    return this.model.find().sort({ name: 1 }).exec();
  }

  findById(id: string): Promise<MembershipTypeDocument | null> {
    return this.model.findById(id).exec();
  }
}
