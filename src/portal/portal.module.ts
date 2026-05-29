import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { MembershipPlansModule } from '../membership-plans/membership-plans.module';
import { LocationsModule } from '../locations/locations.module';
import { PortalService } from './portal.service';
import { PortalController } from './portal.controller';

@Module({
  imports: [UsersModule, MembershipPlansModule, LocationsModule],
  controllers: [PortalController],
  providers: [PortalService],
})
export class PortalModule {}
