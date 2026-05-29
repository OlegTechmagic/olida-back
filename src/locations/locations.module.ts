import { Module, forwardRef } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { MulterModule } from '@nestjs/platform-express';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { diskStorage } from 'multer';
import { randomUUID } from 'crypto';
import { mkdirSync } from 'fs';
import * as path from 'path';
import { Location, LocationSchema } from './schemas/location.schema';
import { LocationsService } from './locations.service';
import { LocationsController } from './locations.controller';
import { UsersModule } from '../users/users.module';
import { RoomsModule } from '../rooms/rooms.module';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Location.name, schema: LocationSchema }]),
    UsersModule,
    forwardRef(() => RoomsModule),
    ConfigModule,
    MulterModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const root = path.resolve(process.cwd(), config.get<string>('uploadDir') ?? 'uploads');
        const tmp = path.join(root, '.tmp');
        return {
          storage: diskStorage({
            destination: (_req, _file, cb) => {
              mkdirSync(tmp, { recursive: true });
              cb(null, tmp);
            },
            filename: (_req, _file, cb) => cb(null, randomUUID()),
          }),
          limits: { files: 10 },
        };
      },
    }),
  ],
  controllers: [LocationsController],
  providers: [LocationsService],
  exports: [LocationsService, MongooseModule],
})
export class LocationsModule {}
