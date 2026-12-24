import { SetMetadata } from '@nestjs/common';

export const ROLES_KEY = 'requiredRoles';
/** 声明接口允许的角色（服务端强制校验） */
export const RequireRole = (...roles: string[]) => SetMetadata(ROLES_KEY, roles);
