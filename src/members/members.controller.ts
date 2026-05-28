import {
  Controller, Get, Post, Patch, Body, Param, Query,
  UseGuards, HttpCode, HttpStatus,
} from '@nestjs/common';
import { MembersService } from './members.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { CreateMemberDto } from './dto/create-member.dto';
import { UpdateMemberDto, UpdateMemberStatusDto } from './dto/update-member.dto';
import type { UserDocument } from '../users/schemas/user.schema';

@Controller('admin/members')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('super_admin', 'region_admin')
export class MembersController {
  constructor(private membersService: MembersService) {}

  @Get()
  list(
    @CurrentUser() currentUser: UserDocument,
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Query('locationId') locationId?: string,
  ) {
    return this.membersService.listMembers({ search, status, locationId }, currentUser);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(@Body() dto: CreateMemberDto, @CurrentUser() currentUser: UserDocument) {
    return this.membersService.createMember(dto, currentUser);
  }

  @Patch(':id/status')
  setStatus(
    @Param('id') id: string,
    @Body() dto: UpdateMemberStatusDto,
    @CurrentUser() currentUser: UserDocument,
  ) {
    return this.membersService.setMemberStatus(id, dto.isActive, currentUser);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateMemberDto,
    @CurrentUser() currentUser: UserDocument,
  ) {
    return this.membersService.updateMember(id, dto, currentUser);
  }
}
