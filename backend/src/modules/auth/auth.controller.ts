import { Controller, Get, Post, Query, Req, Res } from '@nestjs/common';
import { Request, Response } from 'express';
import { ApiResponse } from '../../common/api-response';
import { AuthUser } from '../../common/security/jwt-auth.guard';
import { Public } from '../../common/security/public.decorator';
import { AuthService } from './auth.service';

@Controller('auth')
export class AuthController {
  constructor(private authService: AuthService) {}

  /** 生成飞书授权链接（state 写 Cookie 防 CSRF） */
  @Get('feishu/authorize')
  @Public()
  async authorize(@Res({ passthrough: true }) res: Response) {
    const { state, url } = await this.authService.generateLoginState();
    res.cookie('oa_state', state, { httpOnly: true, sameSite: 'lax', maxAge: 10 * 60 * 1000 });
    return ApiResponse.ok({ url });
  }

  /** 飞书回调：校验 state、换 token、建号、写 JWT Cookie、跳转前端 */
  @Get('feishu/callback')
  @Public()
  async callback(@Query('code') code: string, @Query('state') state: string, @Res() res: Response) {
    await this.authService.handleCallback(code, state, res);
  }

  @Get('me')
  async me(@Req() req: Request & { user: AuthUser }) {
    return ApiResponse.ok(await this.authService.me(req.user));
  }

  @Post('logout')
  async logout(@Res({ passthrough: true }) res: Response) {
    return ApiResponse.ok(await this.authService.logout(res), '已退出登录');
  }
}
