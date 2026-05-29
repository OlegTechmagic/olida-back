import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { MongoServerError } from 'mongodb';
import { MembershipPlansService } from './membership-plans.service';
import { MembershipsService } from '../memberships/memberships.service';
import { UsersService } from '../users/users.service';

const makeTemplate = (id = 't-1') => ({
  _id: { toString: () => id },
  name: 'Full-day',
  slug: 'full_day',
  requiresRemoteLockPin: true,
});

const makePlan = (overrides: Record<string, unknown> = {}) => ({
  _id: { toString: () => 'p-1' },
  templateId: { toString: () => 't-1' },
  name: 'Full-day Annual',
  price: 2000,
  billingInterval: 'annual',
  credits: 120,
  description: '',
  status: 'active',
  createdAt: new Date('2026-01-01T00:00:00Z'),
  ...overrides,
});

describe('MembershipPlansService', () => {
  let service: MembershipPlansService;
  let model: any;
  let memberships: jest.Mocked<Pick<MembershipsService, 'findById' | 'listAll'>>;
  let users: jest.Mocked<Pick<UsersService, 'countsByMembershipPlan' | 'findByMembershipPlan'>>;

  beforeEach(async () => {
    model = {
      find: jest.fn(),
      findById: jest.fn(),
      create: jest.fn(),
      findByIdAndUpdate: jest.fn(),
    };
    const moduleRef: TestingModule = await Test.createTestingModule({
      providers: [
        MembershipPlansService,
        { provide: getModelToken('MembershipPlan'), useValue: model },
        { provide: MembershipsService, useValue: { findById: jest.fn(), listAll: jest.fn().mockResolvedValue([makeTemplate()]) } },
        { provide: UsersService, useValue: { countsByMembershipPlan: jest.fn().mockResolvedValue(new Map([['p-1', 0]])), findByMembershipPlan: jest.fn().mockResolvedValue([]) } },
      ],
    }).compile();
    service = moduleRef.get(MembershipPlansService);
    memberships = moduleRef.get(MembershipsService);
    users = moduleRef.get(UsersService);
  });

  describe('create', () => {
    it('400 when templateId is not a real template', async () => {
      memberships.findById.mockResolvedValue(null);
      await expect(service.create({ templateId: 'x', name: 'P', price: 1, billingInterval: 'monthly', credits: 1 } as any))
        .rejects.toBeInstanceOf(BadRequestException);
    });

    it('creates a plan and returns it with template + zero members', async () => {
      memberships.findById.mockResolvedValue(makeTemplate() as any);
      model.create.mockResolvedValue(makePlan());
      const dto = await service.create({ templateId: 't-1', name: 'Full-day Annual', price: 2000, billingInterval: 'annual', credits: 120 } as any);
      expect(dto.template.baseType).toBe('full_day');
      expect(dto.memberCount).toBe(0);
      expect(dto.status).toBe('active');
    });

    it('maps duplicate name to 409', async () => {
      memberships.findById.mockResolvedValue(makeTemplate() as any);
      const dup = new MongoServerError({ message: 'dup' });
      (dup as any).code = 11000;
      model.create.mockRejectedValue(dup);
      await expect(service.create({ templateId: 't-1', name: 'Full-day Annual', price: 1, billingInterval: 'monthly', credits: 1 } as any))
        .rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('update', () => {
    it('404 when plan missing', async () => {
      model.findById.mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });
      await expect(service.update('p-1', { status: 'inactive' })).rejects.toBeInstanceOf(NotFoundException);
    });

    it('updates status and returns the plan', async () => {
      model.findById.mockReturnValue({ exec: jest.fn().mockResolvedValue(makePlan()) });
      model.findByIdAndUpdate.mockReturnValue({ exec: jest.fn().mockResolvedValue(makePlan({ status: 'inactive' })) });
      memberships.findById.mockResolvedValue(makeTemplate() as any);
      const dto = await service.update('p-1', { status: 'inactive' });
      expect(dto.status).toBe('inactive');
    });
  });

  describe('list', () => {
    it('attaches memberCount and resolves template baseType', async () => {
      model.find.mockReturnValue({ sort: () => ({ exec: jest.fn().mockResolvedValue([makePlan()]) }) });
      users.countsByMembershipPlan.mockResolvedValue(new Map([['p-1', 5]]));
      const list = await service.list({});
      expect(list[0].memberCount).toBe(5);
      expect(list[0].template.baseType).toBe('full_day');
    });
  });

  describe('getById', () => {
    it('404 when missing', async () => {
      model.findById.mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });
      await expect(service.getById('p-1')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('includes members on the plan', async () => {
      model.findById.mockReturnValue({ exec: jest.fn().mockResolvedValue(makePlan()) });
      memberships.findById.mockResolvedValue(makeTemplate() as any);
      users.findByMembershipPlan.mockResolvedValue([
        { _id: { toString: () => 'u-1' }, firstName: 'A', lastName: 'B', email: 'a@x.com' } as any,
      ]);
      const dto = await service.getById('p-1');
      expect(dto.members).toHaveLength(1);
      expect(dto.memberCount).toBe(1);
    });
  });

  describe('findSummaryById', () => {
    it('returns the plan summary without a member list', async () => {
      model.findById.mockReturnValue({ exec: jest.fn().mockResolvedValue(makePlan()) });
      memberships.findById.mockResolvedValue(makeTemplate() as any);
      const summary = await service.findSummaryById('p-1');
      expect(summary).toEqual({
        id: 'p-1',
        name: 'Full-day Annual',
        baseType: 'full_day',
        price: 2000,
        billingInterval: 'annual',
        credits: 120,
        status: 'active',
      });
      expect(summary).not.toHaveProperty('members');
    });

    it('returns null when the plan is missing', async () => {
      model.findById.mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });
      expect(await service.findSummaryById('p-1')).toBeNull();
    });

    it('returns null when the template is missing', async () => {
      model.findById.mockReturnValue({ exec: jest.fn().mockResolvedValue(makePlan()) });
      memberships.findById.mockResolvedValue(null);
      expect(await service.findSummaryById('p-1')).toBeNull();
    });
  });
});
