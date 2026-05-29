import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { BookingsService } from './bookings.service';
import { RoomsService } from '../rooms/rooms.service';
import { LocationsService } from '../locations/locations.service';

const VISIBLE_ROOM = {
  id: 'r-1', locationId: 'loc-1', name: 'Studio A', description: '', type: 'window',
  hourlyRate: 40, dailyRate: 280, isVisible: true, isFullDayAvailable: true, createdAt: '2026-01-01T00:00:00.000Z',
};

// Mon..Sun; open Mon-Sat 09:00-18:00, closed Sun.
const OPEN = { open: '09:00', close: '18:00' };
const CLOSED = { open: null, close: null };
const LOCATION = {
  _id: { toString: () => 'loc-1' },
  name: 'Olida HQ',
  address: '100 Market St',
  operatingHours: [OPEN, OPEN, OPEN, OPEN, OPEN, OPEN, CLOSED],
} as any;

const makeBookingDoc = (o: Record<string, unknown> = {}) => ({
  _id: { toString: () => 'b-1' },
  userId: { toString: () => 'u-1' },
  roomId: { toString: () => 'r-1' },
  locationId: { toString: () => 'loc-1' },
  roomName: 'Studio A', roomType: 'window', locationName: 'Olida HQ', locationAddress: '100 Market St',
  date: '2026-06-01', bookingType: 'hourly', startTime: '10:00', endTime: '11:30', status: 'confirmed',
  createdAt: new Date('2026-05-01T00:00:00Z'),
  ...o,
});

describe('BookingsService', () => {
  let service: BookingsService;
  let model: { find: jest.Mock; findById: jest.Mock; create: jest.Mock };
  let rooms: { findVisibleById: jest.Mock };
  let locations: { findVisibleById: jest.Mock };

  beforeEach(async () => {
    model = { find: jest.fn(), findById: jest.fn(), create: jest.fn() };
    rooms = { findVisibleById: jest.fn().mockResolvedValue(VISIBLE_ROOM) };
    locations = { findVisibleById: jest.fn().mockResolvedValue(LOCATION) };
    const moduleRef: TestingModule = await Test.createTestingModule({
      providers: [
        BookingsService,
        { provide: getModelToken('Booking'), useValue: model },
        { provide: RoomsService, useValue: rooms },
        { provide: LocationsService, useValue: locations },
      ],
    }).compile();
    service = moduleRef.get(BookingsService);
  });

  describe('getAvailability', () => {
    it('returns operating hours, full-day flag, and confirmed busy ranges', async () => {
      model.find.mockReturnValue({ exec: jest.fn().mockResolvedValue([makeBookingDoc()]) });
      const result = await service.getAvailability('r-1', '2026-06-01'); // Monday
      expect(model.find).toHaveBeenCalledWith({ roomId: 'r-1', date: '2026-06-01', status: 'confirmed' });
      expect(result.operatingHours).toEqual({ open: '09:00', close: '18:00' });
      expect(result.isFullDayAvailable).toBe(true);
      expect(result.bookings).toEqual([{ startTime: '10:00', endTime: '11:30', bookingType: 'hourly' }]);
    });

    it('expands a full_day booking to the operating window', async () => {
      model.find.mockReturnValue({ exec: jest.fn().mockResolvedValue([makeBookingDoc({ bookingType: 'full_day', startTime: null, endTime: null })]) });
      const result = await service.getAvailability('r-1', '2026-06-01');
      expect(result.bookings).toEqual([{ startTime: '09:00', endTime: '18:00', bookingType: 'full_day' }]);
    });

    it('maps multiple confirmed bookings, expanding full_day to the window', async () => {
      model.find.mockReturnValue({
        exec: jest.fn().mockResolvedValue([
          makeBookingDoc({ startTime: '10:00', endTime: '11:00' }),
          makeBookingDoc({ bookingType: 'full_day', startTime: null, endTime: null }),
          makeBookingDoc({ startTime: '14:00', endTime: '15:30' }),
        ]),
      });
      const result = await service.getAvailability('r-1', '2026-06-01');
      expect(result.bookings).toEqual([
        { startTime: '10:00', endTime: '11:00', bookingType: 'hourly' },
        { startTime: '09:00', endTime: '18:00', bookingType: 'full_day' },
        { startTime: '14:00', endTime: '15:30', bookingType: 'hourly' },
      ]);
    });

    it('returns null hours and no bookings on a closed day', async () => {
      const result = await service.getAvailability('r-1', '2026-06-07'); // Sunday closed
      expect(result.operatingHours).toBeNull();
      expect(result.bookings).toEqual([]);
      expect(model.find).not.toHaveBeenCalled();
    });

    it('400 on an invalid date', async () => {
      await expect(service.getAvailability('r-1', 'nope')).rejects.toBeInstanceOf(BadRequestException);
    });

    it('404 when the room is not visible', async () => {
      rooms.findVisibleById.mockResolvedValue(null);
      await expect(service.getAvailability('r-1', '2026-06-01')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('404 when the location is not visible', async () => {
      locations.findVisibleById.mockResolvedValue(null);
      await expect(service.getAvailability('r-1', '2026-06-01')).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
