import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { MembersService } from './members.service';
import { UsersService } from '../users/users.service';

const makeUser = (overrides: object = {}) => ({
  _id: { toString: () => 'user-id-1' },
  email: 'test@example.com',
  passwordHash: 'hashed',
  role: 'member' as const,
  locationIds: [],
  firstName: 'Test',
  lastName: 'User',
  isActive: true,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  ...overrides,
});

describe('MembersService', () => {
  let service: MembersService;
  let usersService: jest.Mocked<Pick<UsersService, 'findAll' | 'findByEmail' | 'create' | 'updateProfile' | 'setStatus'>>;

  beforeEach(async () => {
    usersService = {
      findAll: jest.fn(),
      findByEmail: jest.fn(),
      create: jest.fn(),
      updateProfile: jest.fn(),
      setStatus: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MembersService,
        { provide: UsersService, useValue: usersService },
      ],
    }).compile();

    service = module.get<MembersService>(MembersService);
  });

  describe('listMembers', () => {
    it('returns mapped DTOs', async () => {
      usersService.findAll.mockResolvedValue([makeUser()] as any);
      const result = await service.listMembers({});
      expect(result).toEqual([{
        id: 'user-id-1',
        firstName: 'Test',
        lastName: 'User',
        email: 'test@example.com',
        role: 'member',
        isActive: true,
        createdAt: '2026-01-01T00:00:00.000Z',
      }]);
    });
  });

  describe('createMember', () => {
    it('hashes password and creates user', async () => {
      usersService.findByEmail.mockResolvedValue(null);
      usersService.create.mockResolvedValue(makeUser({ email: 'new@example.com' }) as any);
      const result = await service.createMember({
        firstName: 'New',
        lastName: 'User',
        email: 'new@example.com',
        role: 'member',
        password: 'Pass1234!',
      });
      expect(result.email).toBe('new@example.com');
      expect(usersService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'new@example.com',
          role: 'member',
          passwordHash: expect.any(String),
        }),
      );
    });

    it('throws ConflictException when email already exists', async () => {
      usersService.findByEmail.mockResolvedValue(makeUser() as any);
      await expect(
        service.createMember({
          firstName: 'X',
          lastName: 'Y',
          email: 'test@example.com',
          role: 'member',
          password: 'Pass1234!',
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('updateMember', () => {
    it('updates member and returns DTO', async () => {
      usersService.updateProfile.mockResolvedValue(makeUser({ firstName: 'Updated' }) as any);
      const result = await service.updateMember('user-id-1', { firstName: 'Updated' });
      expect(result.firstName).toBe('Updated');
    });

    it('throws NotFoundException when member not found', async () => {
      usersService.updateProfile.mockResolvedValue(null);
      await expect(service.updateMember('nonexistent', { firstName: 'X' })).rejects.toThrow(NotFoundException);
    });

    it('throws ConflictException when email is taken by another user', async () => {
      usersService.findByEmail.mockResolvedValue(
        makeUser({ _id: { toString: () => 'other-id' } }) as any,
      );
      await expect(
        service.updateMember('user-id-1', { email: 'taken@example.com' }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('setMemberStatus', () => {
    it('updates status and returns DTO', async () => {
      usersService.setStatus.mockResolvedValue(makeUser({ isActive: false }) as any);
      const result = await service.setMemberStatus('user-id-1', false, 'requesting-id');
      expect(result.isActive).toBe(false);
    });

    it('throws NotFoundException when member not found', async () => {
      usersService.setStatus.mockResolvedValue(null);
      await expect(service.setMemberStatus('nonexistent', false, 'requesting-id')).rejects.toThrow(NotFoundException);
    });

    it('throws BadRequestException when admin tries to deactivate themselves', async () => {
      await expect(service.setMemberStatus('self-id', false, 'self-id')).rejects.toThrow(BadRequestException);
    });
  });
});
