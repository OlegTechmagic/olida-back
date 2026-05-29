import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { ConfigService } from '@nestjs/config';
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { MongoServerError } from 'mongodb';
import * as fs from 'fs/promises';
import { LocationsService } from './locations.service';
import { UsersService } from '../users/users.service';
import { RoomsService } from '../rooms/rooms.service';
import type { UserDocument } from '../users/schemas/user.schema';

jest.mock('fs/promises');

const superAdmin = { _id: { toString: () => 'a-1' }, role: 'super_admin', locationIds: [] } as unknown as UserDocument;
const regionAdmin = (ids: string[]) =>
  ({ _id: { toString: () => 'a-2' }, role: 'region_admin', locationIds: ids.map((id) => ({ toString: () => id })) } as unknown as UserDocument);

const makeLoc = (overrides: Record<string, unknown> = {}) => ({
  _id: { toString: () => 'loc-1' },
  name: 'Olida HQ',
  address: '',
  contactPhone: null,
  contactEmail: null,
  operatingHours: Array.from({ length: 7 }, () => ({ open: null, close: null })),
  amenities: [],
  photoFilenames: [],
  isVisible: true,
  createdAt: new Date('2026-01-01T00:00:00Z'),
  save: jest.fn().mockResolvedValue(undefined),
  ...overrides,
});

