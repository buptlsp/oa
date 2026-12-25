import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { simpleParser } from 'mailparser';
import { BizException } from '../../common/errors';
import { PrismaService } from '../../prisma/prisma.service';
import { ResumesService } from '../resumes/resumes.service';

export const MailItemStatus = {
  SUCCESS: 'SUCCESS',
  DUPLICATE: 'DUPLICATE',
  NO_ATTACHMENT: 'NO_ATTACHMENT',
  DOWNLOAD_FAILED: 'DOWNLOAD_FAILED',
  PARSE_FAILED: 'PARSE_FAILED',
  IMPORT_FAILED: 'IMPORT_FAILED',
} as const;

export interface FetchedMail {
  messageId: string;
  subject: string;
  fromAddr: string;
  receivedAt: Date;
  bodyText: string;
  attachments: Array<{ filename: string; content: Buffer }>;
}

@Injectable()
export class ImapMailPullerService {
  private readonly logger = new Logger(ImapMailPullerService.name);
  private running = false;

  constructor(
    private prisma: PrismaService,
    private configService: ConfigService,
    private resumesService: ResumesService,
  ) {}

  private imapConfig() {
    return {
      host: this.configService.get<string>('MAIL_IMAP_HOST') || '',
      port: Number(this.configService.get<string>('MAIL_IMAP_PORT') || 993),
      user: this.configService.get<string>('MAIL_IMAP_USER') || '',
      pass: this.configService.get<string>('MAIL_IMAP_PASSWORD') || '',
    };
  }

  private whitelist(): string[] {
    const raw = this.configService.get<string>('MAIL_ATTACHMENT_WHITELIST') || 'pdf,doc,docx';
    return raw
      .split(',')
      .map((s) => s.trim().toLowerCase().replace(/^\./, ''))
      .filter(Boolean);
  }

  private ext(filename: string): string {
    const i = filename.lastIndexOf('.');
    return i >= 0 ? filename.slice(i + 1).toLowerCase() : '';
  }

  private async connect(): Promise<any> {
    // imapflow 为 ESM-only 包，运行时动态导入以兼容 CommonJS 构建
    const { ImapFlow } = await import('imapflow');
    const { host, port, user, pass } = this.imapConfig();
    if (!host || !user || !pass) throw new BizException('邮件拉取 IMAP 未配置');
    const client = new ImapFlow({ host, port, secure: port === 993, auth: { user, pass }, logger: false });
    await client.connect();
    return client;
  }

  /** 定时拉取入口：创建任务 → IMAP 拉取 → 逐封导入 → 任务汇总（单封失败不中断整批） */
  async pull(): Promise<{ taskId: bigint }> {
    if (this.running) {
      this.logger.warn('上一次邮件拉取仍在执行，跳过本次');
      return { taskId: 0n };
    }
    this.running = true;
    const task = await this.prisma.recMailTask.create({
      data: { startedAt: new Date(), status: 'RUNNING' },
    });
    try {
      const client = await this.connect();
      const lock = await client.getMailboxLock('INBOX');
      try {
        const uids = await client.search({ seen: false });
        let success = 0;
        let fail = 0;
        for (const uid of uids) {
          const outcome = await this.processMail(client, uid, task.id);
          if (outcome === 'ok') success++;
          else fail++;
        }
        if (uids.length > 0) {
          await client.messageFlagsAdd(uids, ['\\Seen']);
        }
        await this.prisma.recMailTask.update({
          where: { id: task.id },
          data: {
            status: fail > 0 ? 'PARTIAL_FAILED' : 'SUCCESS',
            finishedAt: new Date(),
            totalMails: uids.length,
            successCount: success,
            failCount: fail,
          },
        });
      } finally {
        lock.release();
        await client.logout();
      }
      return { taskId: task.id };
    } catch (e: any) {
      const errorMessage = String(e?.message || e).slice(0, 512);
      this.logger.error(`邮件拉取任务失败: ${errorMessage}`);
      await this.prisma.recMailTask.update({
        where: { id: task.id },
        data: { status: 'FAILED', finishedAt: new Date(), failCount: 1, errorMessage },
      });
      return { taskId: task.id };
    } finally {
      this.running = false;
    }
  }

