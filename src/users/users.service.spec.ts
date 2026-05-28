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
  regionIds: [],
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

  beforeEach(async () => {
    findOneMock = jest.fn();
    findByIdMock = jest.fn();
    findByIdAndUpdateMock = jest.fn().mockReturnValue({ exec: jest.fn() });
    createMock = jest.fn();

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
});
