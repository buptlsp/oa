import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';
/** 标记接口无需登录（如飞书 OAuth 回调） */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
