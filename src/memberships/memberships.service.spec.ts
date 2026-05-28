import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { MembershipsService } from './memberships.service';
import { MembershipType, MembershipTypeDocument } from './schemas/membership-type.schema';

const makeType = (overrides: Partial<MembershipTypeDocument> = {}): Partial<MembershipTypeDocument> => ({
  _id: 'mt-1' as any,
  name: 'Virtual',
  slug: 'virtual',
  requiresRemoteLockPin: false,
  ...overrides,
});

describe('MembershipsService', () => {
  let service: MembershipsService;
  let findMock: jest.Mock;
  let findByIdMock: jest.Mock;

  beforeEach(async () => {
    findMock = jest.fn();
    findByIdMock = jest.fn();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MembershipsService,
        {
          provide: getModelToken(MembershipType.name),
          useValue: { find: findMock, findById: findByIdMock },
        },
      ],
    }).compile();
    service = module.get(MembershipsService);
  });

  describe('listAll', () => {
    it('returns all membership types sorted by name', async () => {
      const types = [makeType(), makeType({ name: 'Standard', slug: 'standard', requiresRemoteLockPin: true })];
      findMock.mockReturnValue({ sort: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(types) }) });
      const result = await service.listAll();
      expect(result).toEqual(types);
    });
  });

  describe('findById', () => {
    it('returns the membership type', async () => {
      const t = makeType();
      findByIdMock.mockReturnValue({ exec: jest.fn().mockResolvedValue(t) });
      const result = await service.findById('mt-1');
      expect(result).toEqual(t);
    });
  });
});
