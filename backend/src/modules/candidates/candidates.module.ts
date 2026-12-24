import { Module } from '@nestjs/common';
import { CandidateStageService } from './candidate-stage.service';
import { CandidatesController } from './candidates.controller';
import { CandidatesService } from './candidates.service';

@Module({
  controllers: [CandidatesController],
  providers: [CandidatesService, CandidateStageService],
  exports: [CandidatesService, CandidateStageService],
})
export class CandidatesModule {}
