import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { Response } from 'express';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';
import { UsersService } from '../users/users.service';
import { UserDocument } from '../users/schemas/user.schema';

const makeUser = (overrides: Partial<UserDocument> = {}): Partial<UserDocument> => ({
  _id: { toString: () => 'user-id-1' } as any,
  email: 'admin@example.com',
  passwordHash: '',
  role: 'super_admin',
  locationIds: [],
  firstName: 'Admin',
  lastName: 'User',
  isActive: true,
  passwordResetToken: null,
  passwordResetExpiresAt: null,
  refreshTokenHash: null,
  ...overrides,
});

const makeRes = (): Partial<Response> => ({
  cookie: jest.fn(),
  clearCookie: jest.fn(),
});

describe('AuthService', () => {
  let service: AuthService;
  let usersService: jest.Mocked<UsersService>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        {
          provide: UsersService,
          useValue: {
            findByEmail: jest.fn(),
            findById: jest.fn(),
            findByResetToken: jest.fn(),
            updateRefreshToken: jest.fn(),
            updatePasswordResetToken: jest.fn(),
            clearPasswordResetToken: jest.fn(),
            updatePassword: jest.fn(),
          },
        },
        {
          provide: JwtService,
          useValue: { sign: jest.fn().mockReturnValue('signed-token') },
        },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn().mockImplementation((key: string) => {
              const map: Record<string, unknown> = {
                'jwt.refreshSecret': 'test-refresh-secret',
                'jwt.refreshTtl': 604800,
                'jwt.accessTtl': 900,
              };
              return map[key];
            }),
          },
        },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    usersService = module.get(UsersService);
  });

  describe('validateUser', () => {
    it('returns user when credentials are correct', async () => {
      const password = 'correct-password';
      const hash = await bcrypt.hash(password, 10);
      const user = makeUser({ passwordHash: hash }) as UserDocument;
      usersService.findByEmail.mockResolvedValue(user);
      const result = await service.validateUser('admin@example.com', password);
      expect(result).toEqual(user);
    });

    it('returns null when password is wrong', async () => {
      const hash = await bcrypt.hash('correct-password', 10);
      const user = makeUser({ passwordHash: hash }) as UserDocument;
      usersService.findByEmail.mockResolvedValue(user);
      const result = await service.validateUser('admin@example.com', 'wrong-password');
      expect(result).toBeNull();
    });

    it('returns null when user not found', async () => {
      usersService.findByEmail.mockResolvedValue(null);
      const result = await service.validateUser('nobody@example.com', 'password');
      expect(result).toBeNull();
    });

    it('returns null when user is inactive', async () => {
      const password = 'correct-password';
      const hash = await bcrypt.hash(password, 10);
      const user = makeUser({ passwordHash: hash, isActive: false }) as UserDocument;
      usersService.findByEmail.mockResolvedValue(user);
      const result = await service.validateUser('admin@example.com', password);
      expect(result).toBeNull();
    });
  });

  describe('login', () => {
    it('returns accessToken and user data, sets refresh cookie', async () => {
      const user = makeUser() as UserDocument;
      const res = makeRes() as Response;
      usersService.updateRefreshToken.mockResolvedValue(undefined);
      const result = await service.login(user, res);
      expect(result.accessToken).toBe('signed-token');
      expect(result.user.email).toBe('admin@example.com');
      expect(res.cookie).toHaveBeenCalledWith('refresh_token', expect.any(String), expect.objectContaining({ httpOnly: true }));
    });
  });

  describe('logout', () => {
    it('clears refresh token in DB and clears cookie', async () => {
      const res = makeRes() as Response;
      usersService.updateRefreshToken.mockResolvedValue(undefined);
      await service.logout('user-id-1', res);
      expect(usersService.updateRefreshToken).toHaveBeenCalledWith('user-id-1', null);
      expect(res.clearCookie).toHaveBeenCalledWith('refresh_token');
    });
  });

  describe('forgotPassword', () => {
    it('stores reset token and returns generic message when user exists', async () => {
      const user = makeUser({ _id: { toString: () => 'user-id-1' } as any }) as UserDocument;
      usersService.findByEmail.mockResolvedValue(user);
      usersService.updatePasswordResetToken.mockResolvedValue(undefined);
      const result = await service.forgotPassword('admin@example.com');
      expect(result.message).toBe('If that email is registered, a reset link has been sent.');
      expect(usersService.updatePasswordResetToken).toHaveBeenCalled();
    });

    it('returns same generic message when user does not exist', async () => {
      usersService.findByEmail.mockResolvedValue(null);
      const result = await service.forgotPassword('nobody@example.com');
      expect(result.message).toBe('If that email is registered, a reset link has been sent.');
      expect(usersService.updatePasswordResetToken).not.toHaveBeenCalled();
    });
  });

  describe('resetPassword', () => {
    it('returns false message when no user found for token', async () => {
      usersService.findByResetToken.mockResolvedValue(null);
      const result = await service.resetPassword('bad-token', 'NewPass123!');
      expect(result.success).toBe(false);
    });

    it('updates password and clears token when valid', async () => {
      const user = makeUser({ _id: { toString: () => 'user-id-1' } as any }) as UserDocument;
      usersService.findByResetToken.mockResolvedValue(user);
      usersService.updatePassword.mockResolvedValue(undefined);
      usersService.clearPasswordResetToken.mockResolvedValue(undefined);
      const result = await service.resetPassword('valid-sha256-token', 'NewPass123!');
      expect(result.success).toBe(true);
      expect(usersService.updatePassword).toHaveBeenCalledWith('user-id-1', expect.any(String));
      expect(usersService.clearPasswordResetToken).toHaveBeenCalledWith('user-id-1');
    });
  });

  describe('changePassword', () => {
    it('updates the password when the current password matches', async () => {
      const hash = await bcrypt.hash('current-pass', 10);
      const user = makeUser({ _id: { toString: () => 'user-id-1' } as any, passwordHash: hash }) as UserDocument;
      usersService.findById.mockResolvedValue(user);
      usersService.updatePassword.mockResolvedValue(undefined);
      await service.changePassword('user-id-1', 'current-pass', 'new-pass-123');
      expect(usersService.updatePassword).toHaveBeenCalledWith('user-id-1', expect.any(String));
    });

    it('rejects when the current password is incorrect', async () => {
      const hash = await bcrypt.hash('current-pass', 10);
      const user = makeUser({ passwordHash: hash }) as UserDocument;
      usersService.findById.mockResolvedValue(user);
      await expect(service.changePassword('user-id-1', 'wrong-pass', 'new-pass-123')).rejects.toThrow('Current password is incorrect');
      expect(usersService.updatePassword).not.toHaveBeenCalled();
    });

    it('rejects when the user is not found', async () => {
      usersService.findById.mockResolvedValue(null);
      await expect(service.changePassword('user-id-1', 'current-pass', 'new-pass-123')).rejects.toThrow('Current password is incorrect');
    });
  });
});
