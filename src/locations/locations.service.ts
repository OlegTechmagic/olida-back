import {
  Injectable,
  Inject,
  forwardRef,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ConfigService } from '@nestjs/config';
import { Model } from 'mongoose';
import { MongoServerError } from 'mongodb';
import { randomUUID } from 'crypto';
import * as path from 'path';
import * as fs from 'fs/promises';
import { Location, LocationDocument, OperatingHoursEntry, Amenity } from './schemas/location.schema';
import { UsersService } from '../users/users.service';
import { RoomsService, RoomResponseDto } from '../rooms/rooms.service';
import type { UserDocument } from '../users/schemas/user.schema';
import type { CreateLocationDto } from './dto/create-location.dto';
import type { UpdateLocationDto } from './dto/update-location.dto';

const MAX_PHOTOS = 20;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export interface LocationPhotoDto {
  filename: string;
  url: string;
}

export interface LocationResponseDto {
  id: string;
  name: string;
  address: string;
  contactPhone: string | null;
  contactEmail: string | null;
  operatingHours: OperatingHoursEntry[];
  amenities: Amenity[];
  photos: LocationPhotoDto[];
  isVisible: boolean;
  roomCount: number;
  rooms?: RoomResponseDto[];
  createdAt: string;
}

type LocationWithTimestamps = LocationDocument & { createdAt: Date };

@Injectable()
export class LocationsService {
  constructor(
    @InjectModel(Location.name) private model: Model<LocationDocument>,
    private configService: ConfigService,
    private usersService: UsersService,
    @Inject(forwardRef(() => RoomsService)) private roomsService: RoomsService,
  ) {}

  // ----- existing surface (unchanged behavior) -----
  listAll(): Promise<LocationDocument[]> {
    return this.model.find().sort({ name: 1 }).exec();
  }

  findById(id: string): Promise<LocationDocument | null> {
    return this.model.findById(id).exec();
  }

  listVisible(): Promise<LocationDocument[]> {
    return this.model.find({ isVisible: true }).sort({ name: 1 }).exec();
  }

  findVisibleById(id: string): Promise<LocationDocument | null> {
    return this.model.findOne({ _id: id, isVisible: true }).exec();
  }

  // ----- region-scope helpers -----
  private isRegionScoped(currentUser: UserDocument): boolean {
    return currentUser.role === 'region_admin';
  }

  private allowedIds(currentUser: UserDocument): string[] {
    return currentUser.locationIds.map((id) => id.toString());
  }

  private async findManageable(currentUser: UserDocument, id: string): Promise<LocationDocument> {
    const loc = await this.model.findById(id).exec();
    if (!loc) throw new NotFoundException('Location not found');
    if (this.isRegionScoped(currentUser) && !this.allowedIds(currentUser).includes(id)) {
      throw new ForbiddenException('Not allowed to manage this location');
    }
    return loc;
  }

  // Consumed by RoomsService.
  async assertManageable(currentUser: UserDocument, locationId: string): Promise<void> {
    await this.findManageable(currentUser, locationId);
  }

  // ----- reads -----
  async listForUser(currentUser: UserDocument): Promise<LocationResponseDto[]> {
    const filter = this.isRegionScoped(currentUser)
      ? { _id: { $in: this.allowedIds(currentUser) } }
      : {};
    const docs = await this.model.find(filter).sort({ name: 1 }).exec();
    const ids = docs.map((d) => d._id.toString());
    const counts = await this.roomsService.countsByLocation(ids);
    return docs.map((d) => this.toDto(d as unknown as LocationWithTimestamps, counts.get(d._id.toString()) ?? 0));
  }

  async getForUser(
    id: string,
    currentUser: UserDocument,
    includeRooms: boolean,
  ): Promise<LocationResponseDto> {
    const loc = await this.findManageable(currentUser, id);
    const counts = await this.roomsService.countsByLocation([id]);
    const rooms = includeRooms ? await this.roomsService.findByLocationId(id) : undefined;
    return this.toDto(loc as unknown as LocationWithTimestamps, counts.get(id) ?? 0, rooms);
  }

  // ----- writes -----
  async create(dto: CreateLocationDto): Promise<LocationResponseDto> {
    try {
      const loc = await this.model.create(dto);
      return this.toDto(loc as unknown as LocationWithTimestamps, 0);
    } catch (err) {
      if (err instanceof MongoServerError && err.code === 11000) {
        throw new ConflictException('Location name already in use');
      }
      throw err;
    }
  }