  private async processMail(client: any, uid: number, taskId: bigint): Promise<'ok' | 'fail'> {
    try {
      const msg = await client.fetchOne(uid, { source: true, internalDate: true });
      const parsed = await simpleParser(msg.source as Buffer);
      const messageId =
        parsed.messageId ||
        `${parsed.date?.getTime() || Date.now()}-${parsed.from?.value?.[0]?.address || 'unknown'}`;
      const subject = parsed.subject || '(无主题)';
      const fromAddr = parsed.from?.value?.[0]?.address || '';
      const bodyText = parsed.text || '';
      const receivedAt = parsed.date || msg.internalDate || new Date();

      const attachments = (parsed.attachments || []).filter((a: any) =>
        this.whitelist().includes(this.ext(a.filename || '')),
      );
      if (attachments.length === 0) {
        await this.prisma.recMailTaskItem.create({
          data: {
            mailTaskId: taskId,
            messageId,
            subject,
            fromAddr,
            receivedAt,
            status: MailItemStatus.NO_ATTACHMENT,
            errorMessage: '邮件无简历附件（白名单：pdf/doc/docx）',
          },
        });
        return 'ok';
      }

      for (const att of attachments) {
        const dedupKey = `EMAIL:${messageId}:${att.filename}`;
        const item = await this.prisma.recMailTaskItem.create({
          data: {
            mailTaskId: taskId,
            messageId,
            subject,
            fromAddr,
            receivedAt,
            attachmentName: att.filename,
            status: MailItemStatus.DOWNLOAD_FAILED,
          },
        });
        try {
          const result = await this.resumesService.importResume({
            buffer: att.content as Buffer,
            originalname: att.filename,
            channel: 'EMAIL',
            source: '邮箱投递',
            createdBy: 0,
            dedupKey,
            subject,
            body: bodyText,
          });
          let status: string = MailItemStatus.SUCCESS;
          if (result.duplicated) status = MailItemStatus.DUPLICATE;
          else if (result.parseStatus !== 'SUCCESS') status = MailItemStatus.PARSE_FAILED;
          await this.prisma.recMailTaskItem.update({
            where: { id: item.id },
            data: {
              status,
              resumeVersionId: result.resumeVersionId,
              errorMessage: status === MailItemStatus.PARSE_FAILED ? result.parseError : null,
            },
          });
        } catch (e: any) {
          await this.prisma.recMailTaskItem.update({
            where: { id: item.id },
            data: {
              status: MailItemStatus.IMPORT_FAILED,
              errorMessage: e?.message || '简历导入失败',
            },
          });
        }
      }
      return 'ok';
    } catch (e: any) {
      this.logger.warn(`单封邮件处理失败: ${e?.message}`);
      return 'fail';
    }
  }

  /** 按 Message-ID 重新拉取邮件（失败项重试用）；返回 null 表示邮件已不在收件箱 */
  async fetchByMessageId(messageId: string): Promise<FetchedMail | null> {
    try {
      const client = await this.connect();
      const lock = await client.getMailboxLock('INBOX');
      try {
        const uids = await client.search({ header: { 'message-id': messageId } });
        if (!uids || uids.length === 0) return null;
        const msg = await client.fetchOne(uids[0], { source: true, internalDate: true });
        const parsed = await simpleParser(msg.source as Buffer);
        const attachments = (parsed.attachments || [])
          .filter((a: any) => this.whitelist().includes(this.ext(a.filename || '')))
          .map((a: any) => ({ filename: a.filename, content: a.content as Buffer }));
        return {
          messageId: parsed.messageId || messageId,
          subject: parsed.subject || '',
          fromAddr: parsed.from?.value?.[0]?.address || '',
          receivedAt: parsed.date || msg.internalDate || new Date(),
          bodyText: parsed.text || '',
          attachments,
        };
      } finally {
        lock.release();
        await client.logout();
      }
    } catch (e: any) {
      this.logger.warn(`按 Message-ID 重新拉取失败: ${e?.message}`);
      return null;
    }
  }
}
