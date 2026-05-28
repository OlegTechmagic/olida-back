import { IsBoolean, IsEmail, IsEnum, IsOptional, IsString } from 'class-validator';
import type { UserRole } from '../../users/schemas/user.schema';

export class UpdateMemberDto {
  @IsOptional()
  @IsString()
  firstName?: string;

  @IsOptional()
  @IsString()
  lastName?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsEnum(['member', 'region_admin', 'super_admin'])
  role?: UserRole;
}

export class UpdateMemberStatusDto {
  @IsBoolean()
  isActive: boolean;
}
