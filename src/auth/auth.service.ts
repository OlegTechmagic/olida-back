import { Injectable, BadRequestException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { Response } from 'express';
import * as bcrypt from 'bcrypt';
import { createHash, randomUUID } from 'crypto';
import { UsersService } from '../users/users.service';
import { UserDocument } from '../users/schemas/user.schema';
import { JwtPayload } from './strategies/jwt.strategy';

const BCRYPT_ROUNDS = 12;

export interface AuthResponse {
  accessToken: string;
  user: {
    id: string;
    email: string;
    role: string;
    locationIds: string[];
    firstName: string;
    lastName: string;
  };
}

@Injectable()
export class AuthService {
  constructor(
    private usersService: UsersService,
    private jwtService: JwtService,
    private configService: ConfigService,
  ) {}

  async validateUser(email: string, password: string): Promise<UserDocument | null> {
    const user = await this.usersService.findByEmail(email);
    if (!user || !user.isActive) return null;
    const isMatch = await bcrypt.compare(password, user.passwordHash);
    return isMatch ? user : null;
  }

  async login(user: UserDocument, res: Response): Promise<AuthResponse> {
    const payload: JwtPayload = {
      sub: user._id.toString(),
      email: user.email,
      role: user.role,
      locationIds: user.locationIds.map((id) => id.toString()),
      firstName: user.firstName,
      lastName: user.lastName,
    };
    const accessToken = this.jwtService.sign(payload);
    const refreshToken = randomUUID();
    const refreshTokenHash = await bcrypt.hash(refreshToken, BCRYPT_ROUNDS);
    await this.usersService.updateRefreshToken(user._id.toString(), refreshTokenHash);
    const refreshTtlMs = (this.configService.get<number>('jwt.refreshTtl') ?? 604800) * 1000;
    res.cookie('refresh_token', refreshToken, {
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
      maxAge: refreshTtlMs,
    });
    return {
      accessToken,
      user: {
        id: user._id.toString(),
        email: user.email,
        role: user.role,
        locationIds: user.locationIds.map((id) => id.toString()),
        firstName: user.firstName,
        lastName: user.lastName,
      },
    };
  }

  async logout(userId: string, res: Response): Promise<void> {
    await this.usersService.updateRefreshToken(userId, null);
    res.clearCookie('refresh_token');
  }

  async refresh(user: UserDocument, res: Response): Promise<{ accessToken: string }> {
    const payload: JwtPayload = {
      sub: user._id.toString(),
      email: user.email,
      role: user.role,
      locationIds: user.locationIds.map((id) => id.toString()),
      firstName: user.firstName,
      lastName: user.lastName,
    };
    const accessToken = this.jwtService.sign(payload);
    const newRefreshToken = randomUUID();
    const newRefreshTokenHash = await bcrypt.hash(newRefreshToken, BCRYPT_ROUNDS);
    await this.usersService.updateRefreshToken(user._id.toString(), newRefreshTokenHash);
    const refreshTtlMs = (this.configService.get<number>('jwt.refreshTtl') ?? 604800) * 1000;
    res.cookie('refresh_token', newRefreshToken, {
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
      maxAge: refreshTtlMs,
    });
    return { accessToken };
  }

  async forgotPassword(email: string): Promise<{ message: string }> {
    const message = 'If that email is registered, a reset link has been sent.';
    const user = await this.usersService.findByEmail(email);
    if (!user) return { message };
    const rawToken = randomUUID();
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
    await this.usersService.updatePasswordResetToken(user._id.toString(), tokenHash, expiresAt);
    const webOrigin = this.configService.get<string>('webOrigin') ?? 'http://localhost:5173';
    console.log(`[PASSWORD RESET] ${webOrigin}/reset-password?token=${rawToken}`);
    return { message };
  }

  async resetPassword(rawToken: string, newPassword: string): Promise<{ success: boolean; message: string }> {
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const user = await this.usersService.findByResetToken(tokenHash);
    if (!user) return { success: false, message: 'Invalid or expired reset token.' };
    const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    await this.usersService.updatePassword(user._id.toString(), passwordHash);
    await this.usersService.clearPasswordResetToken(user._id.toString());
    return { success: true, message: 'Password updated successfully.' };
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string): Promise<void> {
    const user = await this.usersService.findById(userId);
    if (!user) throw new BadRequestException('Current password is incorrect');
    const isMatch = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!isMatch) throw new BadRequestException('Current password is incorrect');
    const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    await this.usersService.updatePassword(userId, passwordHash);
  }
}
