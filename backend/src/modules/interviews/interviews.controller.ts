import { Body, Controller, Get, Param, ParseIntPipe, Post, Query, Req } from '@nestjs/common';
import { Request } from 'express';
import { ApiResponse } from '../../common/api-response';
import { AuthUser } from '../../common/security/jwt-auth.guard';
import { RequireRole } from '../../common/security/roles.decorator';
import { Role } from '../../common/security/roles.guard';
import { InterviewsService } from './interviews.service';

@Controller('interviews')
export class InterviewsController {
  constructor(private interviewsService: InterviewsService) {}

  @Get()
  @RequireRole(Role.ADMIN, Role.HR, Role.INTERVIEWER)
  async list(@Query('view') view: string, @Req() req: Request & { user: AuthUser }) {
    const v = view === 'mine' ? 'mine' : 'manage';
    if (v === 'manage' && ![Role.ADMIN, Role.HR].includes(req.user.role as any)) {
      return ApiResponse.error(403, '无权限查看全部面试安排');
    }
    return ApiResponse.ok(await this.interviewsService.list(v, req.user));
  }

  @Post()
  @RequireRole(Role.ADMIN, Role.HR)
  async arrange(@Body() body: any, @Req() req: Request & { user: AuthUser }) {
    const data = await this.interviewsService.arrange(body, req.user);
    return ApiResponse.ok(data, '面试安排成功');
  }

  @Post(':id/feedback')
  @RequireRole(Role.ADMIN, Role.INTERVIEWER)
  async submitFeedback(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { score: number; comment?: string },
    @Req() req: Request & { user: AuthUser },
  ) {
    const data = await this.interviewsService.submitFeedback(BigInt(id), body, req.user);
    return ApiResponse.ok(data, '面试反馈提交成功（提交后不可自行撤回）');
  }

  @Post(':id/revert')
  @RequireRole(Role.ADMIN)
  async revertFeedback(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { reason?: string },
    @Req() req: Request & { user: AuthUser },
  ) {
    const data = await this.interviewsService.revertFeedback(BigInt(id), body, req.user);
    return ApiResponse.ok(data, '反馈已回退，该轮面试恢复待反馈');
  }
}
