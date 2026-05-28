import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { UsersModule } from '../users/users.module';
import { LocationsModule } from '../locations/locations.module';
import { MembershipsModule } from '../memberships/memberships.module';
import { MembersService } from './members.service';
import { MembersController } from './members.controller';

@Module({
  imports: [UsersModule, LocationsModule, MembershipsModule, ConfigModule],
  controllers: [MembersController],
  providers: [MembersService],
})
export class MembersModule {}
