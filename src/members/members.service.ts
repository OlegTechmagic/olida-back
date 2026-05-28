import { Injectable, ConflictException, NotFoundException, BadRequestException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { UsersService } from '../users/users.service';
import type { UserDocument, UserRole } from '../users/schemas/user.schema';
import type { CreateMemberDto } from './dto/create-member.dto';
import type { UpdateMemberDto } from './dto/update-member.dto';

const BCRYPT_ROUNDS = 12;

export interface MemberResponseDto {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
}

type UserWithTimestamps = UserDocument & { createdAt: Date };

@Injectable()
export class MembersService {
  constructor(private usersService: UsersService) {}

  async listMembers(filters: { search?: string; role?: string; status?: string }): Promise<MemberResponseDto[]> {
    const users = await this.usersService.findAll(filters);
    return users.map((u) => this.toDto(u));
  }

  async createMember(dto: CreateMemberDto): Promise<MemberResponseDto> {
    const existing = await this.usersService.findByEmail(dto.email);
    if (existing) throw new ConflictException('Email already in use');
    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    const user = await this.usersService.create({
      firstName: dto.firstName,
      lastName: dto.lastName,
      email: dto.email,
      role: dto.role,
      passwordHash,
    });
    return this.toDto(user);
  }

  async updateMember(id: string, dto: UpdateMemberDto): Promise<MemberResponseDto> {
    if (dto.email) {
      const existing = await this.usersService.findByEmail(dto.email);
      if (existing && existing._id.toString() !== id) {
        throw new ConflictException('Email already in use');
      }
    }
    const updated = await this.usersService.updateProfile(id, dto);
    if (!updated) throw new NotFoundException('Member not found');
    return this.toDto(updated);
  }

  async setMemberStatus(id: string, isActive: boolean, requestingUserId: string): Promise<MemberResponseDto> {
    if (id === requestingUserId) throw new BadRequestException('Cannot change your own active status');
    const updated = await this.usersService.setStatus(id, isActive);
    if (!updated) throw new NotFoundException('Member not found');
    return this.toDto(updated);
  }

  private toDto(user: UserDocument): MemberResponseDto {
    const doc = user as UserWithTimestamps;
    return {
      id: user._id.toString(),
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      role: user.role,
      isActive: user.isActive,
      createdAt: doc.createdAt.toISOString(),
    };
  }
}
