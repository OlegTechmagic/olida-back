import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Booking, BookingDocument, BookingType, BookingStatus } from './schemas/booking.schema';
import type { RoomType } from '../rooms/schemas/room.schema';
import { RoomsService } from '../rooms/rooms.service';
import { LocationsService } from '../locations/locations.service';
import { weekdayIndex, isValidDateString } from './booking-time';

export interface BookingDto {
  id: string;
  roomId: string;
  roomName: string;
  roomType: RoomType;
  locationId: string;
  locationName: string;
  locationAddress: string;
  date: string;
  bookingType: BookingType;
  startTime: string | null;
  endTime: string | null;
  status: BookingStatus;
  createdAt: string;
}

export interface AvailabilityBookingDto {
  startTime: string;
  endTime: string;
  bookingType: BookingType;
}

export interface AvailabilityDto {
  roomId: string;
  date: string;
  operatingHours: { open: string; close: string } | null;
  isFullDayAvailable: boolean;
  bookings: AvailabilityBookingDto[];
}

type BookingWithTimestamps = BookingDocument & { createdAt: Date };

export const MAX_HORIZON_DAYS = 30;

@Injectable()
export class BookingsService {
  constructor(
    @InjectModel(Booking.name) private model: Model<BookingDocument>,
    private roomsService: RoomsService,
    private locationsService: LocationsService,
  ) {}

  /** Overridable for tests. */
  protected currentDate(): Date {
    return new Date();
  }

  async getAvailability(roomId: string, date: string): Promise<AvailabilityDto> {
    if (!date || !isValidDateString(date)) throw new BadRequestException('Invalid date');
    const room = await this.roomsService.findVisibleById(roomId);
    if (!room) throw new NotFoundException('Room not found');
    const location = await this.locationsService.findVisibleById(room.locationId);
    if (!location) throw new NotFoundException('Location not found');

    const entry = location.operatingHours[weekdayIndex(date)] ?? { open: null, close: null };
    const operatingHours = entry.open && entry.close ? { open: entry.open, close: entry.close } : null;

    if (!operatingHours) {
      return { roomId, date, operatingHours: null, isFullDayAvailable: room.isFullDayAvailable, bookings: [] };
    }

    const docs = await this.model.find({ roomId, date, status: 'confirmed' }).exec();
    const bookings: AvailabilityBookingDto[] = docs.map((b) =>
      b.bookingType === 'full_day'
        ? { startTime: operatingHours.open, endTime: operatingHours.close, bookingType: 'full_day' }
        : { startTime: b.startTime as string, endTime: b.endTime as string, bookingType: 'hourly' },
    );
    return { roomId, date, operatingHours, isFullDayAvailable: room.isFullDayAvailable, bookings };
  }

  private toDto(b: BookingWithTimestamps): BookingDto {
    return {
      id: b._id.toString(),
      roomId: b.roomId.toString(),
      roomName: b.roomName,
      roomType: b.roomType,
      locationId: b.locationId.toString(),
      locationName: b.locationName,
      locationAddress: b.locationAddress,
      date: b.date,
      bookingType: b.bookingType,
      startTime: b.startTime,
      endTime: b.endTime,
      status: b.status,
      createdAt: b.createdAt.toISOString(),
    };
  }
}
