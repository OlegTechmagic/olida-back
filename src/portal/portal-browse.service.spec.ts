import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PortalBrowseService } from './portal-browse.service';
import { LocationsService } from '../locations/locations.service';
import { RoomsService } from '../rooms/rooms.service';

const makeLoc = (overrides: Record<string, unknown> = {}) => ({
  _id: { toString: () => 'loc-1' },
  name: 'Olida HQ',
  address: '100 Market St',
  contactPhone: '+1 555-0100',
  contactEmail: 'hq@olida.example',
  operatingHours: Array.from({ length: 7 }, () => ({ open: null, close: null })),
  amenities: ['wifi', 'coffee'],
  photoFilenames: ['a.jpg'],
  isVisible: true,
  ...overrides,
}) as any;

const room = { id: 'r-1', locationId: 'loc-1', name: 'Studio A', description: '', type: 'window', hourlyRate: 40, dailyRate: 280, isVisible: true, isFullDayAvailable: false, createdAt: '2026-01-01T00:00:00.000Z' };

describe('PortalBrowseService', () => {
  let service: PortalBrowseService;
  let locations: jest.Mocked<Pick<LocationsService, 'listVisible' | 'findVisibleById'>>;
  let rooms: jest.Mocked<Pick<RoomsService, 'countsVisibleByLocation' | 'findVisibleByLocationId'>>;

  beforeEach(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({
      providers: [
        PortalBrowseService,
        { provide: LocationsService, useValue: { listVisible: jest.fn().mockResolvedValue([makeLoc()]), findVisibleById: jest.fn() } },
        { provide: RoomsService, useValue: { countsVisibleByLocation: jest.fn().mockResolvedValue(new Map([['loc-1', 1]])), findVisibleByLocationId: jest.fn().mockResolvedValue([room]) } },
        { provide: ConfigService, useValue: { get: jest.fn().mockReturnValue('http://files.test') } },
      ],
    }).compile();
    service = moduleRef.get(PortalBrowseService);
    locations = moduleRef.get(LocationsService);
    rooms = moduleRef.get(RoomsService);
  });

  describe('listLocations', () => {
    it('maps visible locations with visible-room counts and photo URLs', async () => {
      const list = await service.listLocations();
      expect(list[0]).toEqual({
        id: 'loc-1',
        name: 'Olida HQ',
        address: '100 Market St',
        amenities: ['wifi', 'coffee'],
        photos: [{ filename: 'a.jpg', url: 'http://files.test/uploads/locations/loc-1/a.jpg' }],
        roomCount: 1,
      });
      expect(rooms.countsVisibleByLocation).toHaveBeenCalledWith(['loc-1']);
    });

    it('returns [] when there are no visible locations', async () => {
      locations.listVisible.mockResolvedValue([]);
      const list = await service.listLocations();
      expect(list).toEqual([]);
      expect(rooms.countsVisibleByLocation).toHaveBeenCalledWith([]);
    });
  });

  describe('getLocation', () => {
    it('404 when the location is missing or hidden', async () => {
      locations.findVisibleById.mockResolvedValue(null);
      await expect(service.getLocation('loc-1')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('returns detail with visible rooms (no isVisible field)', async () => {
      locations.findVisibleById.mockResolvedValue(makeLoc());
      const dto = await service.getLocation('loc-1');
      expect(dto.contactEmail).toBe('hq@olida.example');
      expect(dto.photos[0].url).toBe('http://files.test/uploads/locations/loc-1/a.jpg');
      expect(dto.rooms).toEqual([
        { id: 'r-1', name: 'Studio A', description: '', type: 'window', hourlyRate: 40, dailyRate: 280, isFullDayAvailable: false },
      ]);
      expect(dto.rooms[0]).not.toHaveProperty('isVisible');
      expect(rooms.findVisibleByLocationId).toHaveBeenCalledWith('loc-1');
    });
  });
});
