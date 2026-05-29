import { Controller, Get, Post, Patch, Body, Param, Query, UseGuards, HttpCode, HttpStatus } from '@nestjs/common';
import { BookingsService } from './bookings.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { CreateBookingDto } from './dto/create-booking.dto';
import type { UserDocument } from '../users/schemas/user.schema';

@Controller('portal')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('member')
export class BookingsController {
  constructor(private bookingsService: BookingsService) {}

  @Get('rooms/:roomId/availability')
  availability(@Param('roomId') roomId: string, @Query('date') date: string) {
    return this.bookingsService.getAvailability(roomId, date);
  }

  @Post('bookings')
  @HttpCode(HttpStatus.CREATED)
  create(@CurrentUser() user: UserDocument, @Body() dto: CreateBookingDto) {
    return this.bookingsService.create(user, dto);
  }

  @Get('bookings')
  list(@CurrentUser() user: UserDocument) {
    return this.bookingsService.listForUser(user);
  }

  @Patch('bookings/:id/cancel')
  cancel(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    return this.bookingsService.cancel(user, id);
  }
}
