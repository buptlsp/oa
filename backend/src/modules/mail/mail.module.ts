import { Module } from '@nestjs/common';
import { ResumesModule } from '../resumes/resumes.module';
import { ImapMailPullerService } from './imap-mail-puller.service';
import { MailPullScheduler } from './mail-pull.scheduler';
import { MailTaskController } from './mail-task.controller';
import { MailTaskService } from './mail-task.service';

@Module({
  imports: [ResumesModule],
  controllers: [MailTaskController],
  providers: [ImapMailPullerService, MailTaskService, MailPullScheduler],
  exports: [ImapMailPullerService],
})
export class MailModule {}
