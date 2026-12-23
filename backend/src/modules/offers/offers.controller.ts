import { Body, Controller, Get, Param, ParseIntPipe, Post, Req } from '@nestjs/common';
import { Request } from 'express';
import { ApiResponse } from '../../common/api-response';
import { AuthUser } from '../../common/security/jwt-auth.guard';
import { RequireRole } from '../../common/security/roles.decorator';
import { Role } from '../../common/security/roles.guard';
import { OffersService } from './offers.service';

@Controller('offers')
@RequireRole(Role.ADMIN, Role.HR)
export class OffersController {
  constructor(private offersService: OffersService) {}

  @Get()
  async list() {
    return ApiResponse.ok(await this.offersService.list());
  }

  @Post()
  async issue(@Body() body: { candidateId: number; salaryRange?: string }, @Req() req: Request & { user: AuthUser }) {
    return ApiResponse.ok(await this.offersService.issue(body, req.user), 'Offer 发放成功');
  }

  @Post(':id/result')
  async recordResult(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { result: string; remark?: string },
    @Req() req: Request & { user: AuthUser },
  ) {
    return ApiResponse.ok(await this.offersService.recordResult(BigInt(id), body, req.user), 'Offer 结果已记录');
  }

  @Post(':id/send-email')
  async sendEmail(@Param('id', ParseIntPipe) id: number, @Req() req: Request & { user: AuthUser }) {
    return ApiResponse.ok(await this.offersService.sendEmail(BigInt(id), req.user), 'Offer 邮件发送完成');
  }

  @Post(':id/email/retry')
  async retryEmail(@Param('id', ParseIntPipe) id: number, @Req() req: Request & { user: AuthUser }) {
    return ApiResponse.ok(await this.offersService.sendEmail(BigInt(id), req.user), 'Offer 邮件重试完成');
  }
}
