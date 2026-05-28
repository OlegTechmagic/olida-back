import { IsEmail, IsEnum, IsString, MinLength } from 'class-validator';
import type { UserRole } from '../../users/schemas/user.schema';

export class CreateMemberDto {
  @IsString()
  firstName: string;

  @IsString()
  lastName: string;

  @IsEmail()
  email: string;

  @IsEnum(['member', 'region_admin', 'super_admin'])
  role: UserRole;

  @IsString()
  @MinLength(8)
  password: string;
}
