import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { UsersModule } from '../users/users.module';
import { LocationsModule } from '../locations/locations.module';
import { MembershipPlansModule } from '../membership-plans/membership-plans.module';
import { MembersService } from './members.service';
import { MembersController } from './members.controller';

@Module({
  imports: [UsersModule, LocationsModule, MembershipPlansModule, ConfigModule],
  controllers: [MembersController],
  providers: [MembersService],
})
export class MembersModule {}
