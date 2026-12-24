import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { BizException } from '../../common/errors';
import { Role } from '../../common/security/roles.guard';

const ALL_ROLES = [Role.ADMIN, Role.HR, Role.INTERVIEWER, Role.EMPLOYEE];

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService) {}

  async list(role?: string) {
    const where = role && ALL_ROLES.includes(role as any) ? { role } : {};
    const rows = await this.prisma.sysUser.findMany({ where, orderBy: { createdAt: 'desc' } });
    return rows.map((u) => ({
      id: u.id,
      name: u.name,
      role: u.role,
      avatarUrl: u.avatarUrl,
      status: u.status,
      createdAt: u.createdAt,
    }));
  }

  async updateRole(id: bigint, role: string) {
    if (!ALL_ROLES.includes(role as any)) throw BizException.badRequest('角色不合法（ADMIN/HR/INTERVIEWER/EMPLOYEE）');
    const user = await this.prisma.sysUser.findUnique({ where: { id } });
    if (!user) throw BizException.notFound('用户不存在');
    await this.prisma.sysUser.update({ where: { id }, data: { role } });
    return { id, role };
  }
}
