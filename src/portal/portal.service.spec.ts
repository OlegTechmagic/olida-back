import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { PortalService } from './portal.service';
import { UsersService } from '../users/users.service';
import { MembershipPlansService } from '../membership-plans/membership-plans.service';
import { LocationsService } from '../locations/locations.service';
import type { UserDocument } from '../users/schemas/user.schema';

const makeUser = (overrides: Record<string, unknown> = {}) => ({
  _id: { toString: () => 'u-1' },
  firstName: 'Alice',
  lastName: 'Johnson',
  email: 'alice@example.com',
  phone: '+1 555-0100',
  membershipPlanId: { toString: () => 'p-1' },
  homeLocationId: { toString: () => 'loc-1' },
  createdAt: new Date('2026-01-01T00:00:00Z'),
  ...overrides,
}) as unknown as UserDocument;

const planSummary = { id: 'p-1', name: 'Standard', baseType: 'standard' as const, price: 120, billingInterval: 'monthly' as const, credits: 8, status: 'active' as const };
const makeLoc = () => ({ _id: { toString: () => 'loc-1' }, name: 'Olida HQ', address: '100 Market St' } as any);

describe('PortalService', () => {
  let service: PortalService;
  let users: jest.Mocked<Pick<UsersService, 'updateProfile'>>;
  let plans: jest.Mocked<Pick<MembershipPlansService, 'findSummaryById'>>;
  let locations: jest.Mocked<Pick<LocationsService, 'findById'>>;

  beforeEach(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({
      providers: [
        PortalService,
        { provide: UsersService, useValue: { updateProfile: jest.fn() } },
        { provide: MembershipPlansService, useValue: { findSummaryById: jest.fn().mockResolvedValue(planSummary) } },
        { provide: LocationsService, useValue: { findById: jest.fn().mockResolvedValue(makeLoc()) } },
      ],
    }).compile();
    service = moduleRef.get(PortalService);
    users = moduleRef.get(UsersService);
    plans = moduleRef.get(MembershipPlansService);
    locations = moduleRef.get(LocationsService);
  });

  describe('getProfile', () => {
    it('assembles profile with plan summary and home location', async () => {
      const dto = await service.getProfile(makeUser());
      expect(dto.email).toBe('alice@example.com');
      expect(dto.membershipPlan).toEqual(planSummary);
      expect(dto.homeLocation).toEqual({ id: 'loc-1', name: 'Olida HQ', address: '100 Market St' });
      expect(dto.createdAt).toBe('2026-01-01T00:00:00.000Z');
    });

    it('renders null plan and location when the member has none', async () => {
      const dto = await service.getProfile(makeUser({ membershipPlanId: null, homeLocationId: null }));
      expect(dto.membershipPlan).toBeNull();
      expect(dto.homeLocation).toBeNull();
      expect(plans.findSummaryById).not.toHaveBeenCalled();
      expect(locations.findById).not.toHaveBeenCalled();
    });
  });

  describe('updatePhone', () => {
    it('updates the phone and returns the rebuilt profile', async () => {
      users.updateProfile.mockResolvedValue(makeUser({ phone: '+1 555-0200' }));
      const dto = await service.updatePhone(makeUser(), '+1 555-0200');
      expect(users.updateProfile).toHaveBeenCalledWith('u-1', { phone: '+1 555-0200' });
      expect(dto.phone).toBe('+1 555-0200');
    });

    it('throws when the user is gone', async () => {
      users.updateProfile.mockResolvedValue(null);
      await expect(service.updatePhone(makeUser(), 'x')).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
