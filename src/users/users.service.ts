import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import * as bcrypt from 'bcrypt';
import { User, UserDocument, UserRole } from './schemas/user.schema';

export interface CreateUserData {
  email: string;
  passwordHash: string;
  role: UserRole;
  firstName: string;
  lastName: string;
  locationIds?: string[];
  membershipTypeId?: string | null;
  membershipPlanId?: string | null;
  homeLocationId?: string | null;
  phone?: string | null;
  remoteLockPin?: string | null;
  passwordResetToken?: string | null;
  passwordResetExpiresAt?: Date | null;
}

export interface FindAllFilters {
  search?: string;
  status?: string;
  locationId?: string;
  scopedLocationIds?: string[]; // when set, restrict to homeLocationId IN this list (region_admin scope)
}

@Injectable()
export class UsersService {
  constructor(@InjectModel(User.name) private userModel: Model<UserDocument>) {}

  findByEmail(email: string): Promise<UserDocument | null> {
    return this.userModel.findOne({ email: email.toLowerCase() }).exec();
  }

  findById(id: string): Promise<UserDocument | null> {
    return this.userModel.findById(id).exec();
  }

  create(data: CreateUserData): Promise<UserDocument> {
    return this.userModel.create(data);
  }

  async updatePasswordResetToken(
    userId: string,
    tokenHash: string,
    expiresAt: Date,
  ): Promise<void> {
    await this.userModel
      .findByIdAndUpdate(userId, { passwordResetToken: tokenHash, passwordResetExpiresAt: expiresAt })
      .exec();
  }

  async clearPasswordResetToken(userId: string): Promise<void> {
    await this.userModel
      .findByIdAndUpdate(userId, { passwordResetToken: null, passwordResetExpiresAt: null })
      .exec();
  }

  async updatePassword(userId: string, passwordHash: string): Promise<void> {
    await this.userModel.findByIdAndUpdate(userId, { passwordHash }).exec();
  }

  async updateRefreshToken(userId: string, tokenHash: string | null): Promise<void> {
    await this.userModel.findByIdAndUpdate(userId, { refreshTokenHash: tokenHash }).exec();
  }

  async findByIdAndVerifyRefreshToken(
    userId: string,
    token: string,
  ): Promise<UserDocument | null> {
    const user = await this.findById(userId);
    if (!user?.refreshTokenHash) return null;
    const isValid = await bcrypt.compare(token, user.refreshTokenHash);
    return isValid ? user : null;
  }

  findByResetToken(tokenHash: string): Promise<UserDocument | null> {
    return this.userModel
      .findOne({ passwordResetToken: tokenHash, passwordResetExpiresAt: { $gt: new Date() } })
      .exec();
  }

  findAll(filters: FindAllFilters): Promise<UserDocument[]> {
    const query: Record<string, unknown> = { role: 'member' };
    if (filters.search) {
      const escaped = filters.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      query.$or = [{ firstName: regex }, { lastName: regex }, { email: regex }];
    }
    if (filters.status) query.isActive = filters.status === 'active';
    if (filters.locationId) query.homeLocationId = filters.locationId;
    if (filters.scopedLocationIds && filters.scopedLocationIds.length > 0) {
      query.homeLocationId = { ...(query.homeLocationId ? { $eq: query.homeLocationId } : {}), $in: filters.scopedLocationIds };
    }
    return this.userModel.find(query).sort({ createdAt: -1 }).exec();
  }

  updateProfile(
    userId: string,
    data: {
      firstName?: string;
      lastName?: string;
      email?: string;
      phone?: string | null;
      membershipTypeId?: string | null;
      membershipPlanId?: string | null;
      homeLocationId?: string | null;
      remoteLockPin?: string | null;
    },
  ): Promise<UserDocument | null> {
    return this.userModel.findByIdAndUpdate(userId, data, { new: true }).exec();
  }

  setStatus(userId: string, isActive: boolean): Promise<UserDocument | null> {
    return this.userModel.findByIdAndUpdate(userId, { isActive }, { new: true }).exec();
  }

  findActiveMembersByLocation(locationId: string): Promise<UserDocument[]> {
    return this.userModel
      .find({ role: 'member', isActive: true, homeLocationId: locationId })
      .exec();
  }

  findByMembershipPlan(planId: string): Promise<UserDocument[]> {
    return this.userModel.find({ role: 'member', membershipPlanId: planId }).sort({ createdAt: -1 }).exec();
  }

  async countsByMembershipPlan(planIds: string[]): Promise<Map<string, number>> {
    if (planIds.length === 0) return new Map();
    const ids = planIds.filter((id) => Types.ObjectId.isValid(id)).map((id) => new Types.ObjectId(id));
    const rows = await this.userModel.aggregate<{ _id: Types.ObjectId; count: number }>([
      { $match: { role: 'member', membershipPlanId: { $in: ids } } },
      { $group: { _id: '$membershipPlanId', count: { $sum: 1 } } },
    ]);
    const map = new Map<string, number>();
    for (const id of planIds) map.set(id, 0);
    for (const row of rows) map.set(row._id.toString(), row.count);
    return map;
  }
}
