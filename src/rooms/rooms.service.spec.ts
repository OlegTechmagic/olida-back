import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { MongoServerError } from 'mongodb';
import { RoomsService } from './rooms.service';
import { LocationsService } from '../locations/locations.service';
import type { UserDocument } from '../users/schemas/user.schema';

const superAdmin = { _id: { toString: () => 'a-1' }, role: 'super_admin', locationIds: [] } as unknown as UserDocument;

const makeRoom = (overrides: Record<string, unknown> = {}) => ({
  _id: { toString: () => 'r-1' },
  locationId: { toString: () => 'loc-1' },
  name: 'Studio A',
  description: '',
  type: 'window',
  hourlyRate: 40,
  dailyRate: 280,
  isVisible: true,
  isFullDayAvailable: false,
  createdAt: new Date('2026-01-01T00:00:00Z'),
  ...overrides,
});

describe('RoomsService', () => {
  let service: RoomsService;
  let model: any;
  let locations: jest.Mocked<Pick<LocationsService, 'assertManageable'>>;

  beforeEach(async () => {
    model = {
      find: jest.fn(),
      findOne: jest.fn(),
      findById: jest.fn(),
      create: jest.fn(),
      findByIdAndUpdate: jest.fn(),
      deleteOne: jest.fn(),
      deleteMany: jest.fn(),
      aggregate: jest.fn(),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RoomsService,
        { provide: getModelToken('Room'), useValue: model },
        { provide: LocationsService, useValue: { assertManageable: jest.fn() } },
      ],
    }).compile();
    service = module.get(RoomsService);
    locations = module.get(LocationsService);
  });

  describe('create', () => {
    it('asserts location is manageable then creates', async () => {
      model.create.mockResolvedValue(makeRoom());
      const result = await service.create('loc-1', { name: 'Studio A', type: 'window', hourlyRate: 40, dailyRate: 280 } as any, superAdmin);
      expect(locations.assertManageable).toHaveBeenCalledWith(superAdmin, 'loc-1');
      expect(result.name).toBe('Studio A');
    });

    it('maps duplicate-key into 409', async () => {
      const dup = new MongoServerError({ message: 'dup' });
      (dup as any).code = 11000;
      model.create.mockRejectedValue(dup);
      await expect(
        service.create('loc-1', { name: 'Studio A', type: 'window', hourlyRate: 40, dailyRate: 280 } as any, superAdmin),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('propagates ForbiddenException from scope check', async () => {
      locations.assertManageable.mockRejectedValue(new ForbiddenException());
      await expect(
        service.create('loc-1', { name: 'X', type: 'window', hourlyRate: 1, dailyRate: 1 } as any, superAdmin),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('update', () => {
    it('404 when room missing', async () => {
      model.findById.mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });
      await expect(service.update('r-1', { name: 'New' }, superAdmin)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('asserts the parent location is manageable', async () => {
      model.findById.mockReturnValue({ exec: jest.fn().mockResolvedValue(makeRoom()) });
      model.findByIdAndUpdate.mockReturnValue({ exec: jest.fn().mockResolvedValue(makeRoom({ name: 'New' })) });
      await service.update('r-1', { name: 'New' }, superAdmin);
      expect(locations.assertManageable).toHaveBeenCalledWith(superAdmin, 'loc-1');
    });
  });

  describe('remove', () => {
    it('404 when room missing', async () => {
      model.findById.mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });
      await expect(service.remove('r-1', superAdmin)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('deletes after scope check', async () => {
      model.findById.mockReturnValue({ exec: jest.fn().mockResolvedValue(makeRoom()) });
      model.deleteOne.mockReturnValue({ exec: jest.fn().mockResolvedValue({ deletedCount: 1 }) });
      await service.remove('r-1', superAdmin);
      expect(locations.assertManageable).toHaveBeenCalledWith(superAdmin, 'loc-1');
      expect(model.deleteOne).toHaveBeenCalledWith({ _id: 'r-1' });
    });
  });

  describe('countsByLocation', () => {
    it('returns zero-filled map merged with aggregate counts', async () => {
      model.aggregate.mockResolvedValue([{ _id: { toString: () => 'loc-1' }, count: 3 }]);
      const map = await service.countsByLocation(['loc-1', 'loc-2']);
      expect(map.get('loc-1')).toBe(3);
      expect(map.get('loc-2')).toBe(0);
    });

    it('short-circuits on empty input', async () => {
      const map = await service.countsByLocation([]);
      expect(map.size).toBe(0);
      expect(model.aggregate).not.toHaveBeenCalled();
    });
  });

  describe('findVisibleByLocationId', () => {
    it('returns only visible rooms for the location', async () => {
      const sortMock = jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue([makeRoom()]) });
      model.find.mockReturnValue({ sort: sortMock });
      const result = await service.findVisibleByLocationId('loc-1');
      expect(model.find).toHaveBeenCalledWith({ locationId: 'loc-1', isVisible: true });
      expect(sortMock).toHaveBeenCalledWith({ createdAt: 1 });
      expect(result[0].id).toBe('r-1');
    });
  });

  describe('findVisibleById', () => {
    it('returns the dto when a visible room is found', async () => {
      model.findOne.mockReturnValue({ exec: jest.fn().mockResolvedValue(makeRoom()) });
      const result = await service.findVisibleById('507f1f77bcf86cd799439011');
      expect(model.findOne).toHaveBeenCalledWith({ _id: '507f1f77bcf86cd799439011', isVisible: true });
      expect(result?.id).toBe('r-1');
    });

    it('returns null when no visible room matches', async () => {
      model.findOne.mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });
      const result = await service.findVisibleById('507f1f77bcf86cd799439011');
      expect(result).toBeNull();
    });

    it('returns null without querying for an invalid id', async () => {
      const result = await service.findVisibleById('not-an-id');
      expect(result).toBeNull();
      expect(model.findOne).not.toHaveBeenCalled();
    });
  });

  describe('countsVisibleByLocation', () => {
    it('zero-fills and merges visible-room aggregate counts', async () => {
      model.aggregate.mockResolvedValue([{ _id: { toString: () => 'loc-1' }, count: 2 }]);
      const map = await service.countsVisibleByLocation(['loc-1', 'loc-2']);
      expect(map.get('loc-1')).toBe(2);
      expect(map.get('loc-2')).toBe(0);
      expect(model.aggregate).toHaveBeenCalledWith(
        expect.arrayContaining([{ $match: expect.objectContaining({ isVisible: true }) }]),
      );
    });

    it('short-circuits on empty input', async () => {
      const map = await service.countsVisibleByLocation([]);
      expect(map.size).toBe(0);
      expect(model.aggregate).not.toHaveBeenCalled();
    });
  });
});