describe('LocationsService', () => {
  let service: LocationsService;
  let model: any;
  let users: jest.Mocked<Pick<UsersService, 'findActiveMembersByLocation'>>;
  let rooms: jest.Mocked<Pick<RoomsService, 'countsByLocation' | 'findByLocationId' | 'deleteByLocation'>>;

  beforeEach(async () => {
    jest.clearAllMocks();
    // Automocked fs/promises returns undefined by default; make each fn resolve
    // so the production `.catch()` chains operate on a Promise (env: automock
    // does not produce promise-returning mocks). Behavior-preserving for assertions.
    (fs.unlink as jest.Mock).mockResolvedValue(undefined);
    (fs.rm as jest.Mock).mockResolvedValue(undefined);
    (fs.mkdir as jest.Mock).mockResolvedValue(undefined);
    (fs.rename as jest.Mock).mockResolvedValue(undefined);
    model = {
      find: jest.fn(),
      findById: jest.fn(),
      findOne: jest.fn(),
      create: jest.fn(),
      findByIdAndUpdate: jest.fn(),
      deleteOne: jest.fn(),
    };
    const moduleRef: TestingModule = await Test.createTestingModule({
      providers: [
        LocationsService,
        { provide: getModelToken('Location'), useValue: model },
        { provide: ConfigService, useValue: { get: jest.fn((k: string) => (k === 'publicFilesBase' ? 'http://files.test' : 'uploads')) } },
        { provide: UsersService, useValue: { findActiveMembersByLocation: jest.fn().mockResolvedValue([]) } },
        { provide: RoomsService, useValue: { countsByLocation: jest.fn().mockResolvedValue(new Map([['loc-1', 0]])), findByLocationId: jest.fn().mockResolvedValue([]), deleteByLocation: jest.fn().mockResolvedValue(undefined) } },
      ],
    }).compile();
    service = moduleRef.get(LocationsService);
    users = moduleRef.get(UsersService);
    rooms = moduleRef.get(RoomsService);
  });

  describe('listForUser', () => {
    it('returns all for super_admin and attaches room counts', async () => {
      model.find.mockReturnValue({ sort: () => ({ exec: jest.fn().mockResolvedValue([makeLoc()]) }) });
      rooms.countsByLocation.mockResolvedValue(new Map([['loc-1', 2]]));
      const result = await service.listForUser(superAdmin);
      expect(model.find).toHaveBeenCalledWith({});
      expect(result[0].roomCount).toBe(2);
    });

    it('scopes to locationIds for region_admin', async () => {
      model.find.mockReturnValue({ sort: () => ({ exec: jest.fn().mockResolvedValue([]) }) });
      await service.listForUser(regionAdmin(['loc-9']));
      expect(model.find).toHaveBeenCalledWith({ _id: { $in: ['loc-9'] } });
    });
  });

  describe('toDto (via getForUser)', () => {
    it('builds photo URLs from publicFilesBase', async () => {
      model.findById.mockReturnValue({ exec: jest.fn().mockResolvedValue(makeLoc({ photoFilenames: ['x.jpg'] })) });
      const dto = await service.getForUser('loc-1', superAdmin, false);
      expect(dto.photos[0].url).toBe('http://files.test/uploads/locations/loc-1/x.jpg');
      expect(dto.rooms).toBeUndefined();
    });

    it('includes rooms when requested', async () => {
      model.findById.mockReturnValue({ exec: jest.fn().mockResolvedValue(makeLoc()) });
      rooms.findByLocationId.mockResolvedValue([{ id: 'r-1' } as any]);
      const dto = await service.getForUser('loc-1', superAdmin, true);
      expect(dto.rooms).toHaveLength(1);
    });
  });

  describe('create', () => {
    it('maps duplicate name to 409', async () => {
      const dup = new MongoServerError({ message: 'dup' });
      (dup as any).code = 11000;
      model.create.mockRejectedValue(dup);
      await expect(service.create({ name: 'Olida HQ' } as any)).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('update', () => {
    it('403 when region_admin edits a location outside scope', async () => {
      model.findById.mockReturnValue({ exec: jest.fn().mockResolvedValue(makeLoc()) });
      await expect(service.update('loc-1', { name: 'X' }, regionAdmin(['loc-2']))).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('remove', () => {
    it('409 when active members reference the location', async () => {
      model.findById.mockReturnValue({ exec: jest.fn().mockResolvedValue(makeLoc()) });
      users.findActiveMembersByLocation.mockResolvedValue([{ email: 'a@x.com' } as any, { email: 'b@x.com' } as any]);
      await expect(service.remove('loc-1')).rejects.toBeInstanceOf(ConflictException);
      expect(rooms.deleteByLocation).not.toHaveBeenCalled();
    });

    it('cascades rooms + photo dir then deletes the location', async () => {
      model.findById.mockReturnValue({ exec: jest.fn().mockResolvedValue(makeLoc()) });
      model.deleteOne.mockReturnValue({ exec: jest.fn().mockResolvedValue({ deletedCount: 1 }) });
      await service.remove('loc-1');
      expect(rooms.deleteByLocation).toHaveBeenCalledWith('loc-1');
      expect(fs.rm).toHaveBeenCalled();
      expect(model.deleteOne).toHaveBeenCalledWith({ _id: 'loc-1' });
    });
  });

  describe('addPhotos', () => {
    const okFile = () => ({ path: '/tmp/a', mimetype: 'image/png', size: 100 });

    it('rejects unsupported mime and cleans up tmp', async () => {
      model.findById.mockReturnValue({ exec: jest.fn().mockResolvedValue(makeLoc()) });
      await expect(
        service.addPhotos('loc-1', [{ path: '/tmp/a', mimetype: 'application/pdf', size: 100 }], superAdmin),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(fs.unlink).toHaveBeenCalledWith('/tmp/a');
    });

    it('rejects files over 5 MB', async () => {
      model.findById.mockReturnValue({ exec: jest.fn().mockResolvedValue(makeLoc()) });
      await expect(
        service.addPhotos('loc-1', [{ path: '/tmp/a', mimetype: 'image/png', size: 6 * 1024 * 1024 }], superAdmin),
      ).rejects.toThrow('Photo exceeds 5 MB');
    });

    it('rejects when exceeding 20 total', async () => {
      model.findById.mockReturnValue({ exec: jest.fn().mockResolvedValue(makeLoc({ photoFilenames: Array.from({ length: 20 }, (_, i) => `${i}.jpg`) })) });
      await expect(service.addPhotos('loc-1', [okFile()], superAdmin)).rejects.toThrow('Maximum 20 photos per location');
    });

    it('moves files and appends filenames on success', async () => {
      const loc = makeLoc();
      model.findById.mockReturnValue({ exec: jest.fn().mockResolvedValue(loc) });
      const dto = await service.addPhotos('loc-1', [okFile()], superAdmin);
      expect(fs.mkdir).toHaveBeenCalled();
      expect(fs.rename).toHaveBeenCalled();
      expect(loc.photoFilenames).toHaveLength(1);
      expect(dto.photos).toHaveLength(1);
    });
  });

  describe('removePhoto', () => {
    it('404 when filename not on the location', async () => {
      model.findById.mockReturnValue({ exec: jest.fn().mockResolvedValue(makeLoc()) });
      await expect(service.removePhoto('loc-1', 'missing.jpg', superAdmin)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('unlinks and pulls the filename', async () => {
      const loc = makeLoc({ photoFilenames: ['keep.jpg', 'drop.jpg'] });
      model.findById.mockReturnValue({ exec: jest.fn().mockResolvedValue(loc) });
      await service.removePhoto('loc-1', 'drop.jpg', superAdmin);
      expect(fs.unlink).toHaveBeenCalled();
      expect(loc.photoFilenames).toEqual(['keep.jpg']);
    });
  });

  describe('listVisible', () => {
    it('queries only visible locations sorted by name', async () => {
      const exec = jest.fn().mockResolvedValue([]);
      const sort = jest.fn().mockReturnValue({ exec });
      model.find.mockReturnValue({ sort });
      await service.listVisible();
      expect(model.find).toHaveBeenCalledWith({ isVisible: true });
      expect(sort).toHaveBeenCalledWith({ name: 1 });
    });
  });

  describe('findVisibleById', () => {
    it('queries by id AND isVisible', async () => {
      const exec = jest.fn().mockResolvedValue(null);
      model.findOne.mockReturnValue({ exec });
      await service.findVisibleById('loc-1');
      expect(model.findOne).toHaveBeenCalledWith({ _id: 'loc-1', isVisible: true });
    });
  });

  describe('assertManageable', () => {
    it('404 when missing', async () => {
      model.findById.mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });
      await expect(service.assertManageable(superAdmin, 'loc-1')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('403 when region_admin out of scope', async () => {
      model.findById.mockReturnValue({ exec: jest.fn().mockResolvedValue(makeLoc()) });
      await expect(service.assertManageable(regionAdmin(['loc-2']), 'loc-1')).rejects.toBeInstanceOf(ForbiddenException);
    });
  });
});
