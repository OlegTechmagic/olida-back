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
import { MembershipPlansService } from '../membership-plans/membership-plans.service';
import type { UserDocument, UserRole } from '../users/schemas/user.schema';
import type { CreateMemberDto } from './dto/create-member.dto';
import type { UpdateMemberDto } from './dto/update-member.dto';

const BCRYPT_ROUNDS = 12;
const INVITE_TTL_MS = 24 * 60 * 60 * 1000;

interface PlanSummary {
  id: string;
  name: string;
  baseType: 'virtual' | 'standard' | 'full_day';
}

export interface MemberResponseDto {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  role: UserRole;
  isActive: boolean;
  membershipPlan: PlanSummary | null;
  homeLocation: { id: string; name: string } | null;
  createdAt: string;
}

type UserWithTimestamps = UserDocument & { createdAt: Date };

@Injectable()
export class MembersService {
  constructor(
    private usersService: UsersService,
    private locationsService: LocationsService,
    private plansService: MembershipPlansService,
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

    const [allPlans, allLocations] = await Promise.all([
      this.plansService.list({}),
      this.locationsService.listAll(),
    ]);

    const planById = new Map<string, PlanSummary>(
      allPlans.map((p) => [p.id, { id: p.id, name: p.name, baseType: p.template.baseType }]),
    );
    const locById = new Map(allLocations.map((l) => [l._id.toString(), l]));

    return users.map((u) => this.toDto(u as UserWithTimestamps, planById, locById));
  }

  async createMember(dto: CreateMemberDto, currentUser: UserDocument): Promise<MemberResponseDto> {
    if (await this.usersService.findByEmail(dto.email)) {
      throw new ConflictException('Email already in use');
    }
    const plan = await this.plansService.findForMember(dto.membershipPlanId);
    if (!plan) throw new BadRequestException('Invalid membership plan');
    if (plan.status !== 'active') throw new BadRequestException('Membership plan is not active');
    const loc = await this.locationsService.findById(dto.homeLocationId);
    if (!loc) throw new BadRequestException('Invalid location');

    this.assertLocationAllowed(currentUser, dto.homeLocationId);

    const passwordHash = await bcrypt.hash(randomUUID(), BCRYPT_ROUNDS);
    const inviteRaw = randomUUID();
    const inviteTokenHash = createHash('sha256').update(inviteRaw).digest('hex');
    const remoteLockPin = plan.requiresRemoteLockPin ? randomUUID() : null;

    const user = await this.usersService.create({
      firstName: dto.firstName,
      lastName: dto.lastName,
      email: dto.email,
      phone: dto.phone ?? null,
      role: 'member',
      passwordHash,
      passwordResetToken: inviteTokenHash,
      passwordResetExpiresAt: new Date(Date.now() + INVITE_TTL_MS),
      membershipPlanId: dto.membershipPlanId,
      homeLocationId: dto.homeLocationId,
      remoteLockPin,
    });

    const webOrigin = this.configService.get<string>('webOrigin') ?? 'http://localhost:5173';
    console.log(`[MEMBER INVITE] ${webOrigin}/reset-password?token=${inviteRaw}`);

    return this.toDtoSingle(user as UserWithTimestamps, { id: plan.id, name: plan.name, baseType: plan.baseType }, loc);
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

    let nextPlan = null;
    if (dto.membershipPlanId) {
      nextPlan = await this.plansService.findForMember(dto.membershipPlanId);
      if (!nextPlan) throw new BadRequestException('Invalid membership plan');
      const isReassign = dto.membershipPlanId !== (target.membershipPlanId?.toString() ?? null);
      if (isReassign && nextPlan.status !== 'active') {
        throw new BadRequestException('Membership plan is not active');
      }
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
      membershipPlanId: dto.membershipPlanId,
      homeLocationId: dto.homeLocationId,
    };

    if (nextPlan) {
      updateData.remoteLockPin = nextPlan.requiresRemoteLockPin
        ? target.remoteLockPin ?? randomUUID()
        : null;
    }

    const updated = await this.usersService.updateProfile(id, updateData);
    if (!updated) throw new NotFoundException('Member not found');

    const [plan, loc] = await Promise.all([
      updated.membershipPlanId ? this.plansService.findForMember(updated.membershipPlanId.toString()) : null,
      updated.homeLocationId ? this.locationsService.findById(updated.homeLocationId.toString()) : null,
    ]);

    return this.toDtoSingle(
      updated as UserWithTimestamps,
      plan ? { id: plan.id, name: plan.name, baseType: plan.baseType } : null,
      loc,
    );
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

    const [plan, loc] = await Promise.all([
      updated.membershipPlanId ? this.plansService.findForMember(updated.membershipPlanId.toString()) : null,
      updated.homeLocationId ? this.locationsService.findById(updated.homeLocationId.toString()) : null,
    ]);

    return this.toDtoSingle(
      updated as UserWithTimestamps,
      plan ? { id: plan.id, name: plan.name, baseType: plan.baseType } : null,
      loc,
    );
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
    planById: Map<string, PlanSummary>,
    locById: Map<string, any>,
  ): MemberResponseDto {
    const plan = user.membershipPlanId ? planById.get(user.membershipPlanId.toString()) ?? null : null;
    const loc = user.homeLocationId ? locById.get(user.homeLocationId.toString()) ?? null : null;
    return this.toDtoSingle(user, plan, loc);
  }

  private toDtoSingle(
    user: UserWithTimestamps,
    plan: PlanSummary | null,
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
      membershipPlan: plan,
      homeLocation: loc ? { id: loc._id.toString(), name: loc.name } : null,
      createdAt: user.createdAt.toISOString(),
    };
  }
}
