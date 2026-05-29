import { Injectable, NotFoundException } from '@nestjs/common';
import { UsersService } from '../users/users.service';
import { MembershipPlansService } from '../membership-plans/membership-plans.service';
import { LocationsService } from '../locations/locations.service';
import type { UserDocument } from '../users/schemas/user.schema';

export interface MemberProfileDto {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  membershipPlan: {
    id: string;
    name: string;
    baseType: 'virtual' | 'standard' | 'full_day';
    price: number;
    billingInterval: 'monthly' | 'annual';
    credits: number;
    status: 'active' | 'inactive';
  } | null;
  homeLocation: { id: string; name: string; address: string } | null;
  createdAt: string;
}

type UserWithTimestamps = UserDocument & { createdAt: Date };

@Injectable()
export class PortalService {
  constructor(
    private usersService: UsersService,
    private plansService: MembershipPlansService,
    private locationsService: LocationsService,
  ) {}

  getProfile(user: UserDocument): Promise<MemberProfileDto> {
    return this.buildProfile(user);
  }

  async updatePhone(user: UserDocument, phone: string): Promise<MemberProfileDto> {
    const updated = await this.usersService.updateProfile(user._id.toString(), { phone });
    if (!updated) throw new NotFoundException('Member not found');
    return this.buildProfile(updated);
  }

  private async buildProfile(user: UserDocument): Promise<MemberProfileDto> {
    const plan = user.membershipPlanId
      ? await this.plansService.findSummaryById(user.membershipPlanId.toString())
      : null;
    const loc = user.homeLocationId
      ? await this.locationsService.findById(user.homeLocationId.toString())
      : null;
    const u = user as UserWithTimestamps;
    return {
      id: u._id.toString(),
      firstName: u.firstName,
      lastName: u.lastName,
      email: u.email,
      phone: u.phone,
      membershipPlan: plan,
      homeLocation: loc ? { id: loc._id.toString(), name: loc.name, address: loc.address } : null,
      createdAt: u.createdAt.toISOString(),
    };
  }
}
