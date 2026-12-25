import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { BizException } from '../../common/errors';
import { AuthUser } from '../../common/security/jwt-auth.guard';
import { ResumesService } from '../resumes/resumes.service';
import { ImapMailPullerService, MailItemStatus } from './imap-mail-puller.service';

@Injectable()
export class MailTaskService {
  constructor(
    private prisma: PrismaService,
    private puller: ImapMailPullerService,
    private resumesService: ResumesService,
  ) {}

  async list() {
    const rows = await this.prisma.recMailTask.findMany({ orderBy: { startedAt: 'desc' }, take: 100 });
    return rows.map((t) => ({
      id: t.id,
      startedAt: t.startedAt,
      finishedAt: t.finishedAt,
      status: t.status,
      errorMessage: t.errorMessage,
      totalMails: t.totalMails,
      successCount: t.successCount,
      failCount: t.failCount,
    }));
  }

  async detail(taskId: bigint) {
    const task = await this.prisma.recMailTask.findUnique({ where: { id: taskId } });
    if (!task) throw BizException.notFound('邮件拉取任务不存在');
    const items = await this.prisma.recMailTaskItem.findMany({
      where: { mailTaskId: taskId },
      orderBy: { createdAt: 'asc' },
    });
    return {
      ...task,
      items: items.map((it) => ({
        id: it.id,
        messageId: it.messageId,
        subject: it.subject,
        fromAddr: it.fromAddr,
        receivedAt: it.receivedAt,
        attachmentName: it.attachmentName,
        status: it.status,
        errorMessage: it.errorMessage,
        resumeVersionId: it.resumeVersionId,
        retryCount: it.retryCount,
        lastRetryAt: it.lastRetryAt,
        createdAt: it.createdAt,
      })),
    };
  }

  /** 失败项重试：优先按 Message-ID 重新拉取导入（幂等 dedup_key 防重复建简历）；邮件已不在收件箱则回退为对既有简历重新解析 */
  async retryItem(taskId: bigint, itemId: bigint, operator: AuthUser) {
    const item = await this.prisma.recMailTaskItem.findUnique({ where: { id: itemId } });
    if (!item || item.mailTaskId !== taskId) throw BizException.notFound('邮件拉取明细不存在');
    if ([MailItemStatus.SUCCESS, MailItemStatus.DUPLICATE].includes(item.status as any)) {
      throw BizException.badRequest('该记录已处理成功，无需重试');
    }
    if (item.status === MailItemStatus.NO_ATTACHMENT) {
      throw BizException.badRequest('该邮件无简历附件，无需重试');
    }
    if (!item.messageId) throw BizException.badRequest('记录缺少 Message-ID，无法重试');

    await this.prisma.recMailTaskItem.update({
      where: { id: item.id },
      data: { retryCount: { increment: 1 }, lastRetryAt: new Date() },
    });

    const mail = await this.puller.fetchByMessageId(item.messageId);
    if (mail && mail.attachments.length > 0) {
      let lastStatus: string = item.status;
      let lastError: string | null = null;
      let resumeVersionId = item.resumeVersionId;
      for (const att of mail.attachments) {
        const dedupKey = `EMAIL:${mail.messageId}:${att.filename}`;
        try {
          const result = await this.resumesService.importResume({
            buffer: att.content,
            originalname: att.filename,
            channel: 'EMAIL',
            source: '邮箱投递',
            createdBy: 0,
            dedupKey,
            subject: mail.subject,
            body: mail.bodyText,
          });
          resumeVersionId = result.resumeVersionId;
          lastStatus = result.duplicated
            ? MailItemStatus.DUPLICATE
            : result.parseStatus === 'SUCCESS'
              ? MailItemStatus.SUCCESS
              : MailItemStatus.PARSE_FAILED;
          lastError = lastStatus === MailItemStatus.PARSE_FAILED ? (result.parseError ?? null) : null;
        } catch (e: any) {
          lastStatus = MailItemStatus.IMPORT_FAILED;
          lastError = e?.message || '简历导入失败';
        }
      }
      await this.prisma.recMailTaskItem.update({
        where: { id: item.id },
        data: { status: lastStatus, errorMessage: lastError, resumeVersionId },
      });
      return { id: item.id, status: lastStatus, errorMessage: lastError };
    }

    if (item.resumeVersionId) {
      const result = await this.resumesService.reparse(item.resumeVersionId, operator);
      const status = result.parseStatus === 'SUCCESS' ? MailItemStatus.SUCCESS : MailItemStatus.PARSE_FAILED;
      await this.prisma.recMailTaskItem.update({
        where: { id: item.id },
        data: { status, errorMessage: status === MailItemStatus.PARSE_FAILED ? result.parseError : null },
      });
      return { id: item.id, status, errorMessage: result.parseError };
    }

    await this.prisma.recMailTaskItem.update({
      where: { id: item.id },
      data: { status: MailItemStatus.DOWNLOAD_FAILED, errorMessage: '原邮件已不在收件箱，无法重新下载' },
    });
    throw BizException.badRequest('原邮件已不在收件箱，无法重新下载');
  }
}
