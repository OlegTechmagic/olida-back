import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { LocationsService } from './locations.service';
import { Location, LocationDocument } from './schemas/location.schema';

const makeLoc = (overrides: Partial<LocationDocument> = {}): Partial<LocationDocument> => ({
  _id: 'loc-1' as any,
  name: 'Olida HQ',
  address: '',
  ...overrides,
});

describe('LocationsService', () => {
  let service: LocationsService;
  let findMock: jest.Mock;
  let findByIdMock: jest.Mock;

  beforeEach(async () => {
    findMock = jest.fn();
    findByIdMock = jest.fn();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LocationsService,
        {
          provide: getModelToken(Location.name),
          useValue: { find: findMock, findById: findByIdMock },
        },
      ],
    }).compile();
    service = module.get(LocationsService);
  });

  describe('listAll', () => {
    it('returns all locations sorted by name', async () => {
      const locs = [makeLoc({ name: 'Branch 2' }), makeLoc({ name: 'Olida HQ' })];
      findMock.mockReturnValue({ sort: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(locs) }) });
      const result = await service.listAll();
      expect(result).toEqual(locs);
    });
  });

  describe('findById', () => {
    it('returns the location', async () => {
      const loc = makeLoc();
      findByIdMock.mockReturnValue({ exec: jest.fn().mockResolvedValue(loc) });
      const result = await service.findById('loc-1');
      expect(result).toEqual(loc);
    });
  });
});
