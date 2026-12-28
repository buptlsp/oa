import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'crypto';
import fs from 'fs';
import path from 'path';
import { PHONE_CRYPTO } from '../../common/common.module';
import { BizException } from '../../common/errors';
import { AuthUser } from '../../common/security/jwt-auth.guard';
import { PhoneCryptoUtil } from '../../common/security/phone-crypto.util';
import { Role } from '../../common/security/roles.guard';
import { Stage } from '../candidates/candidate-stage.service';
import { PrismaService } from '../../prisma/prisma.service';
import { ParsedResume, ResumeParseService } from './resume-parse.service';

export const Channel = {
  EMAIL: 'EMAIL',
  HR_UPLOAD: 'HR_UPLOAD',
  EMPLOYEE_REFERRAL: 'EMPLOYEE_REFERRAL',
} as const;

export const ParseStatus = {
  PENDING: 'PENDING',
  SUCCESS: 'SUCCESS',
  FAILED: 'FAILED',
} as const;

export interface ImportResult {
  duplicated: boolean;
  resumeVersionId: bigint;
  candidateId: bigint;
  merged: boolean;
  parseStatus: string;
  positionId: bigint | null;
  parseError?: string | null;
}

@Injectable()
export class ResumesService {
  private readonly logger = new Logger(ResumesService.name);

  constructor(
    private prisma: PrismaService,
    private configService: ConfigService,
    private parseService: ResumeParseService,
    @Inject(PHONE_CRYPTO) private crypto: PhoneCryptoUtil,
  ) {}

  private storagePath(): string {
    return this.configService.get<string>('STORAGE_PATH') || '/data/oa/resumes';
  }

  private saveFile(buffer: Buffer, originalname: string): { filePath: string; fileType: string } {
    const dir = this.storagePath();
    fs.mkdirSync(dir, { recursive: true });
    const fileType = path.extname(originalname).replace(/^\./, '').toLowerCase();
    const filename = `${Date.now()}-${randomBytes(6).toString('hex')}-${originalname.replace(/[^\w.\-]/g, '_')}`;
    const filePath = path.join(dir, filename);
    fs.writeFileSync(filePath, buffer);
    return { filePath, fileType };
  }

  /** 邮箱投递职位匹配：主题+正文 与 发布中职位名称/关键词 做包含匹配，唯一命中返回职位，否则 null（待分配） */
  async matchPosition(subject: string, body: string): Promise<bigint | null> {
    const text = `${subject || ''}\n${body || ''}`;
    const positions = await this.prisma.recPosition.findMany({ where: { status: 'PUBLISHED' } });
    const hits = positions.filter((p) => {
      if (p.name && text.includes(p.name)) return true;
      if (p.keywords) {
        const kws = p.keywords.split(',').map((k) => k.trim()).filter(Boolean);
        if (kws.some((k) => text.includes(k))) return true;
      }
      return false;
    });
    return hits.length === 1 ? hits[0].id : null;
  }

