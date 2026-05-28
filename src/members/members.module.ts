import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { MembersService } from './members.service';
import { MembersController } from './members.controller';

@Module({
  imports: [UsersModule],
  providers: [MembersService],
  controllers: [MembersController],
})
export class MembersModule {}
