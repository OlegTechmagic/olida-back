import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { MembershipPlan, MembershipPlanSchema } from './schemas/membership-plan.schema';
import { MembershipPlansService } from './membership-plans.service';
import { MembershipsModule } from '../memberships/memberships.module';
import { UsersModule } from '../users/users.module';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: MembershipPlan.name, schema: MembershipPlanSchema }]),
    MembershipsModule,
    UsersModule,
  ],
  // TODO(Task 6): add controllers: [MembershipPlansController]
  providers: [MembershipPlansService],
  exports: [MembershipPlansService, MongooseModule],
})
export class MembershipPlansModule {}