  /**
   * 简历统一导入（上传 / 邮箱拉取 / 重试共用）：
   * - 幂等：dedupKey 命中直接返回，不重复建简历
   * - 单条失败不中断批量：失败以 parseStatus=FAILED 落库，供补录/重试
   */
  async importResume(input: {
    buffer?: Buffer;
    originalname?: string;
    filePath?: string;
    fileType?: string;
    channel: string;
    source?: string | null;
    positionId?: bigint | number | null;
    referrerUserId?: bigint | number | null;
    createdBy: bigint | number;
    dedupKey?: string;
    subject?: string;
    body?: string;
  }): Promise<ImportResult> {
    if (input.dedupKey) {
      const existing = await this.prisma.recResumeVersion.findUnique({ where: { dedupKey: input.dedupKey } });
      if (existing) {
        return {
          duplicated: true,
          resumeVersionId: existing.id,
          candidateId: existing.candidateId,
          merged: true,
          parseStatus: existing.parseStatus,
          positionId: existing.positionId,
        };
      }
    }

    let filePath = input.filePath;
    let fileType = input.fileType;
    if (!filePath && input.buffer && input.originalname) {
      const saved = this.saveFile(input.buffer, input.originalname);
      filePath = saved.filePath;
      fileType = saved.fileType;
    }
    if (!filePath) throw BizException.badRequest('缺少简历文件');

    let positionId: bigint | null = input.positionId ? BigInt(input.positionId) : null;
    if (input.channel === Channel.EMAIL && !positionId) {
      positionId = await this.matchPosition(input.subject || '', input.body || '');
    }

    let parsed: ParsedResume | null = null;
    let parseStatus: string = ParseStatus.PENDING;
    let parseError: string | null = null;
    try {
      const text = await this.parseService.extractText(filePath, fileType);
      parsed = await this.parseService.parseStructured(text);
      parseStatus = parsed && ResumeParseService.isValidPhone(parsed.phone) ? ParseStatus.SUCCESS : ParseStatus.FAILED;
      parseError = parseStatus === ParseStatus.FAILED ? 'AI 未提取到有效手机号，请人工补录或重新解析' : null;
    } catch (e: any) {
      parseStatus = ParseStatus.FAILED;
      parseError = e?.message || '简历解析失败';
    }

    return this.finalizeResume({
      parsed,
      parseStatus,
      parseError,
      filePath,
      fileType,
      channel: input.channel,
      source: input.source,
      positionId,
      referrerUserId: input.referrerUserId ? BigInt(input.referrerUserId) : null,
      createdBy: BigInt(input.createdBy),
      dedupKey: input.dedupKey,
    });
  }

  /** 落库：手机号三字段加密 + 去重合并 + 简历版本追加（纯 DB 逻辑，可单测） */
  private async finalizeResume(input: {
    parsed: ParsedResume | null;
    parseStatus: string;
    parseError?: string | null;
    filePath: string;
    fileType?: string;
    channel: string;
    source?: string | null;
    positionId: bigint | null;
    referrerUserId?: bigint | null;
    createdBy: bigint;
    dedupKey?: string;
  }): Promise<ImportResult> {
    const parsed = input.parsed;
    const phone = parsed?.phone ? String(parsed.phone) : undefined;
    const phoneHash = phone ? this.crypto.hash(phone) : null;
    const phoneEncrypted = phone ? this.crypto.encrypt(phone) : null;
    const phoneMasked = phone ? this.crypto.maskPhone(phone) : null;
    const email = parsed?.email ? String(parsed.email) : undefined;
    const emailHash = email ? this.crypto.hash(email) : null;
    const emailEncrypted = email ? this.crypto.encrypt(email) : null;
    const emailMasked = email ? this.crypto.maskEmail(email) : null;

    const stage = input.positionId ? Stage.PENDING_SCREEN : Stage.PENDING_ASSIGN;

    let candidateId: bigint;
    let merged = false;
    if (phoneHash) {
      const existing = await this.prisma.recCandidate.findUnique({ where: { phoneHash } });
      if (existing) {
        candidateId = existing.id;
        merged = true;
        await this.prisma.recCandidate.update({
          where: { id: existing.id },
          data: {
            name: parsed?.name || existing.name,
            emailHash: emailHash || existing.emailHash,
            emailEncrypted: emailEncrypted || existing.emailEncrypted,
            emailMasked: emailMasked || existing.emailMasked,
            calibrationStatus: 'PENDING',
          },
        });
      } else {
        const created = await this.prisma.recCandidate.create({
          data: {
            name: parsed?.name || null,
            phoneHash,
            phoneEncrypted,
            phoneMasked,
            emailHash,
            emailEncrypted,
            emailMasked,
            currentStage: stage,
            currentPositionId: input.positionId,
          },
        });
        candidateId = created.id;
      }
    } else {
      // 解析失败（无手机号）：先建候选人占位档案，HR 补录手机号时再执行去重合并
      const created = await this.prisma.recCandidate.create({
        data: { name: parsed?.name || null, currentStage: stage, currentPositionId: input.positionId },
      });
      candidateId = created.id;
    }

    const source = input.source ?? this.defaultSource(input.channel);
    const resumeVersion = await this.prisma.recResumeVersion.create({
      data: {
        candidateId,
        channel: input.channel,
        source,
        positionId: input.positionId,
        referrerUserId: input.referrerUserId,
        filePath: input.filePath,
        fileType: input.fileType,
        parseStatus: input.parseStatus,
        parseError: input.parseError ?? null,
        parsedJson: parsed ? this.sanitizeParsed(parsed) : undefined,
        phoneHash,
        phoneEncrypted,
        phoneMasked,
        dedupKey: input.dedupKey,
        createdBy: input.createdBy,
      },
    });

    return {
      duplicated: false,
      resumeVersionId: resumeVersion.id,
      candidateId,
      merged,
      parseStatus: input.parseStatus,
      positionId: input.positionId,
      parseError: input.parseError,
    };
  }

