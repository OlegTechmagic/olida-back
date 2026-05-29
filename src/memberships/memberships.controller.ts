import { Controller, Get, UseGuards } from '@nestjs/common';
import { MembershipsService } from './memberships.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';

@Controller('admin/membership-types')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('super_admin', 'region_admin')
export class MembershipsController {
  constructor(private membershipsService: MembershipsService) {}

  @Get()
  async list() {
    const types = await this.membershipsService.listAll();
    return types.map((t) => ({
      id: t._id.toString(),
      name: t.name,
      slug: t.slug,
      requiresRemoteLockPin: t.requiresRemoteLockPin,
      defaultPrice: t.defaultPrice,
      defaultCredits: t.defaultCredits,
      defaultBillingInterval: t.defaultBillingInterval,
    }));
  }
}
