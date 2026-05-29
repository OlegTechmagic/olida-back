import { Injectable, BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { MongoServerError } from 'mongodb';
import { MembershipPlan, MembershipPlanDocument } from './schemas/membership-plan.schema';
import { MembershipsService } from '../memberships/memberships.service';
import { UsersService } from '../users/users.service';
import type { MembershipTypeDocument, MembershipTypeSlug } from '../memberships/schemas/membership-type.schema';
import type { PlanStatus } from './schemas/membership-plan.schema';
import type { UserDocument } from '../users/schemas/user.schema';
import type { CreatePlanDto } from './dto/create-plan.dto';
import type { UpdatePlanDto } from './dto/update-plan.dto';

export interface PlanMemberDto {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
}

export interface PlanResponseDto {
  id: string;
  name: string;
  template: { id: string; name: string; baseType: 'virtual' | 'standard' | 'full_day' };
  price: number;
  billingInterval: 'monthly' | 'annual';
  credits: number;
  description: string;
  status: 'active' | 'inactive';
  memberCount: number;
  members?: PlanMemberDto[];
  createdAt: string;
}

type PlanWithTimestamps = MembershipPlanDocument & { createdAt: Date };

@Injectable()
export class MembershipPlansService {
  constructor(
    @InjectModel(MembershipPlan.name) private model: Model<MembershipPlanDocument>,
    private membershipsService: MembershipsService,
    private usersService: UsersService,
  ) {}

  async list(filters: { status?: string; templateId?: string }): Promise<PlanResponseDto[]> {
    const query: Record<string, unknown> = {};
    if (filters.status) query.status = filters.status;
    if (filters.templateId) query.templateId = filters.templateId;
    const plans = await this.model.find(query).sort({ name: 1 }).exec();
    const templates = await this.membershipsService.listAll();
    const tById = new Map(templates.map((t) => [t._id.toString(), t]));
    const counts = await this.usersService.countsByMembershipPlan(plans.map((p) => p._id.toString()));
    return plans
      .map((p) => {
        const template = tById.get(p.templateId.toString());
        if (!template) return null;
        return this.toDto(p as unknown as PlanWithTimestamps, template, counts.get(p._id.toString()) ?? 0);
      })
      .filter((d): d is PlanResponseDto => d !== null);
  }

  async getById(id: string): Promise<PlanResponseDto> {
    const plan = await this.model.findById(id).exec();
    if (!plan) throw new NotFoundException('Membership plan not found');
    const template = await this.membershipsService.findById(plan.templateId.toString());
    if (!template) throw new NotFoundException('Membership plan not found');
    const members = await this.usersService.findByMembershipPlan(id);
    return this.toDto(plan as unknown as PlanWithTimestamps, template, members.length, members);
  }

  async create(dto: CreatePlanDto): Promise<PlanResponseDto> {
    const template = await this.membershipsService.findById(dto.templateId);
    if (!template) throw new BadRequestException('Invalid membership template');
    try {
      const plan = await this.model.create(dto);
      return this.toDto(plan as unknown as PlanWithTimestamps, template, 0);
    } catch (err) {
      if (err instanceof MongoServerError && err.code === 11000) {
        throw new ConflictException('Membership plan name already in use');
      }
      throw err;
    }
  }

  async update(id: string, dto: UpdatePlanDto): Promise<PlanResponseDto> {
    const existing = await this.model.findById(id).exec();
    if (!existing) throw new NotFoundException('Membership plan not found');
    try {
      const updated = await this.model.findByIdAndUpdate(id, dto, { new: true }).exec();
      if (!updated) throw new NotFoundException('Membership plan not found');
      const template = await this.membershipsService.findById(updated.templateId.toString());
      if (!template) throw new NotFoundException('Membership plan not found');
      const memberCount = (await this.usersService.countsByMembershipPlan([id])).get(id) ?? 0;
      return this.toDto(updated as unknown as PlanWithTimestamps, template, memberCount);
    } catch (err) {
      if (err instanceof MongoServerError && err.code === 11000) {
        throw new ConflictException('Membership plan name already in use');
      }
      throw err;
    }
  }

  async findSummaryById(id: string): Promise<{
    id: string;
    name: string;
    baseType: MembershipTypeSlug;
    price: number;
    billingInterval: 'monthly' | 'annual';
    credits: number;
    status: 'active' | 'inactive';
  } | null> {
    const plan = await this.model.findById(id).exec();
    if (!plan) return null;
    const template = await this.membershipsService.findById(plan.templateId.toString());
    if (!template) return null;
    return {
      id: plan._id.toString(),
      name: plan.name,
      baseType: template.slug,
      price: plan.price,
      billingInterval: plan.billingInterval,
      credits: plan.credits,
      status: plan.status,
    };
  }

  // Compact lookup for MembersService: existence + status + base type + pin requirement.
  async findForMember(
    planId: string,
  ): Promise<{ id: string; name: string; baseType: MembershipTypeSlug; status: PlanStatus; requiresRemoteLockPin: boolean } | null> {
    const plan = await this.model.findById(planId).exec();
    if (!plan) return null;
    const template = await this.membershipsService.findById(plan.templateId.toString());
    if (!template) return null;
    return {
      id: plan._id.toString(),
      name: plan.name,
      baseType: template.slug,
      status: plan.status,
      requiresRemoteLockPin: template.requiresRemoteLockPin,
    };
  }

  private toDto(
    plan: PlanWithTimestamps,
    template: MembershipTypeDocument,
    memberCount: number,
    members?: UserDocument[],
  ): PlanResponseDto {
    return {
      id: plan._id.toString(),
      name: plan.name,
      template: { id: template._id.toString(), name: template.name, baseType: template.slug },
      price: plan.price,
      billingInterval: plan.billingInterval,
      credits: plan.credits,
      description: plan.description,
      status: plan.status,
      memberCount,
      ...(members
        ? {
            members: members.map((m) => ({
              id: m._id.toString(),
              firstName: m.firstName,
              lastName: m.lastName,
              email: m.email,
            })),
          }
        : {}),
      createdAt: plan.createdAt.toISOString(),
    };
  }
}
