import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { BizException } from '../../common/errors';
import { AuthUser } from '../../common/security/jwt-auth.guard';

export interface RoundInput {
  roundNo: number;
  roundName?: string;
  interviewerUserIds?: number[];
}

const MAX_ROUNDS = 5;
const MAX_INTERVIEWERS_PER_ROUND = 5;

@Injectable()
export class PositionsService {
  constructor(private prisma: PrismaService) {}

  private validateRounds(rounds: RoundInput[] | undefined): RoundInput[] {
    if (!rounds || rounds.length === 0) return [];
    if (rounds.length > MAX_ROUNDS) throw BizException.badRequest(`面试轮次最多 ${MAX_ROUNDS} 轮`);
    const seen = new Set<number>();
    for (const r of rounds) {
      if (!r.roundNo || r.roundNo < 1 || r.roundNo > MAX_ROUNDS) {
        throw BizException.badRequest('轮次编号须在 1~5 之间');
      }
      if (seen.has(r.roundNo)) throw BizException.badRequest(`轮次 ${r.roundNo} 重复配置`);
      seen.add(r.roundNo);
      if (r.interviewerUserIds && r.interviewerUserIds.length > MAX_INTERVIEWERS_PER_ROUND) {
        throw BizException.badRequest(`每轮可选面试官最多 ${MAX_INTERVIEWERS_PER_ROUND} 人`);
      }
      if (r.interviewerUserIds && r.interviewerUserIds.length > 0) {
        const unique = new Set(r.interviewerUserIds);
        if (unique.size !== r.interviewerUserIds.length) {
          throw BizException.badRequest(`轮次 ${r.roundNo} 面试官存在重复`);
        }
      }
    }
    // 轮次编号需连续 1..N
    for (let i = 1; i <= rounds.length; i++) {
      if (!seen.has(i)) throw BizException.badRequest(`面试轮次编号需从 1 连续递增，缺少第 ${i} 轮`);
    }
    return rounds;
  }

  private async assertInterviewersExist(userIds: number[]): Promise<void> {
    if (userIds.length === 0) return;
    const count = await this.prisma.sysUser.count({ where: { id: { in: userIds.map((id) => BigInt(id)) }, status: 1 } });
    if (count !== userIds.length) throw BizException.badRequest('部分面试官账号不存在或已停用');
  }

  private async replaceRounds(positionId: bigint, rounds: RoundInput[]) {
    await this.prisma.recPositionRound.deleteMany({ where: { positionId } });
    for (const r of rounds) {
      await this.assertInterviewersExist(r.interviewerUserIds || []);
      const round = await this.prisma.recPositionRound.create({
        data: { positionId, roundNo: r.roundNo, roundName: r.roundName },
      });
      if (r.interviewerUserIds && r.interviewerUserIds.length > 0) {
        await this.prisma.recPositionRoundInterviewer.createMany({
          data: r.interviewerUserIds.map((uid) => ({
            positionRoundId: round.id,
            interviewerUserId: BigInt(uid),
          })),
        });
      }
    }
  }

  private serialize(p: any) {
    return {
      id: p.id,
      code: p.code,
      name: p.name,
      department: p.department,
      headcount: p.headcount,
      status: p.status,
      description: p.description,
      keywords: p.keywords,
      publishedAt: p.publishedAt,
      closedAt: p.closedAt,
      rounds: (p.rounds || []).map((r: any) => ({
        id: r.id,
        roundNo: r.roundNo,
        roundName: r.roundName,
        interviewers: (r.interviewers || []).map((iv: any) => ({
          id: iv.interviewerUserId,
          name: iv.interviewer?.name || null,
        })),
      })),
    };
  }

  async create(body: any, operator: AuthUser) {
    if (!body.code || !body.name) throw BizException.badRequest('职位编号与名称必填');
    const rounds = this.validateRounds(body.rounds);
    const exist = await this.prisma.recPosition.findUnique({ where: { code: body.code } });
    if (exist) throw BizException.conflict('职位编号已存在');

    const position = await this.prisma.recPosition.create({
      data: {
        code: body.code,
        name: body.name,
        department: body.department,
        headcount: Number(body.headcount || 1),
        status: 'DRAFT',
        description: body.description,
        keywords: body.keywords,
        createdBy: operator.id,
      },
    });
    await this.replaceRounds(position.id, rounds);
    const full = await this.prisma.recPosition.findUnique({
      where: { id: position.id },
      include: { rounds: { include: { interviewers: { include: { interviewer: { select: { id: true, name: true } } } } } } },
    });
    return this.serialize(full);
  }

  /** 员工可读的发布中职位列表（只读、最小字段：不含轮次/面试官配置，防止泄露招聘配置信息） */
  async listPublishedForEmployee() {
    const rows = await this.prisma.recPosition.findMany({
      where: { status: 'PUBLISHED' },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        code: true,
        name: true,
        department: true,
        headcount: true,
        status: true,
        description: true,
      },
    });
    return rows;
  }

  async list(status?: string) {
    const where = status ? { status } : {};
    const rows = await this.prisma.recPosition.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: { rounds: { include: { interviewers: { include: { interviewer: { select: { id: true, name: true } } } } } } },
    });
    return rows.map((p) => this.serialize(p));
  }

  async detail(id: bigint) {
    const p = await this.prisma.recPosition.findUnique({
      where: { id },
      include: { rounds: { include: { interviewers: { include: { interviewer: { select: { id: true, name: true } } } } } } },
    });
    if (!p) throw BizException.notFound('职位不存在');
    return this.serialize(p);
  }

  async update(id: bigint, body: any) {
    const p = await this.prisma.recPosition.findUnique({ where: { id } });
    if (!p) throw BizException.notFound('职位不存在');
    if (p.status !== 'DRAFT') {
      throw BizException.badRequest('仅草稿状态的职位可编辑（发布中/已关闭职位保留匹配与留痕一致性）');
    }
    const rounds = this.validateRounds(body.rounds);
    const data: any = {};
    if (body.name !== undefined) data.name = body.name;
    if (body.department !== undefined) data.department = body.department;
    if (body.headcount !== undefined) data.headcount = Number(body.headcount);
    if (body.description !== undefined) data.description = body.description;
    if (body.keywords !== undefined) data.keywords = body.keywords;
    await this.prisma.recPosition.update({ where: { id }, data });
    if (body.rounds) await this.replaceRounds(id, rounds);
    return this.detail(id);
  }

  async publish(id: bigint) {
    const p = await this.prisma.recPosition.findUnique({ where: { id } });
    if (!p) throw BizException.notFound('职位不存在');
    if (p.status !== 'DRAFT') throw BizException.badRequest('仅草稿状态的职位可发布');
    await this.prisma.recPosition.update({ where: { id }, data: { status: 'PUBLISHED', publishedAt: new Date() } });
    return this.detail(id);
  }

  async close(id: bigint) {
    const p = await this.prisma.recPosition.findUnique({ where: { id } });
    if (!p) throw BizException.notFound('职位不存在');
    if (p.status !== 'PUBLISHED') throw BizException.badRequest('仅发布中状态的职位可关闭');
    await this.prisma.recPosition.update({ where: { id }, data: { status: 'CLOSED', closedAt: new Date() } });
    return this.detail(id);
  }
}
