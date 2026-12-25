import { Body, Controller, Get, Param, ParseIntPipe, Post, Put, Query, Req } from '@nestjs/common';
import { Request } from 'express';
import { ApiResponse } from '../../common/api-response';
import { AuthUser } from '../../common/security/jwt-auth.guard';
import { RequireRole } from '../../common/security/roles.decorator';
import { Role } from '../../common/security/roles.guard';
import { CandidatesService } from './candidates.service';

@Controller('candidates')
export class CandidatesController {
  constructor(private candidatesService: CandidatesService) {}

  @Get()
  @RequireRole(Role.ADMIN, Role.HR)
  async list(
    @Query('stage') stage?: string,
    @Query('channel') channel?: string,
    @Query('source') source?: string,
    @Query('keyword') keyword?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    const data = await this.candidatesService.list({ stage, channel, source, keyword, page: Number(page), pageSize: Number(pageSize) });
    return ApiResponse.ok(data);
  }

  @Get(':id')
  @RequireRole(Role.ADMIN, Role.HR)
  async detail(@Param('id', ParseIntPipe) id: number, @Req() req: Request & { user: AuthUser }) {
    const data = await this.candidatesService.detail(BigInt(id), req.user.role);
    return ApiResponse.ok(data);
  }

  /** 简历库手动编辑/校准 AI 提取字段（REQ-007/008）：ADMIN/HR */
  @Put(':id/profile')
  @RequireRole(Role.ADMIN, Role.HR)
  async updateProfile(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: any,
    @Req() req: Request & { user: AuthUser },
  ) {
    const data = await this.candidatesService.updateProfile(BigInt(id), body, req.user);
    return ApiResponse.ok(data, '简历字段已校准');
  }

  @Post(':id/stage')
  @RequireRole(Role.ADMIN, Role.HR)
  async transition(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { toStage: string; remark?: string },
    @Req() req: Request & { user: AuthUser },
  ) {
    const data = await this.candidatesService.transition(BigInt(id), body.toStage, body.remark, req.user);
    return ApiResponse.ok(data, '阶段流转成功');
  }

  @Post(':id/assign-position')
  @RequireRole(Role.ADMIN, Role.HR)
  async assignPosition(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { positionId: number },
    @Req() req: Request & { user: AuthUser },
  ) {
    const data = await this.candidatesService.assignPosition(BigInt(id), BigInt(body.positionId), req.user);
    return ApiResponse.ok(data, '职位指定成功，候选人进入待筛选');
  }
}
