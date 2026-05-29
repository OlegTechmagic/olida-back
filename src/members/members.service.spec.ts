import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { MembersService } from './members.service';
import { UsersService } from '../users/users.service';
import { LocationsService } from '../locations/locations.service';
import { MembershipPlansService } from '../membership-plans/membership-plans.service';
import type { UserDocument } from '../users/schemas/user.schema';

const makeUser = (overrides: Partial<UserDocument> = {}): Partial<UserDocument> & { createdAt: Date } => ({
  _id: { toString: () => 'u-1' } as any,
  email: 'alice@example.com',
  firstName: 'Alice',
  lastName: 'Johnson',
  role: 'member',
  isActive: true,
  locationIds: [],
  membershipPlanId: { toString: () => 'p-1' } as any,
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
const makePlanInfo = (over: Partial<{ id: string; name: string; baseType: 'virtual' | 'standard' | 'full_day'; status: 'active' | 'inactive'; requiresRemoteLockPin: boolean }> = {}) => ({
  id: 'p-1', name: 'Standard', baseType: 'standard' as const, status: 'active' as const, requiresRemoteLockPin: true, ...over,
});

describe('MembersService', () => {
  let service: MembersService;
  let users: jest.Mocked<UsersService>;
  let locations: jest.Mocked<LocationsService>;
  let plans: jest.Mocked<Pick<MembershipPlansService, 'findForMember' | 'list'>>;
  let consoleLog: jest.SpyInstance;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MembersService,
        { provide: UsersService, useValue: { findByEmail: jest.fn(), findById: jest.fn(), create: jest.fn(), findAll: jest.fn(), updateProfile: jest.fn(), setStatus: jest.fn() } },
        { provide: LocationsService, useValue: { findById: jest.fn(), listAll: jest.fn().mockResolvedValue([]) } },
        { provide: MembershipPlansService, useValue: { findForMember: jest.fn(), list: jest.fn().mockResolvedValue([]) } },
        { provide: ConfigService, useValue: { get: jest.fn().mockReturnValue('http://localhost:5173') } },
      ],
    }).compile();

    service = module.get(MembersService);
    users = module.get(UsersService);
    locations = module.get(LocationsService);
    plans = module.get(MembershipPlansService);
    consoleLog = jest.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => consoleLog.mockRestore());

  describe('createMember', () => {
    const dto = { firstName: 'Alice', lastName: 'Johnson', email: 'alice@example.com', phone: '+1 555-0100', membershipPlanId: 'p-1', homeLocationId: 'loc-1' };

    it('creates a member and generates a remoteLockPin when the plan template requires it', async () => {
      users.findByEmail.mockResolvedValue(null);
      plans.findForMember.mockResolvedValue(makePlanInfo({ requiresRemoteLockPin: true }));
      locations.findById.mockResolvedValue(makeLocation('loc-1', 'Olida HQ'));
      users.create.mockResolvedValue(makeUser({ remoteLockPin: 'pin-uuid' }) as UserDocument);

      const result = await service.createMember(dto as any, makeUser({ role: 'super_admin' }) as UserDocument);

      expect(users.create).toHaveBeenCalledWith(expect.objectContaining({ membershipPlanId: 'p-1', remoteLockPin: expect.any(String) }));
      expect(result.membershipPlan).toEqual({ id: 'p-1', name: 'Standard', baseType: 'standard' });
    });

    it('rejects 409 when email already exists', async () => {
      users.findByEmail.mockResolvedValue(makeUser() as UserDocument);
      await expect(service.createMember(dto as any, makeUser({ role: 'super_admin' }) as UserDocument)).rejects.toBeInstanceOf(ConflictException);
    });

    it('rejects 400 when the plan does not exist', async () => {
      users.findByEmail.mockResolvedValue(null);
      plans.findForMember.mockResolvedValue(null);
      await expect(service.createMember(dto as any, makeUser({ role: 'super_admin' }) as UserDocument)).rejects.toThrow('Invalid membership plan');
    });

    it('rejects 400 when assigning an inactive plan', async () => {
      users.findByEmail.mockResolvedValue(null);
      plans.findForMember.mockResolvedValue(makePlanInfo({ status: 'inactive' }));
      await expect(service.createMember(dto as any, makeUser({ role: 'super_admin' }) as UserDocument)).rejects.toThrow('Membership plan is not active');
    });

    it('rejects 403 when region_admin assigns a location outside their scope', async () => {
      users.findByEmail.mockResolvedValue(null);
      plans.findForMember.mockResolvedValue(makePlanInfo({ requiresRemoteLockPin: false }));
      locations.findById.mockResolvedValue(makeLocation('loc-1', 'Olida HQ'));
      const admin = makeUser({ role: 'region_admin', locationIds: [{ toString: () => 'loc-2' } as any] }) as UserDocument;
      await expect(service.createMember(dto as any, admin)).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('listMembers', () => {
    it('applies region scope for region_admin', async () => {
      users.findAll.mockResolvedValue([] as UserDocument[]);
      const admin = makeUser({ role: 'region_admin', locationIds: [{ toString: () => 'loc-1' } as any] }) as UserDocument;
      await service.listMembers({}, admin);
      expect(users.findAll).toHaveBeenCalledWith({ scopedLocationIds: ['loc-1'] });
    });
  });

  describe('updateMember', () => {
    it('rejects when member does not exist', async () => {
      users.findById.mockResolvedValue(null);
      await expect(service.updateMember('u-1', { firstName: 'X' } as any, makeUser({ role: 'super_admin' }) as UserDocument)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('rejects 400 when reassigning to an inactive plan', async () => {
      users.findById.mockResolvedValue(makeUser({ membershipPlanId: { toString: () => 'p-1' } as any }) as UserDocument);
      plans.findForMember.mockResolvedValue(makePlanInfo({ id: 'p-2', status: 'inactive' }));
      await expect(service.updateMember('u-1', { membershipPlanId: 'p-2' } as any, makeUser({ role: 'super_admin' }) as UserDocument)).rejects.toThrow('Membership plan is not active');
    });

    it('clears remoteLockPin when switching to a plan whose template does not require it', async () => {
      users.findById.mockResolvedValue(makeUser({ remoteLockPin: 'old-pin' }) as UserDocument);
      plans.findForMember.mockResolvedValue(makePlanInfo({ id: 'p-2', baseType: 'virtual', requiresRemoteLockPin: false }));
      users.updateProfile.mockResolvedValue(makeUser({ remoteLockPin: null, membershipPlanId: { toString: () => 'p-2' } as any }) as UserDocument);
      await service.updateMember('u-1', { membershipPlanId: 'p-2' } as any, makeUser({ role: 'super_admin' }) as UserDocument);
      expect(users.updateProfile).toHaveBeenCalledWith('u-1', expect.objectContaining({ remoteLockPin: null }));
    });
  });

  describe('setMemberStatus', () => {
    it('rejects 400 when admin tries to deactivate self', async () => {
      const admin = makeUser({ _id: { toString: () => 'admin-1' } as any, role: 'super_admin' }) as UserDocument;
      await expect(service.setMemberStatus('admin-1', false, admin)).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('toDto', () => {
    it('excludes sensitive fields and exposes membershipPlan', async () => {
      users.findAll.mockResolvedValue([makeUser({ remoteLockPin: 'secret' }) as UserDocument]);
      plans.list.mockResolvedValue([{ id: 'p-1', name: 'Standard', template: { id: 't-1', name: 'Standard', baseType: 'standard' }, price: 120, billingInterval: 'monthly', credits: 8, description: '', status: 'active', memberCount: 1, createdAt: '2026-01-01T00:00:00.000Z' }] as any);
      locations.listAll.mockResolvedValue([makeLocation('loc-1', 'Olida HQ')]);
      const result = await service.listMembers({}, makeUser({ role: 'super_admin' }) as UserDocument);
      const dto = result[0];
      expect(dto).not.toHaveProperty('passwordHash');
      expect(dto).not.toHaveProperty('remoteLockPin');
      expect(dto.membershipPlan).toEqual({ id: 'p-1', name: 'Standard', baseType: 'standard' });
    });
  });
});
