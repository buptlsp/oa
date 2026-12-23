import { Module } from '@nestjs/common';
import { ResumesController } from './resumes.controller';
import { ResumeParseService } from './resume-parse.service';
import { ResumesService } from './resumes.service';

@Module({
  controllers: [ResumesController],
  providers: [ResumesService, ResumeParseService],
  exports: [ResumesService, ResumeParseService],
})
export class ResumesModule {}
