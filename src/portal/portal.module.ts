import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { MembershipPlansModule } from '../membership-plans/membership-plans.module';
import { LocationsModule } from '../locations/locations.module';
import { RoomsModule } from '../rooms/rooms.module';
import { PortalService } from './portal.service';
import { PortalBrowseService } from './portal-browse.service';
import { PortalController } from './portal.controller';

@Module({
  imports: [UsersModule, MembershipPlansModule, LocationsModule, RoomsModule],
  controllers: [PortalController],
  providers: [PortalService, PortalBrowseService],
})
export class PortalModule {}