  /** 结构化解析结果落库前移除明文手机号/邮箱（PII 不落明文，REQ-008.1） */
  private sanitizeParsed(parsed: ParsedResume): any {
    if (!parsed) return undefined;
    const clone: any = { ...parsed };
    delete clone.phone;
    delete clone.email;
    return clone;
  }

  private defaultSource(channel: string): string | null {
    if (channel === Channel.EMAIL) return '邮箱投递';
    if (channel === Channel.EMPLOYEE_REFERRAL) return '内推';
    return null;
  }

  /** 上传入库：HR/管理员批量（HR 上传），员工单份内推（必选发布中职位、记录内推人） */
  async upload(files: Express.Multer.File[], body: { positionId?: string; source?: string }, operator: AuthUser) {
    if (!files || files.length === 0) throw BizException.badRequest('请选择简历文件');
    const isEmployee = operator.role === Role.EMPLOYEE;
    if (isEmployee && files.length > 1) throw BizException.badRequest('员工内推一次仅可上传一份简历');

    const positionId = body.positionId ? BigInt(body.positionId) : null;
    if (!positionId) throw BizException.badRequest('上传简历必须选择投递职位（发布中）');
    const position = await this.prisma.recPosition.findUnique({ where: { id: positionId } });
    if (!position || position.status !== 'PUBLISHED') {
      throw BizException.badRequest('投递职位必须为发布中职位（职位关闭后不再接收新简历）');
    }

    const channel = isEmployee ? Channel.EMPLOYEE_REFERRAL : Channel.HR_UPLOAD;
    const source = isEmployee ? '内推' : body.source || null;
    const referrerUserId = isEmployee ? operator.id : null;

    const results: ImportResult[] = [];
    for (const file of files) {
      results.push(
        await this.importResume({
          buffer: file.buffer,
          originalname: file.originalname,
          channel,
          source,
          positionId,
          referrerUserId,
          createdBy: operator.id,
        }),
      );
    }
    return results;
  }

  /** HR 补录手机号：触发去重合并（命中并入既有候选人并删除空档案，未命中回填三字段） */
  async patchPhone(resumeId: bigint, phone: string, operator: AuthUser) {
    const resume = await this.prisma.recResumeVersion.findUnique({
      where: { id: resumeId },
      include: { candidate: true },
    });
    if (!resume) throw BizException.notFound('简历不存在');
    if (resume.parseStatus !== ParseStatus.FAILED) throw BizException.badRequest('仅解析失败的简历可补录手机号');
    if (!ResumeParseService.isValidPhone(phone)) throw BizException.badRequest('手机号格式不正确，应为 11 位大陆手机号');

    const phoneHash = this.crypto.hash(phone);
    const existing = await this.prisma.recCandidate.findUnique({ where: { phoneHash } });
    const placeholder = resume.candidate;

    if (existing && existing.id !== placeholder.id) {
      await this.prisma.recCandidate.update({
        where: { id: existing.id },
        data: { name: placeholder.name || existing.name },
      });
      await this.prisma.recResumeVersion.update({
        where: { id: resumeId },
        data: {
          candidateId: existing.id,
          phoneHash,
          phoneEncrypted: this.crypto.encrypt(phone),
          phoneMasked: this.crypto.maskPhone(phone),
          parseStatus: ParseStatus.SUCCESS,
          parseError: null,
        },
      });
      const remain = await this.prisma.recResumeVersion.count({ where: { candidateId: placeholder.id } });
      if (remain === 0) await this.prisma.recCandidate.delete({ where: { id: placeholder.id } });
      return { candidateId: existing.id, merged: true, resumeVersionId: resumeId };
    }

    await this.prisma.recCandidate.update({
      where: { id: placeholder.id },
      data: { phoneHash, phoneEncrypted: this.crypto.encrypt(phone), phoneMasked: this.crypto.maskPhone(phone) },
    });
    await this.prisma.recResumeVersion.update({
      where: { id: resumeId },
      data: {
        phoneHash,
        phoneEncrypted: this.crypto.encrypt(phone),
        phoneMasked: this.crypto.maskPhone(phone),
        parseStatus: ParseStatus.SUCCESS,
        parseError: null,
      },
    });
    return { candidateId: placeholder.id, merged: false, resumeVersionId: resumeId };
  }

