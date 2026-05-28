import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { MembershipType, MembershipTypeSchema } from './schemas/membership-type.schema';
import { MembershipsService } from './memberships.service';
import { MembershipsController } from './memberships.controller';

@Module({
  imports: [MongooseModule.forFeature([{ name: MembershipType.name, schema: MembershipTypeSchema }])],
  controllers: [MembershipsController],
  providers: [MembershipsService],
  exports: [MembershipsService, MongooseModule],
})
export class MembershipsModule {}
