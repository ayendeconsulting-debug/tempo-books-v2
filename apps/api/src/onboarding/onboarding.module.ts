import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OnboardingProgress } from './onboarding-progress.entity';
import { UserPageTip } from './user-page-tip.entity';
import { OnboardingService } from './onboarding.service';
import { OnboardingController } from './onboarding.controller';

/** Phase 40.10 — global so Ask Tempo, journeys, admin and imports can read setup progress. */
@Global()
@Module({
  imports: [TypeOrmModule.forFeature([OnboardingProgress, UserPageTip])],
  controllers: [OnboardingController],
  providers: [OnboardingService],
  exports: [OnboardingService],
})
export class OnboardingModule {}
