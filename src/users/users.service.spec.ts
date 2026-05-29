import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import * as bcrypt from 'bcrypt';
import { UsersService } from './users.service';
import { User, UserDocument } from './schemas/user.schema';

const makeUser = (overrides: Partial<UserDocument> = {}): Partial<UserDocument> => ({
  _id: 'user-id-1' as any,
  email: 'test@example.com',
  passwordHash: 'hashed',
  role: 'member',
  locationIds: [],
  firstName: 'Test',
  lastName: 'User',
  isActive: true,
  passwordResetToken: null,
  passwordResetExpiresAt: null,
  refreshTokenHash: null,
  ...overrides,
});

describe('UsersService', () => {
  let service: UsersService;
  let findOneMock: jest.Mock;
  let findByIdMock: jest.Mock;
  let findByIdAndUpdateMock: jest.Mock;
  let createMock: jest.Mock;
  let findMock: jest.Mock;

  beforeEach(async () => {
    findOneMock = jest.fn();
    findByIdMock = jest.fn();
    findByIdAndUpdateMock = jest.fn().mockReturnValue({ exec: jest.fn() });
    createMock = jest.fn();
    findMock = jest.fn();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        {
          provide: getModelToken(User.name),
          useValue: {
            findOne: findOneMock,
            findById: findByIdMock,
            findByIdAndUpdate: findByIdAndUpdateMock,
            create: createMock,
            find: findMock,
          },
        },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  describe('findByEmail', () => {
    it('returns user when found', async () => {
      const user = makeUser();
      findOneMock.mockReturnValue({ exec: jest.fn().mockResolvedValue(user) });
      const result = await service.findByEmail('TEST@EXAMPLE.COM');
      expect(result).toEqual(user);
      expect(findOneMock).toHaveBeenCalledWith({ email: 'test@example.com' });
    });

    it('returns null when not found', async () => {
      findOneMock.mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });
      const result = await service.findByEmail('nobody@example.com');
      expect(result).toBeNull();
    });
  });

  describe('findById', () => {
    it('returns user when found', async () => {
      const user = makeUser();
      findByIdMock.mockReturnValue({ exec: jest.fn().mockResolvedValue(user) });
      const result = await service.findById('user-id-1');
      expect(result).toEqual(user);
    });

    it('returns null when not found', async () => {
      findByIdMock.mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });
      const result = await service.findById('nonexistent');
      expect(result).toBeNull();
    });
  });

  describe('create', () => {
    it('passes data directly to model.create', async () => {
      const data = {
        email: 'new@example.com',
        passwordHash: 'bcrypt-hash',
        role: 'member' as const,
        firstName: 'New',
        lastName: 'User',
      };
      const created = makeUser({ ...data, _id: 'new-id' as any });
      createMock.mockResolvedValue(created);
      const result = await service.create(data);
      expect(result).toEqual(created);
      expect(createMock).toHaveBeenCalledWith(data);
    });
  });

  describe('findByIdAndVerifyRefreshToken', () => {
    it('returns null when user has no stored refresh token', async () => {
      const user = makeUser({ refreshTokenHash: null });
      findByIdMock.mockReturnValue({ exec: jest.fn().mockResolvedValue(user) });
      const result = await service.findByIdAndVerifyRefreshToken('user-id-1', 'any-token');
      expect(result).toBeNull();
    });

    it('returns null when user not found', async () => {
      findByIdMock.mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });
      const result = await service.findByIdAndVerifyRefreshToken('user-id-1', 'any-token');
      expect(result).toBeNull();
    });

    it('returns user when refresh token matches stored hash', async () => {
      const rawToken = 'valid-refresh-token';
      const hash = await bcrypt.hash(rawToken, 10);
      const user = makeUser({ refreshTokenHash: hash });
      findByIdMock.mockReturnValue({ exec: jest.fn().mockResolvedValue(user) });
      const result = await service.findByIdAndVerifyRefreshToken('user-id-1', rawToken);
      expect(result).toEqual(user);
    });

    it('returns null when refresh token does not match stored hash', async () => {
      const hash = await bcrypt.hash('correct-token', 10);
      const user = makeUser({ refreshTokenHash: hash });
      findByIdMock.mockReturnValue({ exec: jest.fn().mockResolvedValue(user) });
      const result = await service.findByIdAndVerifyRefreshToken('user-id-1', 'wrong-token');
      expect(result).toBeNull();
    });
  });

  describe('findByResetToken', () => {
    it('calls findOne with token and expiry filter', async () => {
      const user = makeUser();
      findOneMock.mockReturnValue({ exec: jest.fn().mockResolvedValue(user) });
      const result = await service.findByResetToken('sha256hash');
      expect(result).toEqual(user);
      expect(findOneMock).toHaveBeenCalledWith({
        passwordResetToken: 'sha256hash',
        passwordResetExpiresAt: { $gt: expect.any(Date) },
      });
    });
  });

  describe('findAll', () => {
    it('returns all users when no filters', async () => {
      const users = [makeUser(), makeUser({ email: 'other@example.com', _id: 'user-id-2' as any })];
      findMock.mockReturnValue({
        sort: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(users) }),
      });
      const result = await service.findAll({});
      expect(result).toEqual(users);
      expect(findMock).toHaveBeenCalledWith({ role: 'member' });
    });

    it('adds search regex to query', async () => {
      findMock.mockReturnValue({
        sort: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue([]) }),
      });
      await service.findAll({ search: 'alice' });
      expect(findMock).toHaveBeenCalledWith({
        role: 'member',
        $or: [
          { firstName: expect.any(RegExp) },
          { lastName: expect.any(RegExp) },
          { email: expect.any(RegExp) },
        ],
      });
    });

    it('maps status=active to isActive=true', async () => {
      findMock.mockReturnValue({
        sort: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue([]) }),
      });
      await service.findAll({ status: 'active' });
      expect(findMock).toHaveBeenCalledWith({ role: 'member', isActive: true });
    });

    it('maps status=inactive to isActive=false', async () => {
      findMock.mockReturnValue({
        sort: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue([]) }),
      });
      await service.findAll({ status: 'inactive' });
      expect(findMock).toHaveBeenCalledWith({ role: 'member', isActive: false });
    });

    it('adds locationId filter as homeLocationId', async () => {
      findMock.mockReturnValue({
        sort: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue([]) }),
      });
      await service.findAll({ locationId: 'loc-1' });
      expect(findMock).toHaveBeenCalledWith({ role: 'member', homeLocationId: 'loc-1' });
    });
  });

  describe('findAll role filter', () => {
    it('restricts query to role: member by default', async () => {
      const localFindMock = jest.fn().mockReturnValue({ sort: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue([]) }) });
      (service as any).userModel.find = localFindMock;
      await service.findAll({});
      expect(localFindMock).toHaveBeenCalledWith({ role: 'member' });
    });

    it('applies scopedLocationIds via $in', async () => {
      const localFindMock = jest.fn().mockReturnValue({ sort: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue([]) }) });
      (service as any).userModel.find = localFindMock;
      await service.findAll({ scopedLocationIds: ['loc-1', 'loc-2'] });
      expect(localFindMock).toHaveBeenCalledWith({ role: 'member', homeLocationId: { $in: ['loc-1', 'loc-2'] } });
    });
  });

  describe('updateProfile', () => {
    it('updates and returns the updated user', async () => {
      const updated = makeUser({ firstName: 'Updated' });
      findByIdAndUpdateMock.mockReturnValue({ exec: jest.fn().mockResolvedValue(updated) });
      const result = await service.updateProfile('user-id-1', { firstName: 'Updated' });
      expect(result).toEqual(updated);
      expect(findByIdAndUpdateMock).toHaveBeenCalledWith(
        'user-id-1',
        { firstName: 'Updated' },
        { new: true },
      );
    });

    it('returns null when user not found', async () => {
      findByIdAndUpdateMock.mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });
      const result = await service.updateProfile('nonexistent', { firstName: 'X' });
      expect(result).toBeNull();
    });
  });

  describe('setStatus', () => {
    it('updates isActive and returns updated user', async () => {
      const updated = makeUser({ isActive: false });
      findByIdAndUpdateMock.mockReturnValue({ exec: jest.fn().mockResolvedValue(updated) });
      const result = await service.setStatus('user-id-1', false);
      expect(result).toEqual(updated);
      expect(findByIdAndUpdateMock).toHaveBeenCalledWith(
        'user-id-1',
        { isActive: false },
        { new: true },
      );
    });

    it('returns null when user not found', async () => {
      findByIdAndUpdateMock.mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });
      const result = await service.setStatus('nonexistent', true);
      expect(result).toBeNull();
    });
  });

  describe('findActiveMembersByLocation', () => {
    it('queries active members for the given home location', async () => {
      const execMock = jest.fn().mockResolvedValue([]);
      findMock.mockReturnValue({ exec: execMock });
      await service.findActiveMembersByLocation('loc-1');
      expect(findMock).toHaveBeenCalledWith({
        role: 'member',
        isActive: true,
        homeLocationId: 'loc-1',
      });
      expect(execMock).toHaveBeenCalled();
    });
  });

  describe('countsByMembershipPlan', () => {
    it('returns a zero-filled map merged with aggregate counts', async () => {
      const aggregateMock = jest.fn().mockResolvedValue([{ _id: { toString: () => 'p-1' }, count: 4 }]);
      (service as unknown as { userModel: { aggregate: jest.Mock } }).userModel.aggregate = aggregateMock;
      const map = await service.countsByMembershipPlan(['p-1', 'p-2']);
      expect(map.get('p-1')).toBe(4);
      expect(map.get('p-2')).toBe(0);
    });

    it('short-circuits on empty input', async () => {
      const map = await service.countsByMembershipPlan([]);
      expect(map.size).toBe(0);
    });
  });

  describe('findByMembershipPlan', () => {
    it('queries members on the given plan', async () => {
      const execMock = jest.fn().mockResolvedValue([]);
      findMock.mockReturnValue({ sort: () => ({ exec: execMock }) });
      await service.findByMembershipPlan('p-1');
      expect(findMock).toHaveBeenCalledWith({ role: 'member', membershipPlanId: 'p-1' });
    });
  });
});
