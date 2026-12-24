import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { randomBytes } from 'crypto';
import { Response } from 'express';
import { BizException } from '../../common/errors';
import { AuthUser, OA_TOKEN_COOKIE } from '../../common/security/jwt-auth.guard';
import { Role } from '../../common/security/roles.guard';
import { PrismaService } from '../../prisma/prisma.service';
import { FeishuOAuthService, FeishuUserInfo } from './feishu-oauth.service';

/** 角色菜单（对齐原型 ROLE_MENUS，前端隐藏仅为体验层，服务端强制校验） */
export const ROLE_MENUS: Record<string, Array<[string, string]>> = {
  [Role.ADMIN]: [
    ['positions', '职位管理'],
    ['resumes', '简历库'],
    ['unassigned', '待分配职位'],
    ['interviews', '面试安排'],
    ['offers', 'Offer 管理'],
    ['mail', '邮件拉取记录'],
    ['users', '用户管理'],
  ],
  [Role.HR]: [
    ['positions', '职位管理'],
    ['resumes', '简历库'],
    ['unassigned', '待分配职位'],
    ['interviews', '面试安排'],
    ['offers', 'Offer 管理'],
    ['mail', '邮件拉取记录'],
  ],
  [Role.INTERVIEWER]: [['myInterviews', '我的面试']],
  [Role.EMPLOYEE]: [['referral', '员工内推']],
};

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private feishu: FeishuOAuthService,
    private jwtService: JwtService,
    private configService: ConfigService,
  ) {}

  async generateLoginState(): Promise<{ state: string; url: string }> {
    const state = randomBytes(16).toString('hex');
    const url = this.feishu.getAuthorizeUrl(state);
    return { state, url };
  }

  /** 飞书回调：校验 state → 换用户信息 → 查/建 sys_user（首次登录默认员工）→ 签发 JWT 写 HttpOnly Cookie */
  async handleCallback(code: string, state: string, res: Response) {
    const expected = (res.req.cookies as Record<string, string>)?.['oa_state'];
    if (!expected || expected !== state) {
      throw BizException.badRequest('state 校验失败，请重新登录');
    }
    let feishuUser: FeishuUserInfo;
    try {
      feishuUser = await this.feishu.getUserInfoByCode(code);
    } catch (e: any) {
      throw BizException.badRequest(`飞书登录失败：${e?.message || '未知错误'}`);
    }

    let user = await this.prisma.sysUser.findUnique({ where: { feishuUnionId: feishuUser.unionId } });
    if (!user) {
      user = await this.prisma.sysUser.create({
        data: {
          feishuUnionId: feishuUser.unionId,
          feishuOpenId: feishuUser.openId,
          name: feishuUser.name,
          avatarUrl: feishuUser.avatarUrl,
          role: Role.EMPLOYEE,
          status: 1,
        },
      });
    }
    if (user.status !== 1) {
      throw BizException.forbidden('账号已停用，请联系管理员');
    }

    const token = await this.jwtService.signAsync({
      sub: String(user.id),
      role: user.role,
      name: user.name,
      feishuUnionId: user.feishuUnionId,
    });
    const expireHours = Number(this.configService.get<string>('JWT_EXPIRE_HOURS') || 2);
    res.cookie(OA_TOKEN_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: expireHours * 3600 * 1000,
    });
    const frontendUrl = this.configService.get<string>('FRONTEND_URL') || '/';
    res.redirect(frontendUrl);
    return { ok: true };
  }

  async me(user: AuthUser) {
    const dbUser = await this.prisma.sysUser.findUnique({ where: { id: BigInt(user.id) } });
    if (!dbUser || dbUser.status !== 1) throw BizException.forbidden('账号不存在或已停用');
    return {
      user: {
        id: dbUser.id,
        name: dbUser.name,
        role: dbUser.role,
        avatarUrl: dbUser.avatarUrl,
        feishuUnionId: dbUser.feishuUnionId,
      },
      menus: ROLE_MENUS[dbUser.role] || [],
    };
  }

  async logout(res: Response) {
    res.clearCookie(OA_TOKEN_COOKIE);
    return { ok: true };
  }
}
