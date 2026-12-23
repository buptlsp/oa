import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { CronJob } from 'cron';
import { ImapMailPullerService } from './imap-mail-puller.service';

/** 邮箱定时拉取：cron 表达式来自环境变量 MAIL_PULL_CRON，默认每 5 分钟 */
@Injectable()
export class MailPullScheduler implements OnModuleInit {
  private readonly logger = new Logger(MailPullScheduler.name);

  constructor(
    private schedulerRegistry: SchedulerRegistry,
    private puller: ImapMailPullerService,
    private configService: ConfigService,
  ) {}

  onModuleInit() {
    const cron = this.configService.get<string>('MAIL_PULL_CRON') || '0 */5 * * * *';
    const job = new CronJob(cron, () => {
      this.puller.pull().catch((e) => this.logger.error(`定时邮件拉取异常: ${e?.message || e}`));
    });
    this.schedulerRegistry.addCronJob('mail-pull', job as any);
    job.start();
    this.logger.log(`邮件定时拉取已启动：${cron}`);
  }
}
