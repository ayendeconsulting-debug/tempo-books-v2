import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ReferralPartner } from '../entities/referral-partner.entity';
import { ReferralEvent } from '../entities/referral-event.entity';
import { ReferralCommission } from '../entities/referral-commission.entity';
import { ReferralsService } from './referrals.service';
import { ReferralsController } from './referrals.controller';
import { CommandCenterModule } from '../command-center/command-center.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ReferralPartner,
      ReferralEvent,
      ReferralCommission,
    ]),
    CommandCenterModule,
  ],
  controllers: [ReferralsController],
  providers: [ReferralsService],
  exports: [ReferralsService],
})
export class ReferralsModule {}
