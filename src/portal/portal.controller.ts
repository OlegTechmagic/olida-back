import { Controller, Get, Patch, Body, UseGuards, Param } from '@nestjs/common';
import { PortalService } from './portal.service';
import { PortalBrowseService } from './portal-browse.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { UpdateMyProfileDto } from './dto/update-my-profile.dto';
import type { UserDocument } from '../users/schemas/user.schema';

@Controller('portal')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('member')
export class PortalController {
  constructor(
    private portalService: PortalService,
    private browseService: PortalBrowseService,
  ) {}

  @Get('me')
  getMe(@CurrentUser() user: UserDocument) {
    return this.portalService.getProfile(user);
  }

  @Patch('me')
  updateMe(@CurrentUser() user: UserDocument, @Body() dto: UpdateMyProfileDto) {
    return this.portalService.updatePhone(user, dto.phone ?? '');
  }

  @Get('locations')
  listLocations() {
    return this.browseService.listLocations();
  }

  @Get('locations/:id')
  getLocation(@Param('id') id: string) {
    return this.browseService.getLocation(id);
  }
}
