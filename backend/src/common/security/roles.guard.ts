import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from './roles.decorator';
import { BizException } from '../errors';

export const Role = {
  ADMIN: 'ADMIN',
  HR: 'HR',
  INTERVIEWER: 'INTERVIEWER',
  EMPLOYEE: 'EMPLOYEE',
} as const;

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;
    const req = context.switchToHttp().getRequest();
    const user = req.user;
    if (!user) throw BizException.unauthorized();
    if (!required.includes(user.role)) throw BizException.forbidden('无权限执行该操作');
    return true;
  }
}
