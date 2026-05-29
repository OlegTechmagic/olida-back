import { Injectable, BadRequestException, NotFoundException, ConflictException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Booking, BookingDocument, BookingType, BookingStatus } from './schemas/booking.schema';
import type { RoomType } from '../rooms/schemas/room.schema';
import { RoomsService } from '../rooms/rooms.service';
import { LocationsService } from '../locations/locations.service';
import { weekdayIndex, isValidDateString, parseHHmm, isHalfHour, intervalsOverlap, toDateString, daysBetween, minutesOfDay } from './booking-time';
import type { CreateBookingDto } from './dto/create-booking.dto';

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

  async create(user: { _id: unknown }, dto: CreateBookingDto): Promise<BookingDto> {
    const room = await this.roomsService.findVisibleById(dto.roomId);
    if (!room) throw new NotFoundException('Room not found');
    const location = await this.locationsService.findVisibleById(room.locationId);
    if (!location) throw new NotFoundException('Location not found');

    if (!isValidDateString(dto.date)) throw new BadRequestException('Invalid date');

    const now = this.currentDate();
    const offset = daysBetween(toDateString(now), dto.date);
    if (offset < 0) throw new BadRequestException('Cannot book a date in the past');
    if (offset > MAX_HORIZON_DAYS) throw new BadRequestException(`Cannot book more than ${MAX_HORIZON_DAYS} days ahead`);

    const entry = location.operatingHours[weekdayIndex(dto.date)] ?? { open: null, close: null };
    if (!entry.open || !entry.close) throw new BadRequestException('Location is closed on that day');
    const openMin = parseHHmm(entry.open) as number;
    const closeMin = parseHHmm(entry.close) as number;

    let startMin: number;
    let endMin: number;
    let startTime: string | null;
    let endTime: string | null;

    if (dto.bookingType === 'full_day') {
      if (!room.isFullDayAvailable) throw new BadRequestException('Full-day booking is not available for this room');
      startMin = openMin;
      endMin = closeMin;
      startTime = null;
      endTime = null;
    } else {
      if (!dto.startTime || !dto.endTime) throw new BadRequestException('Start and end time are required');
      const s = parseHHmm(dto.startTime);
      const e = parseHHmm(dto.endTime);
      if (s === null || e === null) throw new BadRequestException('Invalid time');
      if (!isHalfHour(s) || !isHalfHour(e)) throw new BadRequestException('Times must be on 30-minute boundaries');
      if (s >= e) throw new BadRequestException('End time must be after start time');
      if (s < openMin || e > closeMin) throw new BadRequestException('Times must be within operating hours');
      startMin = s;
      endMin = e;
      startTime = dto.startTime;
      endTime = dto.endTime;
    }

    if (offset === 0 && startMin <= minutesOfDay(now)) {
      throw new BadRequestException('Start time must be in the future');
    }

    const existing = await this.model.find({ roomId: dto.roomId, date: dto.date, status: 'confirmed' }).exec();
    for (const b of existing) {
      const [bStart, bEnd] =
        b.bookingType === 'full_day'
          ? [openMin, closeMin]
          : [parseHHmm(b.startTime as string) as number, parseHHmm(b.endTime as string) as number];
      if (intervalsOverlap(startMin, endMin, bStart, bEnd)) {
        throw new ConflictException('This time conflicts with an existing booking');
      }
    }

    const created = await this.model.create({
      userId: user._id as Types.ObjectId,
      roomId: dto.roomId,
      locationId: room.locationId,
      roomName: room.name,
      roomType: room.type,
      locationName: location.name,
      locationAddress: location.address,
      date: dto.date,
      bookingType: dto.bookingType,
      startTime,
      endTime,
      status: 'confirmed',
    });
    return this.toDto(created as unknown as BookingWithTimestamps);
  }

  async listForUser(user: { _id: unknown }): Promise<BookingDto[]> {
    const docs = await this.model.find({ userId: user._id as Types.ObjectId }).exec();
    const dtos = docs.map((b) => this.toDto(b as unknown as BookingWithTimestamps));
    const nowKey = this.nowKey();
    return dtos.sort((a, b) => {
      const aUp = a.status === 'confirmed' && this.startKey(a) >= nowKey;
      const bUp = b.status === 'confirmed' && this.startKey(b) >= nowKey;
      if (aUp !== bUp) return aUp ? -1 : 1;            // upcoming group first
      const cmp = this.startKey(a).localeCompare(this.startKey(b));
      return aUp ? cmp : -cmp;                          // upcoming asc, others desc
    });
  }

  async cancel(user: { _id: unknown }, id: string): Promise<BookingDto> {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Booking not found');
    const booking = await this.model.findById(id).exec();
    if (!booking || booking.userId.toString() !== String(user._id)) {
      throw new NotFoundException('Booking not found');
    }
    if (booking.status === 'cancelled') throw new BadRequestException('Booking is already cancelled');
    if (this.startKey(this.toDto(booking as unknown as BookingWithTimestamps)) <= this.nowKey()) {
      throw new BadRequestException('Cannot cancel a booking that has already started');
    }
    booking.status = 'cancelled';
    await booking.save();
    return this.toDto(booking as unknown as BookingWithTimestamps);
  }

  /** Sort/compare key 'YYYY-MM-DDTHH:mm' (full_day treated as 00:00). */
  private startKey(b: BookingDto): string {
    return `${b.date}T${b.startTime ?? '00:00'}`;
  }

  private nowKey(): string {
    const now = this.currentDate();
    return `${toDateString(now)}T${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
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
