import { Controller, Get, UseGuards } from '@nestjs/common';
import { LocationsService } from './locations.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';

@Controller('admin/locations')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('super_admin', 'region_admin')
export class LocationsController {
  constructor(private locationsService: LocationsService) {}

  @Get()
  async list() {
    const locs = await this.locationsService.listAll();
    return locs.map((l) => ({ id: l._id.toString(), name: l.name, address: l.address }));
  }
}
