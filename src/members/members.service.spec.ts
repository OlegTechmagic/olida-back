import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { MembersService } from './members.service';
import { UsersService } from '../users/users.service';
import { LocationsService } from '../locations/locations.service';
import { MembershipsService } from '../memberships/memberships.service';
import type { UserDocument } from '../users/schemas/user.schema';

const makeUser = (overrides: Partial<UserDocument> = {}): Partial<UserDocument> & { createdAt: Date } => ({
  _id: { toString: () => 'u-1' } as any,
  email: 'alice@example.com',
  firstName: 'Alice',
  lastName: 'Johnson',
  role: 'member',
  isActive: true,
  locationIds: [],
  membershipTypeId: { toString: () => 'mt-1' } as any,
  homeLocationId: { toString: () => 'loc-1' } as any,
  phone: null,
  remoteLockPin: null,
  passwordHash: 'hash',
  passwordResetToken: null,
  passwordResetExpiresAt: null,
  refreshTokenHash: null,
  createdAt: new Date('2026-01-01T00:00:00Z'),
  ...overrides,
} as any);

const makeLocation = (id: string, name: string) => ({ _id: { toString: () => id } as any, name, address: '' } as any);
const makeType = (id: string, name: string, slug: 'virtual' | 'standard' | 'full_day', pin: boolean) =>
  ({ _id: { toString: () => id } as any, name, slug, requiresRemoteLockPin: pin } as any);

