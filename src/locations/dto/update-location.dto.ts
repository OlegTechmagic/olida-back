import { IsArray, IsBoolean, IsEmail, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { AMENITIES, Amenity, OperatingHoursEntry } from '../schemas/location.schema';
import { IsOperatingHours } from './operating-hours.validator';

export class UpdateLocationDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  contactPhone?: string | null;

  @IsOptional()
  @IsEmail()
  contactEmail?: string | null;

  @IsOptional()
  @IsOperatingHours()
  operatingHours?: OperatingHoursEntry[];

  @IsOptional()
  @IsArray()
  @IsIn(AMENITIES, { each: true })
  amenities?: Amenity[];

  @IsOptional()
  @IsBoolean()
  isVisible?: boolean;
}
