import {
  Controller, Get, Post, Patch, Delete, Body, Param,
  UseGuards, HttpCode, HttpStatus,
} from '@nestjs/common';
import { RoomsService } from './rooms.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { CreateRoomDto } from './dto/create-room.dto';
import { UpdateRoomDto } from './dto/update-room.dto';
import type { UserDocument } from '../users/schemas/user.schema';

@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('super_admin', 'region_admin')
export class RoomsController {
  constructor(private roomsService: RoomsService) {}

  @Get('locations/:locationId/rooms')
  list(@Param('locationId') locationId: string, @CurrentUser() currentUser: UserDocument) {
    return this.roomsService.listForLocation(locationId, currentUser);
  }

  @Post('locations/:locationId/rooms')
  @HttpCode(HttpStatus.CREATED)
  create(
    @Param('locationId') locationId: string,
    @Body() dto: CreateRoomDto,
    @CurrentUser() currentUser: UserDocument,
  ) {
    return this.roomsService.create(locationId, dto, currentUser);
  }

  @Patch('rooms/:id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateRoomDto,
    @CurrentUser() currentUser: UserDocument,
  ) {
    return this.roomsService.update(id, dto, currentUser);
  }

  @Delete('rooms/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id') id: string, @CurrentUser() currentUser: UserDocument) {
    await this.roomsService.remove(id, currentUser);
  }
}