describe('MembersService', () => {
  let service: MembersService;
  let users: jest.Mocked<UsersService>;
  let locations: jest.Mocked<LocationsService>;
  let memberships: jest.Mocked<MembershipsService>;
  let consoleLog: jest.SpyInstance;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MembersService,
        {
          provide: UsersService,
          useValue: {
            findByEmail: jest.fn(),
            findById: jest.fn(),
            create: jest.fn(),
            findAll: jest.fn(),
            updateProfile: jest.fn(),
            setStatus: jest.fn(),
          },
        },
        {
          provide: LocationsService,
          useValue: { findById: jest.fn(), listAll: jest.fn().mockResolvedValue([]) },
        },
        {
          provide: MembershipsService,
          useValue: { findById: jest.fn(), listAll: jest.fn().mockResolvedValue([]) },
        },
        {
          provide: ConfigService,
          useValue: { get: jest.fn().mockReturnValue('http://localhost:5173') },
        },
      ],
    }).compile();

    service = module.get(MembersService);
    users = module.get(UsersService);
    locations = module.get(LocationsService);
    memberships = module.get(MembershipsService);
    consoleLog = jest.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleLog.mockRestore();
  });

  describe('createMember', () => {
    const dto = {
      firstName: 'Alice',
      lastName: 'Johnson',
      email: 'alice@example.com',
      phone: '+1 555-0100',
      membershipTypeId: 'mt-1',
      homeLocationId: 'loc-1',
    };

    it('creates a member and generates a remoteLockPin for Standard membership', async () => {
      users.findByEmail.mockResolvedValue(null);
      memberships.findById.mockResolvedValue(makeType('mt-1', 'Standard', 'standard', true));
      locations.findById.mockResolvedValue(makeLocation('loc-1', 'Olida HQ'));
      users.create.mockResolvedValue(makeUser({ remoteLockPin: 'pin-uuid' }) as UserDocument);

      const result = await service.createMember(dto, makeUser({ role: 'super_admin' }) as UserDocument);

      expect(users.create).toHaveBeenCalledWith(expect.objectContaining({
        firstName: 'Alice',
        lastName: 'Johnson',
        email: 'alice@example.com',
        phone: '+1 555-0100',
        membershipTypeId: 'mt-1',
        homeLocationId: 'loc-1',
        role: 'member',
        remoteLockPin: expect.any(String),
        passwordResetToken: expect.any(String),
      }));
      expect(consoleLog).toHaveBeenCalledWith(expect.stringContaining('[MEMBER INVITE]'));
      expect(result.email).toBe('alice@example.com');
    });

    it('does not generate a remoteLockPin for Virtual membership', async () => {
      users.findByEmail.mockResolvedValue(null);
      memberships.findById.mockResolvedValue(makeType('mt-1', 'Virtual', 'virtual', false));
      locations.findById.mockResolvedValue(makeLocation('loc-1', 'Olida HQ'));
      users.create.mockResolvedValue(makeUser() as UserDocument);

      await service.createMember(dto, makeUser({ role: 'super_admin' }) as UserDocument);

      expect(users.create).toHaveBeenCalledWith(expect.objectContaining({ remoteLockPin: null }));
    });

    it('rejects 409 when email already exists', async () => {
      users.findByEmail.mockResolvedValue(makeUser() as UserDocument);
      await expect(service.createMember(dto, makeUser({ role: 'super_admin' }) as UserDocument))
        .rejects.toBeInstanceOf(ConflictException);
    });

    it('rejects 400 when membership type not found', async () => {
      users.findByEmail.mockResolvedValue(null);
      memberships.findById.mockResolvedValue(null);
      await expect(service.createMember(dto, makeUser({ role: 'super_admin' }) as UserDocument))
        .rejects.toThrow('Invalid membership type');
    });

    it('rejects 400 when location not found', async () => {
      users.findByEmail.mockResolvedValue(null);
      memberships.findById.mockResolvedValue(makeType('mt-1', 'Virtual', 'virtual', false));
      locations.findById.mockResolvedValue(null);
      await expect(service.createMember(dto, makeUser({ role: 'super_admin' }) as UserDocument))
        .rejects.toThrow('Invalid location');
    });

    it('rejects 403 when region_admin assigns a location outside their scope', async () => {
      users.findByEmail.mockResolvedValue(null);
      memberships.findById.mockResolvedValue(makeType('mt-1', 'Virtual', 'virtual', false));
      locations.findById.mockResolvedValue(makeLocation('loc-1', 'Olida HQ'));
      const admin = makeUser({
        role: 'region_admin',
        locationIds: [{ toString: () => 'loc-2' } as any],
      }) as UserDocument;
      await expect(service.createMember(dto, admin)).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('listMembers', () => {
    it('applies region scope for region_admin', async () => {
      users.findAll.mockResolvedValue([] as UserDocument[]);
      const admin = makeUser({
        role: 'region_admin',
        locationIds: [{ toString: () => 'loc-1' } as any, { toString: () => 'loc-2' } as any],
      }) as UserDocument;
      await service.listMembers({}, admin);
      expect(users.findAll).toHaveBeenCalledWith({ scopedLocationIds: ['loc-1', 'loc-2'] });
    });

    it('does not scope for super_admin', async () => {
      users.findAll.mockResolvedValue([] as UserDocument[]);
      const admin = makeUser({ role: 'super_admin' }) as UserDocument;
      await service.listMembers({ search: 'ali' }, admin);
      expect(users.findAll).toHaveBeenCalledWith({ search: 'ali' });
    });
  });

  describe('updateMember', () => {
    it('rejects when member does not exist', async () => {
      users.findById.mockResolvedValue(null);
      await expect(
        service.updateMember('u-1', { firstName: 'X' }, makeUser({ role: 'super_admin' }) as UserDocument),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('rejects 409 if email changes to an existing one', async () => {
      users.findById.mockResolvedValue(makeUser() as UserDocument);
      users.findByEmail.mockResolvedValue(makeUser({ _id: { toString: () => 'other' } as any }) as UserDocument);
      await expect(
        service.updateMember('u-1', { email: 'taken@example.com' }, makeUser({ role: 'super_admin' }) as UserDocument),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('clears remoteLockPin when switching from Standard to Virtual', async () => {
      users.findById.mockResolvedValue(makeUser({ remoteLockPin: 'old-pin' }) as UserDocument);
      memberships.findById.mockResolvedValue(makeType('mt-2', 'Virtual', 'virtual', false));
      locations.findById.mockResolvedValue(makeLocation('loc-1', 'Olida HQ'));
      users.updateProfile.mockResolvedValue(makeUser({ remoteLockPin: null }) as UserDocument);

      await service.updateMember(
        'u-1',
        { membershipTypeId: 'mt-2' },
        makeUser({ role: 'super_admin' }) as UserDocument,
      );

      expect(users.updateProfile).toHaveBeenCalledWith('u-1', expect.objectContaining({ remoteLockPin: null }));
    });
  });

  describe('setMemberStatus', () => {
    it('rejects 400 when admin tries to deactivate self', async () => {
      const admin = makeUser({ _id: { toString: () => 'admin-1' } as any, role: 'super_admin' }) as UserDocument;
      await expect(service.setMemberStatus('admin-1', false, admin))
        .rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('toDto', () => {
    it('excludes sensitive fields', async () => {
      users.findAll.mockResolvedValue([makeUser({ remoteLockPin: 'secret' }) as UserDocument]);
      memberships.listAll.mockResolvedValue([makeType('mt-1', 'Virtual', 'virtual', false)]);
      locations.listAll.mockResolvedValue([makeLocation('loc-1', 'Olida HQ')]);
      const result = await service.listMembers({}, makeUser({ role: 'super_admin' }) as UserDocument);
      const dto = result[0];
      expect(dto).not.toHaveProperty('passwordHash');
      expect(dto).not.toHaveProperty('passwordResetToken');
      expect(dto).not.toHaveProperty('refreshTokenHash');
      expect(dto).not.toHaveProperty('remoteLockPin');
    });
  });
});
