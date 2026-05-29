import {
  Controller, Get, Post, Patch, Delete, Body, Param, Query,
  UseGuards, UseInterceptors, UploadedFiles, HttpCode, HttpStatus,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { LocationsService } from './locations.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { CreateLocationDto } from './dto/create-location.dto';
import { UpdateLocationDto } from './dto/update-location.dto';
import type { UserDocument } from '../users/schemas/user.schema';

@Controller('admin/locations')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('super_admin', 'region_admin')
export class LocationsController {
  constructor(private locationsService: LocationsService) {}

  @Get()
  list(@CurrentUser() currentUser: UserDocument) {
    return this.locationsService.listForUser(currentUser);
  }

  @Get(':id')
  getOne(
    @Param('id') id: string,
    @CurrentUser() currentUser: UserDocument,
    @Query('include') include?: string,
  ) {
    return this.locationsService.getForUser(id, currentUser, include === 'rooms');
  }

  @Post()
  @Roles('super_admin')
  @HttpCode(HttpStatus.CREATED)
  create(@Body() dto: CreateLocationDto) {
    return this.locationsService.create(dto);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateLocationDto,
    @CurrentUser() currentUser: UserDocument,
  ) {
    return this.locationsService.update(id, dto, currentUser);
  }

  @Delete(':id')
  @Roles('super_admin')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id') id: string) {
    await this.locationsService.remove(id);
  }

  @Post(':id/photos')
  @UseInterceptors(FilesInterceptor('files', 10))
  uploadPhotos(
    @Param('id') id: string,
    @UploadedFiles() files: Express.Multer.File[],
    @CurrentUser() currentUser: UserDocument,
  ) {
    return this.locationsService.addPhotos(id, files ?? [], currentUser);
  }

  @Delete(':id/photos/:filename')
  removePhoto(
    @Param('id') id: string,
    @Param('filename') filename: string,
    @CurrentUser() currentUser: UserDocument,
  ) {
    return this.locationsService.removePhoto(id, filename, currentUser);
  }
}
