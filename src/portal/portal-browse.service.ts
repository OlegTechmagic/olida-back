import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LocationsService } from '../locations/locations.service';
import { RoomsService } from '../rooms/rooms.service';
import type { Amenity, OperatingHoursEntry } from '../locations/schemas/location.schema';

export interface BrowsePhoto {
  filename: string;
  url: string;
}

export interface BrowseRoomDto {
  id: string;
  name: string;
  description: string;
  type: 'interior' | 'window' | 'suite' | 'group';
  hourlyRate: number;
  dailyRate: number;
  isFullDayAvailable: boolean;
}

export interface BrowseLocationListDto {
  id: string;
  name: string;
  address: string;
  amenities: Amenity[];
  photos: BrowsePhoto[];
  roomCount: number;
}

export interface BrowseLocationDetailDto {
  id: string;
  name: string;
  address: string;
  contactPhone: string | null;
  contactEmail: string | null;
  operatingHours: OperatingHoursEntry[];
  amenities: Amenity[];
  photos: BrowsePhoto[];
  rooms: BrowseRoomDto[];
}

@Injectable()
export class PortalBrowseService {
  constructor(
    private locationsService: LocationsService,
    private roomsService: RoomsService,
    private configService: ConfigService,
  ) {}

  async listLocations(): Promise<BrowseLocationListDto[]> {
    const locs = await this.locationsService.listVisible();
    const ids = locs.map((l) => l._id.toString());
    const counts = await this.roomsService.countsVisibleByLocation(ids);
    return locs.map((l) => {
      const id = l._id.toString();
      return {
        id,
        name: l.name,
        address: l.address,
        amenities: l.amenities,
        photos: this.buildPhotos(id, l.photoFilenames),
        roomCount: counts.get(id) ?? 0,
      };
    });
  }

  async getLocation(id: string): Promise<BrowseLocationDetailDto> {
    const loc = await this.locationsService.findVisibleById(id);
    if (!loc) throw new NotFoundException('Location not found');
    const locId = loc._id.toString();
    const rooms = await this.roomsService.findVisibleByLocationId(locId);
    return {
      id: locId,
      name: loc.name,
      address: loc.address,
      contactPhone: loc.contactPhone,
      contactEmail: loc.contactEmail,
      operatingHours: loc.operatingHours,
      amenities: loc.amenities,
      photos: this.buildPhotos(locId, loc.photoFilenames),
      rooms: rooms.map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description,
        type: r.type,
        hourlyRate: r.hourlyRate,
        dailyRate: r.dailyRate,
        isFullDayAvailable: r.isFullDayAvailable,
      })),
    };
  }

  private buildPhotos(locationId: string, filenames: string[]): BrowsePhoto[] {
    const base = this.configService.get<string>('publicFilesBase') ?? 'http://localhost:3000';
    return filenames.map((filename) => ({
      filename,
      url: `${base}/uploads/locations/${locationId}/${filename}`,
    }));
  }
}
