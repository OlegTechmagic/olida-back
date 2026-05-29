import {
  Injectable,
  Inject,
  forwardRef,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { MongoServerError } from 'mongodb';
import { Room, RoomDocument } from './schemas/room.schema';
import { LocationsService } from '../locations/locations.service';
import type { UserDocument } from '../users/schemas/user.schema';
import type { CreateRoomDto } from './dto/create-room.dto';
import type { UpdateRoomDto } from './dto/update-room.dto';

export interface RoomResponseDto {
  id: string;
  locationId: string;
  name: string;
  description: string;
  type: 'interior' | 'window' | 'suite' | 'group';
  hourlyRate: number;
  dailyRate: number;
  isVisible: boolean;
  isFullDayAvailable: boolean;
  createdAt: string;
}

type RoomWithTimestamps = RoomDocument & { createdAt: Date };

@Injectable()
export class RoomsService {
  constructor(
    @InjectModel(Room.name) private model: Model<RoomDocument>,
    @Inject(forwardRef(() => LocationsService))
    private locationsService: LocationsService,
  ) {}

  async listForLocation(locationId: string, currentUser: UserDocument): Promise<RoomResponseDto[]> {
    await this.locationsService.assertManageable(currentUser, locationId);
    return this.findByLocationId(locationId);
  }

  // Internal: caller has already authorized access to the location.
  async findByLocationId(locationId: string): Promise<RoomResponseDto[]> {
    const rooms = await this.model.find({ locationId }).sort({ createdAt: 1 }).exec();
    return rooms.map((r) => this.toDto(r as unknown as RoomWithTimestamps));
  }

  // Internal: batch room counts keyed by locationId string.
  async countsByLocation(locationIds: string[]): Promise<Map<string, number>> {
    if (locationIds.length === 0) return new Map();
    const ids = locationIds
      .filter((id) => Types.ObjectId.isValid(id))
      .map((id) => new Types.ObjectId(id));
    const rows = await this.model.aggregate<{ _id: Types.ObjectId; count: number }>([
      { $match: { locationId: { $in: ids } } },
      { $group: { _id: '$locationId', count: { $sum: 1 } } },
    ]);
    const map = new Map<string, number>();
    for (const id of locationIds) map.set(id, 0);
    for (const row of rows) map.set(row._id.toString(), row.count);
    return map;
  }

  async create(
    locationId: string,
    dto: CreateRoomDto,
    currentUser: UserDocument,
  ): Promise<RoomResponseDto> {
    await this.locationsService.assertManageable(currentUser, locationId);
    try {
      const room = await this.model.create({ ...dto, locationId });
      return this.toDto(room as unknown as RoomWithTimestamps);
    } catch (err) {
      if (err instanceof MongoServerError && err.code === 11000) {
        throw new ConflictException('Room name already in use at this location');
      }
      throw err;
    }
  }

  async update(id: string, dto: UpdateRoomDto, currentUser: UserDocument): Promise<RoomResponseDto> {
    const room = await this.model.findById(id).exec();
    if (!room) throw new NotFoundException('Room not found');
    await this.locationsService.assertManageable(currentUser, room.locationId.toString());
    try {
      const updated = await this.model.findByIdAndUpdate(id, dto, { new: true }).exec();
      if (!updated) throw new NotFoundException('Room not found');
      return this.toDto(updated as unknown as RoomWithTimestamps);
    } catch (err) {
      if (err instanceof MongoServerError && err.code === 11000) {
        throw new ConflictException('Room name already in use at this location');
      }
      throw err;
    }
  }

  async remove(id: string, currentUser: UserDocument): Promise<void> {
    const room = await this.model.findById(id).exec();
    if (!room) throw new NotFoundException('Room not found');
    await this.locationsService.assertManageable(currentUser, room.locationId.toString());
    await this.model.deleteOne({ _id: id }).exec();
  }

  // Internal: visible rooms for a location (member-facing browse).
  async findVisibleByLocationId(locationId: string): Promise<RoomResponseDto[]> {
    const rooms = await this.model
      .find({ locationId, isVisible: true })
      .sort({ createdAt: 1 })
      .exec();
    return rooms.map((r) => this.toDto(r as unknown as RoomWithTimestamps));
  }

  // Internal: fetch a single visible room by id (member-facing).
  async findVisibleById(id: string): Promise<RoomResponseDto | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    const room = await this.model.findOne({ _id: id, isVisible: true }).exec();
    return room ? this.toDto(room as unknown as RoomWithTimestamps) : null;
  }

  // Internal: batch counts of VISIBLE rooms keyed by locationId string.
  async countsVisibleByLocation(locationIds: string[]): Promise<Map<string, number>> {
    if (locationIds.length === 0) return new Map();
    const ids = locationIds
      .filter((id) => Types.ObjectId.isValid(id))
      .map((id) => new Types.ObjectId(id));
    const rows = await this.model.aggregate<{ _id: Types.ObjectId; count: number }>([
      { $match: { isVisible: true, locationId: { $in: ids } } },
      { $group: { _id: '$locationId', count: { $sum: 1 } } },
    ]);
    const map = new Map<string, number>();
    for (const id of locationIds) map.set(id, 0);
    for (const row of rows) map.set(row._id.toString(), row.count);
    return map;
  }

  // Internal cascade: caller has already authorized the parent location delete.
  async deleteByLocation(locationId: string): Promise<void> {
    await this.model.deleteMany({ locationId }).exec();
  }

  private toDto(room: RoomWithTimestamps): RoomResponseDto {
    return {
      id: room._id.toString(),
      locationId: room.locationId.toString(),
      name: room.name,
      description: room.description,
      type: room.type,
      hourlyRate: room.hourlyRate,
      dailyRate: room.dailyRate,
      isVisible: room.isVisible,
      isFullDayAvailable: room.isFullDayAvailable,
      createdAt: room.createdAt.toISOString(),
    };
  }
}
