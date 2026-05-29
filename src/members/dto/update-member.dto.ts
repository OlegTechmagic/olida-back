import { IsBoolean, IsEmail, IsMongoId, IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateMemberDto {
  @IsOptional() @IsString() @MaxLength(100)
  firstName?: string;

  @IsOptional() @IsString() @MaxLength(100)
  lastName?: string;

  @IsOptional() @IsEmail()
  email?: string;

  @IsOptional() @IsString() @MaxLength(40)
  phone?: string | null;

  @IsOptional() @IsMongoId()
  membershipPlanId?: string;

  @IsOptional() @IsMongoId()
  homeLocationId?: string;
}

export class UpdateMemberStatusDto {
  @IsBoolean()
  isActive: boolean;
}
