import { Controller, Get, Param, ParseIntPipe, Post, Req } from '@nestjs/common';
import { Request } from 'express';
import { ApiResponse } from '../../common/api-response';
import { AuthUser } from '../../common/security/jwt-auth.guard';
import { RequireRole } from '../../common/security/roles.decorator';
import { Role } from '../../common/security/roles.guard';
import { ImapMailPullerService } from './imap-mail-puller.service';
import { MailTaskService } from './mail-task.service';

@Controller('mail-tasks')
@RequireRole(Role.ADMIN, Role.HR)
export class MailTaskController {
  constructor(
    private mailTaskService: MailTaskService,
    private puller: ImapMailPullerService,
  ) {}

  @Get()
  async list() {
    return ApiResponse.ok(await this.mailTaskService.list());
  }

  @Get(':id')
  async detail(@Param('id', ParseIntPipe) id: number) {
    return ApiResponse.ok(await this.mailTaskService.detail(BigInt(id)));
  }

  @Post(':id/items/:itemId/retry')
  async retryItem(
    @Param('id', ParseIntPipe) id: number,
    @Param('itemId', ParseIntPipe) itemId: number,
    @Req() req: Request & { user: AuthUser },
  ) {
    const data = await this.mailTaskService.retryItem(BigInt(id), BigInt(itemId), req.user);
    return ApiResponse.ok(data, '重试完成');
  }

  /** 手动触发一次拉取（运维/演示用） */
  @Post('run')
  async run() {
    const data = await this.puller.pull();
    return ApiResponse.ok(data, '拉取任务已执行');
  }
}