  async update(
    id: string,
    dto: UpdateLocationDto,
    currentUser: UserDocument,
  ): Promise<LocationResponseDto> {
    await this.findManageable(currentUser, id);
    try {
      const updated = await this.model.findByIdAndUpdate(id, dto, { new: true }).exec();
      if (!updated) throw new NotFoundException('Location not found');
      const counts = await this.roomsService.countsByLocation([id]);
      return this.toDto(updated as unknown as LocationWithTimestamps, counts.get(id) ?? 0);
    } catch (err) {
      if (err instanceof MongoServerError && err.code === 11000) {
        throw new ConflictException('Location name already in use');
      }
      throw err;
    }
  }

  async remove(id: string): Promise<void> {
    const loc = await this.model.findById(id).exec();
    if (!loc) throw new NotFoundException('Location not found');

    const activeMembers = await this.usersService.findActiveMembersByLocation(id);
    if (activeMembers.length > 0) {
      throw new ConflictException({
        message: `Cannot delete: ${activeMembers.length} member(s) reference this location`,
        affectedMemberCount: activeMembers.length,
        affectedMemberEmails: activeMembers.slice(0, 5).map((m) => m.email),
      });
    }

    await this.roomsService.deleteByLocation(id);
    await fs.rm(this.locationDir(id), { recursive: true, force: true });
    await this.model.deleteOne({ _id: id }).exec();
  }

  // ----- photos -----
  async addPhotos(
    id: string,
    files: Array<{ path: string; mimetype: string; size: number }>,
    currentUser: UserDocument,
  ): Promise<LocationResponseDto> {
    const loc = await this.findManageable(currentUser, id);

    if (loc.photoFilenames.length + files.length > MAX_PHOTOS) {
      await this.cleanupTmp(files);
      throw new BadRequestException(`Maximum ${MAX_PHOTOS} photos per location`);
    }
    for (const file of files) {
      if (!EXT_BY_MIME[file.mimetype]) {
        await this.cleanupTmp(files);
        throw new BadRequestException('Unsupported image format');
      }
      if (file.size > MAX_PHOTO_BYTES) {
        await this.cleanupTmp(files);
        throw new BadRequestException('Photo exceeds 5 MB');
      }
    }

    await fs.mkdir(this.locationDir(id), { recursive: true });
    const added: string[] = [];
    for (const file of files) {
      const filename = `${randomUUID()}.${EXT_BY_MIME[file.mimetype]}`;
      await fs.rename(file.path, path.join(this.locationDir(id), filename));
      added.push(filename);
    }

    loc.photoFilenames.push(...added);
    await loc.save();
    const counts = await this.roomsService.countsByLocation([id]);
    return this.toDto(loc as unknown as LocationWithTimestamps, counts.get(id) ?? 0);
  }

  async removePhoto(
    id: string,
    filename: string,
    currentUser: UserDocument,
  ): Promise<LocationResponseDto> {
    const loc = await this.findManageable(currentUser, id);
    if (!loc.photoFilenames.includes(filename)) {
      throw new NotFoundException('Photo not found');
    }
    await fs.unlink(path.join(this.locationDir(id), filename)).catch(() => undefined);
    loc.photoFilenames = loc.photoFilenames.filter((f) => f !== filename);
    await loc.save();
    const counts = await this.roomsService.countsByLocation([id]);
    return this.toDto(loc as unknown as LocationWithTimestamps, counts.get(id) ?? 0);
  }

  // ----- helpers -----
  private uploadRoot(): string {
    const dir = this.configService.get<string>('uploadDir') ?? 'uploads';
    return path.resolve(process.cwd(), dir);
  }

  private locationDir(id: string): string {
    return path.join(this.uploadRoot(), 'locations', id);
  }

  private async cleanupTmp(files: Array<{ path: string }>): Promise<void> {
    await Promise.all(files.map((f) => fs.unlink(f.path).catch(() => undefined)));
  }

  private toDto(
    loc: LocationWithTimestamps,
    roomCount: number,
    rooms?: RoomResponseDto[],
  ): LocationResponseDto {
    const id = loc._id.toString();
    const base = this.configService.get<string>('publicFilesBase') ?? 'http://localhost:3000';
    return {
      id,
      name: loc.name,
      address: loc.address,
      contactPhone: loc.contactPhone,
      contactEmail: loc.contactEmail,
      operatingHours: loc.operatingHours,
      amenities: loc.amenities,
      photos: loc.photoFilenames.map((filename) => ({
        filename,
        url: `${base}/uploads/locations/${id}/${filename}`,
      })),
      isVisible: loc.isVisible,
      roomCount,
      ...(rooms ? { rooms } : {}),
      createdAt: loc.createdAt.toISOString(),
    };
  }
}
