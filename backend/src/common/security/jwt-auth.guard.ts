import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { BizException } from '../errors';
import { IS_PUBLIC_KEY } from './public.decorator';

export interface AuthUser {
  id: bigint | number;
  role: string;
  name: string;
  feishuUnionId: string;
}

export const OA_TOKEN_COOKIE = 'oa_token';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private jwtService: JwtService,
    private reflector: Reflector,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const token = (req.cookies as Record<string, string>)?.[OA_TOKEN_COOKIE];
    if (!token) throw BizException.unauthorized();
    try {
      const payload = this.jwtService.verify(token);
      req.user = {
        // JWT sub 为字符串，转 BigInt 以匹配 Prisma 大整数主键
        id: BigInt(payload.sub),
        role: payload.role,
        name: payload.name,
        feishuUnionId: payload.feishuUnionId,
      };
      return true;
    } catch {
      throw BizException.unauthorized();
    }
  }
}
