import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import * as bcrypt from 'bcrypt';
import { User, UserDocument, UserRole } from './schemas/user.schema';

@Injectable()
export class UsersService {
  constructor(@InjectModel(User.name) private userModel: Model<UserDocument>) {}

  findByEmail(email: string): Promise<UserDocument | null> {
    return this.userModel.findOne({ email: email.toLowerCase() }).exec();
  }

  findById(id: string): Promise<UserDocument | null> {
    return this.userModel.findById(id).exec();
  }

  create(data: {
    email: string;
    passwordHash: string;
    role: UserRole;
    firstName: string;
    lastName: string;
    regionIds?: string[];
  }): Promise<UserDocument> {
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

  findAll(filters: { search?: string; role?: string; status?: string }): Promise<UserDocument[]> {
    const query: Record<string, unknown> = {};
    if (filters.search) {
      const escaped = filters.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      query.$or = [{ firstName: regex }, { lastName: regex }, { email: regex }];
    }
    if (filters.role) query.role = filters.role;
    if (filters.status) query.isActive = filters.status === 'active';
    return this.userModel.find(query).sort({ createdAt: -1 }).exec();
  }

  updateProfile(
    userId: string,
    data: { firstName?: string; lastName?: string; email?: string; role?: string },
  ): Promise<UserDocument | null> {
    return this.userModel.findByIdAndUpdate(userId, data, { new: true }).exec();
  }

  setStatus(userId: string, isActive: boolean): Promise<UserDocument | null> {
    return this.userModel.findByIdAndUpdate(userId, { isActive }, { new: true }).exec();
  }
}
