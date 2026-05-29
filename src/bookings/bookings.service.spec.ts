import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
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

const USER = { _id: { toString: () => 'u-1' } } as any;
function pinNow(service: BookingsService, iso: string) {
  jest.spyOn(service as unknown as { currentDate: () => Date }, 'currentDate')
    .mockReturnValue(new Date(iso));
}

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

  describe('create', () => {
    const base = { roomId: '507f1f77bcf86cd799439011', date: '2026-06-15', bookingType: 'hourly', startTime: '10:00', endTime: '11:30' } as any;

    beforeEach(() => {
      model.find.mockReturnValue({ exec: jest.fn().mockResolvedValue([]) });
      model.create.mockImplementation((doc: Record<string, unknown>) =>
        Promise.resolve(makeBookingDoc({ ...doc, _id: { toString: () => 'new-b' } })),
      );
      pinNow(service, '2026-06-10T08:00:00'); // a Wednesday, 08:00 local
    });

    it('creates an hourly booking and snapshots room/location fields', async () => {
      const dto = await service.create(USER, base);
      expect(model.create).toHaveBeenCalledWith(expect.objectContaining({
        userId: USER._id, roomId: base.roomId, locationId: 'loc-1',
        roomName: 'Studio A', roomType: 'window', locationName: 'Olida HQ', locationAddress: '100 Market St',
        date: '2026-06-15', bookingType: 'hourly', startTime: '10:00', endTime: '11:30', status: 'confirmed',
      }));
      expect(dto.id).toBe('new-b');
    });

    it('creates a full_day booking with null times', async () => {
      const dto = await service.create(USER, { ...base, bookingType: 'full_day', startTime: undefined, endTime: undefined });
      expect(model.create).toHaveBeenCalledWith(expect.objectContaining({ bookingType: 'full_day', startTime: null, endTime: null }));
      expect(dto.bookingType).toBe('full_day');
    });

    it('404 when the room is not visible', async () => {
      rooms.findVisibleById.mockResolvedValue(null);
      await expect(service.create(USER, base)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('404 when the location is not visible', async () => {
      locations.findVisibleById.mockResolvedValue(null);
      await expect(service.create(USER, base)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('400 for a past date', async () => {
      await expect(service.create(USER, { ...base, date: '2026-06-09' })).rejects.toBeInstanceOf(BadRequestException);
    });

    it('400 beyond the 30-day horizon', async () => {
      await expect(service.create(USER, { ...base, date: '2026-07-11' })).rejects.toBeInstanceOf(BadRequestException); // 31 days out
    });

    it('400 on a closed day', async () => {
      await expect(service.create(USER, { ...base, date: '2026-06-14' })).rejects.toBeInstanceOf(BadRequestException); // Sunday
    });

    it('400 for full_day when the room is not full-day available', async () => {
      rooms.findVisibleById.mockResolvedValue({ ...VISIBLE_ROOM, isFullDayAvailable: false });
      await expect(service.create(USER, { ...base, bookingType: 'full_day' })).rejects.toBeInstanceOf(BadRequestException);
    });

    it('400 when hourly times are missing', async () => {
      await expect(service.create(USER, { ...base, startTime: undefined, endTime: undefined })).rejects.toBeInstanceOf(BadRequestException);
    });

    it('400 when times are not on 30-minute boundaries', async () => {
      await expect(service.create(USER, { ...base, startTime: '10:15' })).rejects.toBeInstanceOf(BadRequestException);
    });

    it('400 when end is not after start', async () => {
      await expect(service.create(USER, { ...base, startTime: '11:00', endTime: '11:00' })).rejects.toBeInstanceOf(BadRequestException);
    });

    it('400 when times fall outside operating hours', async () => {
      await expect(service.create(USER, { ...base, startTime: '08:00', endTime: '09:30' })).rejects.toBeInstanceOf(BadRequestException);
    });

    it('400 for a same-day start that is already in the past', async () => {
      pinNow(service, '2026-06-15T12:00:00');
      await expect(service.create(USER, { ...base, date: '2026-06-15', startTime: '10:00', endTime: '11:00' })).rejects.toBeInstanceOf(BadRequestException);
    });

    it('allows a same-day start that is still in the future', async () => {
      pinNow(service, '2026-06-15T08:00:00');
      const dto = await service.create(USER, { ...base, date: '2026-06-15', startTime: '10:00', endTime: '11:00' });
      expect(dto.id).toBe('new-b');
    });

    it('409 when the new range overlaps an existing confirmed booking', async () => {
      model.find.mockReturnValue({ exec: jest.fn().mockResolvedValue([makeBookingDoc({ startTime: '11:00', endTime: '12:00' })]) });
      await expect(service.create(USER, { ...base, startTime: '10:00', endTime: '11:30' })).rejects.toBeInstanceOf(ConflictException);
    });

    it('allows an adjacent (non-overlapping) range', async () => {
      model.find.mockReturnValue({ exec: jest.fn().mockResolvedValue([makeBookingDoc({ startTime: '11:30', endTime: '12:30' })]) });
      const dto = await service.create(USER, { ...base, startTime: '10:00', endTime: '11:30' });
      expect(dto.id).toBe('new-b');
    });

    it('409 when a full_day request collides with any existing hourly booking', async () => {
      model.find.mockReturnValue({ exec: jest.fn().mockResolvedValue([makeBookingDoc({ startTime: '10:00', endTime: '11:00' })]) });
      await expect(service.create(USER, { ...base, bookingType: 'full_day', startTime: undefined, endTime: undefined })).rejects.toBeInstanceOf(ConflictException);
    });

    it('ignores cancelled bookings when checking conflicts', async () => {
      model.find.mockReturnValue({ exec: jest.fn().mockResolvedValue([]) });
      const dto = await service.create(USER, base);
      expect(model.find).toHaveBeenCalledWith(
        expect.objectContaining({ roomId: base.roomId, date: base.date, status: 'confirmed' }),
      );
      expect(dto.id).toBe('new-b');
    });
  });

  describe('listForUser', () => {
    it('returns only the caller bookings, upcoming-first then past/cancelled', async () => {
      pinNow(service, '2026-06-10T08:00:00');
      const docs = [
        makeBookingDoc({ _id: { toString: () => 'past' }, date: '2026-06-01', startTime: '10:00', endTime: '11:00', status: 'confirmed' }),
        makeBookingDoc({ _id: { toString: () => 'soon' }, date: '2026-06-12', startTime: '09:00', endTime: '10:00', status: 'confirmed' }),
        makeBookingDoc({ _id: { toString: () => 'later' }, date: '2026-06-20', startTime: '09:00', endTime: '10:00', status: 'confirmed' }),
        makeBookingDoc({ _id: { toString: () => 'cxl' }, date: '2026-06-15', startTime: '09:00', endTime: '10:00', status: 'cancelled' }),
      ];
      model.find.mockReturnValue({ exec: jest.fn().mockResolvedValue(docs) });
      const result = await service.listForUser(USER);
      expect(model.find).toHaveBeenCalledWith({ userId: USER._id });
      // upcoming ascending (soon, later), then non-upcoming descending by start key (cxl 06-15, past 06-01)
      expect(result.map((b) => b.id)).toEqual(['soon', 'later', 'cxl', 'past']);
    });
  });

  describe('cancel', () => {
    beforeEach(() => pinNow(service, '2026-06-10T08:00:00'));

    function findByIdReturns(doc: ReturnType<typeof makeBookingDoc> | null) {
      const save = jest.fn().mockImplementation(function (this: Record<string, unknown>) { return Promise.resolve(this); });
      if (doc) Object.assign(doc, { save });
      model.findById.mockReturnValue({ exec: jest.fn().mockResolvedValue(doc) });
      return { save };
    }

    it('cancels a future confirmed booking owned by the caller', async () => {
      const doc = makeBookingDoc({ date: '2026-06-20', startTime: '09:00', endTime: '10:00', status: 'confirmed' });
      const { save } = findByIdReturns(doc);
      const result = await service.cancel(USER, '507f1f77bcf86cd799439011');
      expect(save).toHaveBeenCalled();
      expect(result.status).toBe('cancelled');
    });

    it('404 for an invalid id (no query)', async () => {
      await expect(service.cancel(USER, 'nope')).rejects.toBeInstanceOf(NotFoundException);
      expect(model.findById).not.toHaveBeenCalled();
    });

    it('404 when the booking is missing', async () => {
      findByIdReturns(null);
      await expect(service.cancel(USER, '507f1f77bcf86cd799439011')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('404 when the booking belongs to another user', async () => {
      findByIdReturns(makeBookingDoc({ userId: { toString: () => 'someone-else' }, date: '2026-06-20', status: 'confirmed' }));
      await expect(service.cancel(USER, '507f1f77bcf86cd799439011')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('400 when already cancelled', async () => {
      findByIdReturns(makeBookingDoc({ date: '2026-06-20', status: 'cancelled' }));
      await expect(service.cancel(USER, '507f1f77bcf86cd799439011')).rejects.toBeInstanceOf(BadRequestException);
    });

    it('400 when the booking has already started', async () => {
      findByIdReturns(makeBookingDoc({ date: '2026-06-01', startTime: '10:00', endTime: '11:00', status: 'confirmed' }));
      await expect(service.cancel(USER, '507f1f77bcf86cd799439011')).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});
