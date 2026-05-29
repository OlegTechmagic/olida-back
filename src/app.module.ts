import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { ServeStaticModule } from '@nestjs/serve-static';
import { join, resolve } from 'path';
import configuration from './config/configuration';
import { UsersModule } from './users/users.module';
import { AuthModule } from './auth/auth.module';
import { MembersModule } from './members/members.module';
import { LocationsModule } from './locations/locations.module';
import { MembershipsModule } from './memberships/memberships.module';
import { RoomsModule } from './rooms/rooms.module';
import { MembershipPlansModule } from './membership-plans/membership-plans.module';
import { PortalModule } from './portal/portal.module';
import { BookingsModule } from './bookings/bookings.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, load: [configuration] }),
    MongooseModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        uri: config.get<string>('mongodbUri'),
      }),
    }),
    ServeStaticModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => [
        {
          rootPath: join(resolve(process.cwd(), config.get<string>('uploadDir') ?? 'uploads')),
          serveRoot: '/uploads',
        },
      ],
    }),
    UsersModule,
    AuthModule,
    MembersModule,
    LocationsModule,
    MembershipsModule,
    RoomsModule,
    MembershipPlansModule,
    PortalModule,
    BookingsModule,
  ],
})
export class AppModule {}
