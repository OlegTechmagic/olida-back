import { IsIn, IsMongoId, IsOptional, Matches } from 'class-validator';
import { BOOKING_TYPES } from '../schemas/booking.schema';
import type { BookingType } from '../schemas/booking.schema';

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export class CreateBookingDto {
  @IsMongoId()
  roomId: string;

  @Matches(DATE_RE, { message: 'date must be in YYYY-MM-DD format' })
  date: string;

  @IsIn(BOOKING_TYPES)
  bookingType: BookingType;

  @IsOptional()
  @Matches(TIME_RE, { message: 'startTime must be in HH:mm format' })
  startTime?: string;

  @IsOptional()
  @Matches(TIME_RE, { message: 'endTime must be in HH:mm format' })
  endTime?: string;
}