  /** 重新解析：对已落盘附件重新抽取文本 + AI 解析，并处理手机号去重合并 */
  async reparse(resumeId: bigint, operator: AuthUser) {
    const resume = await this.prisma.recResumeVersion.findUnique({ where: { id: resumeId } });
    if (!resume) throw BizException.notFound('简历不存在');

    let parsed: ParsedResume | null = null;
    let parseStatus: string = ParseStatus.FAILED;
    let parseError: string | null = '重新解析失败';
    try {
      const text = await this.parseService.extractText(resume.filePath, resume.fileType);
      parsed = await this.parseService.parseStructured(text);
      parseStatus = parsed && ResumeParseService.isValidPhone(parsed.phone) ? ParseStatus.SUCCESS : ParseStatus.FAILED;
      parseError = parseStatus === ParseStatus.FAILED ? 'AI 未提取到有效手机号，请人工补录' : null;
    } catch (e: any) {
      parseError = e?.message || '重新解析失败';
    }

    const phone = parsed?.phone ? String(parsed.phone) : undefined;
    let candidateId = resume.candidateId;
    let merged = false;

    if (phone && ResumeParseService.isValidPhone(phone)) {
      const phoneHash = this.crypto.hash(phone);
      const existing = await this.prisma.recCandidate.findUnique({ where: { phoneHash } });
      if (existing && existing.id !== resume.candidateId) {
        await this.prisma.recCandidate.update({
          where: { id: existing.id },
          data: { name: parsed?.name || existing.name },
        });
        await this.prisma.recResumeVersion.update({
          where: { id: resumeId },
          data: { candidateId: existing.id },
        });
        const remain = await this.prisma.recResumeVersion.count({ where: { candidateId: resume.candidateId } });
        if (remain === 0) await this.prisma.recCandidate.delete({ where: { id: resume.candidateId } });
        candidateId = existing.id;
        merged = true;
      } else {
        await this.prisma.recCandidate.update({
          where: { id: resume.candidateId },
          data: {
            name: parsed?.name || undefined,
            phoneHash,
            phoneEncrypted: this.crypto.encrypt(phone),
            phoneMasked: this.crypto.maskPhone(phone),
          },
        });
        candidateId = resume.candidateId;
      }
    }

    await this.prisma.recResumeVersion.update({
      where: { id: resumeId },
      data: {
        parseStatus,
        parseError,
        parsedJson: parsed ? this.sanitizeParsed(parsed) : undefined,
        phoneHash: phone && ResumeParseService.isValidPhone(phone) ? this.crypto.hash(phone) : undefined,
        phoneEncrypted: phone && ResumeParseService.isValidPhone(phone) ? this.crypto.encrypt(phone) : undefined,
        phoneMasked: phone && ResumeParseService.isValidPhone(phone) ? this.crypto.maskPhone(phone) : undefined,
      },
    });
    return { candidateId, merged, parseStatus, parseError };
  }

  /** 我的内推记录：仅返回当前员工上传的简历（员工不可见简历库其他内容，REQ-006.4） */
  async myReferrals(user: AuthUser) {
    const rows = await this.prisma.recResumeVersion.findMany({
      where: { referrerUserId: user.id },
      orderBy: { importedAt: 'desc' },
      include: {
        candidate: true,
        position: { select: { id: true, name: true, status: true } },
      },
    });
    return rows.map((r) => ({
      id: r.id,
      candidateId: r.candidateId,
      candidateName: r.candidate.name,
      phoneMasked: r.candidate.phoneMasked,
      position: r.position ? { id: r.position.id, name: r.position.name, status: r.position.status } : null,
      source: r.source,
      parseStatus: r.parseStatus,
      stage: r.candidate.currentStage,
      importedAt: r.importedAt,
    }));
  }
}
