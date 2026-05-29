import { Controller, Get, Post, Patch, Body, Param, Query, UseGuards, HttpCode, HttpStatus } from '@nestjs/common';
import { MembershipPlansService } from './membership-plans.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CreatePlanDto } from './dto/create-plan.dto';
import { UpdatePlanDto } from './dto/update-plan.dto';

@Controller('admin/membership-plans')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('super_admin', 'region_admin')
export class MembershipPlansController {
  constructor(private plansService: MembershipPlansService) {}

  @Get()
  list(@Query('status') status?: string, @Query('templateId') templateId?: string) {
    return this.plansService.list({ status, templateId });
  }

  @Get(':id')
  getOne(@Param('id') id: string) {
    return this.plansService.getById(id);
  }

  @Post()
  @Roles('super_admin')
  @HttpCode(HttpStatus.CREATED)
  create(@Body() dto: CreatePlanDto) {
    return this.plansService.create(dto);
  }

  @Patch(':id')
  @Roles('super_admin')
  update(@Param('id') id: string, @Body() dto: UpdatePlanDto) {
    return this.plansService.update(id, dto);
  }
}
