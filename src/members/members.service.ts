import {
  Injectable,
  ConflictException,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { createHash, randomUUID } from 'crypto';
import { UsersService } from '../users/users.service';
import { LocationsService } from '../locations/locations.service';
import { MembershipsService } from '../memberships/memberships.service';
import type { UserDocument, UserRole } from '../users/schemas/user.schema';
import type { CreateMemberDto } from './dto/create-member.dto';
import type { UpdateMemberDto } from './dto/update-member.dto';

const BCRYPT_ROUNDS = 12;
const INVITE_TTL_MS = 24 * 60 * 60 * 1000;

export interface MemberResponseDto {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  role: UserRole;
  isActive: boolean;
  membershipType: { id: string; name: string; slug: 'virtual' | 'standard' | 'full_day' } | null;
  homeLocation: { id: string; name: string } | null;
  createdAt: string;
}

type UserWithTimestamps = UserDocument & { createdAt: Date };

@Injectable()
export class MembersService {
  constructor(
    private usersService: UsersService,
    private locationsService: LocationsService,
    private membershipsService: MembershipsService,
    private configService: ConfigService,
  ) {}

  async listMembers(
    filters: { search?: string; status?: string; locationId?: string },
    currentUser: UserDocument,
  ): Promise<MemberResponseDto[]> {
    const scopedLocationIds =
      currentUser.role === 'region_admin'
        ? currentUser.locationIds.map((id) => id.toString())
        : undefined;

    const users = await this.usersService.findAll({
      ...filters,
      ...(scopedLocationIds ? { scopedLocationIds } : {}),
    });

    const [allTypes, allLocations] = await Promise.all([
      this.membershipsService.listAll(),
      this.locationsService.listAll(),
    ]);

    const typeById = new Map(allTypes.map((t) => [t._id.toString(), t]));
    const locById = new Map(allLocations.map((l) => [l._id.toString(), l]));

    return users.map((u) => this.toDto(u as UserWithTimestamps, typeById, locById));
  }

  async createMember(dto: CreateMemberDto, currentUser: UserDocument): Promise<MemberResponseDto> {
    if (await this.usersService.findByEmail(dto.email)) {
      throw new ConflictException('Email already in use');
    }
    const type = await this.membershipsService.findById(dto.membershipTypeId);
    if (!type) throw new BadRequestException('Invalid membership type');
    const loc = await this.locationsService.findById(dto.homeLocationId);
    if (!loc) throw new BadRequestException('Invalid location');

    this.assertLocationAllowed(currentUser, dto.homeLocationId);

    const passwordHash = await bcrypt.hash(randomUUID(), BCRYPT_ROUNDS);
    const inviteRaw = randomUUID();
    const inviteTokenHash = createHash('sha256').update(inviteRaw).digest('hex');
    const remoteLockPin = type.requiresRemoteLockPin ? randomUUID() : null;

    const user = await this.usersService.create({
      firstName: dto.firstName,
      lastName: dto.lastName,
      email: dto.email,
      phone: dto.phone ?? null,
      role: 'member',
      passwordHash,
      passwordResetToken: inviteTokenHash,
      passwordResetExpiresAt: new Date(Date.now() + INVITE_TTL_MS),
      membershipTypeId: dto.membershipTypeId,
      homeLocationId: dto.homeLocationId,
      remoteLockPin,
    });

    const webOrigin = this.configService.get<string>('webOrigin') ?? 'http://localhost:5173';
    console.log(`[MEMBER INVITE] ${webOrigin}/reset-password?token=${inviteRaw}`);

    return this.toDtoSingle(user as UserWithTimestamps, type, loc);
  }

  async updateMember(
    id: string,
    dto: UpdateMemberDto,
    currentUser: UserDocument,
  ): Promise<MemberResponseDto> {
    const target = await this.usersService.findById(id);
    if (!target || target.role !== 'member') throw new NotFoundException('Member not found');

    this.assertLocationAllowed(currentUser, target.homeLocationId?.toString() ?? null);
    if (dto.homeLocationId) this.assertLocationAllowed(currentUser, dto.homeLocationId);

    if (dto.email && dto.email !== target.email) {
      const other = await this.usersService.findByEmail(dto.email);
      if (other && other._id.toString() !== id) {
        throw new ConflictException('Email already in use');
      }
    }

    let nextType = null;
    if (dto.membershipTypeId) {
      nextType = await this.membershipsService.findById(dto.membershipTypeId);
      if (!nextType) throw new BadRequestException('Invalid membership type');
    }

    if (dto.homeLocationId) {
      const loc = await this.locationsService.findById(dto.homeLocationId);
      if (!loc) throw new BadRequestException('Invalid location');
    }

    const updateData: Parameters<UsersService['updateProfile']>[1] = {
      firstName: dto.firstName,
      lastName: dto.lastName,
      email: dto.email,
      phone: dto.phone,
      membershipTypeId: dto.membershipTypeId,
      homeLocationId: dto.homeLocationId,
    };

    if (nextType) {
      updateData.remoteLockPin = nextType.requiresRemoteLockPin
        ? target.remoteLockPin ?? randomUUID()
        : null;
    }

    const updated = await this.usersService.updateProfile(id, updateData);
    if (!updated) throw new NotFoundException('Member not found');

    const [type, loc] = await Promise.all([
      updated.membershipTypeId ? this.membershipsService.findById(updated.membershipTypeId.toString()) : null,
      updated.homeLocationId ? this.locationsService.findById(updated.homeLocationId.toString()) : null,
    ]);

    return this.toDtoSingle(updated as UserWithTimestamps, type, loc);
  }

  async setMemberStatus(
    id: string,
    isActive: boolean,
    currentUser: UserDocument,
  ): Promise<MemberResponseDto> {
    if (currentUser._id.toString() === id) {
      throw new BadRequestException('Cannot change your own active status');
    }
    const target = await this.usersService.findById(id);
    if (!target || target.role !== 'member') throw new NotFoundException('Member not found');
    this.assertLocationAllowed(currentUser, target.homeLocationId?.toString() ?? null);

    const updated = await this.usersService.setStatus(id, isActive);
    if (!updated) throw new NotFoundException('Member not found');

    const [type, loc] = await Promise.all([
      updated.membershipTypeId ? this.membershipsService.findById(updated.membershipTypeId.toString()) : null,
      updated.homeLocationId ? this.locationsService.findById(updated.homeLocationId.toString()) : null,
    ]);

    return this.toDtoSingle(updated as UserWithTimestamps, type, loc);
  }

  private assertLocationAllowed(currentUser: UserDocument, targetLocationId: string | null): void {
    if (currentUser.role !== 'region_admin') return;
    const allowed = currentUser.locationIds.map((id) => id.toString());
    if (targetLocationId === null || !allowed.includes(targetLocationId)) {
      throw new ForbiddenException('Not allowed to manage members at this location');
    }
  }

  private toDto(
    user: UserWithTimestamps,
    typeById: Map<string, any>,
    locById: Map<string, any>,
  ): MemberResponseDto {
    const type = user.membershipTypeId ? typeById.get(user.membershipTypeId.toString()) ?? null : null;
    const loc = user.homeLocationId ? locById.get(user.homeLocationId.toString()) ?? null : null;
    return this.toDtoSingle(user, type, loc);
  }

  private toDtoSingle(
    user: UserWithTimestamps,
    type: any | null,
    loc: any | null,
  ): MemberResponseDto {
    return {
      id: user._id.toString(),
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      phone: user.phone,
      role: user.role,
      isActive: user.isActive,
      membershipType: type
        ? { id: type._id.toString(), name: type.name, slug: type.slug }
        : null,
      homeLocation: loc ? { id: loc._id.toString(), name: loc.name } : null,
      createdAt: user.createdAt.toISOString(),
    };
  }
}
