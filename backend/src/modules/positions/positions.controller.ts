import { Body, Controller, Get, Param, ParseIntPipe, Post, Put, Query, Req } from '@nestjs/common';
import { Request } from 'express';
import { ApiResponse } from '../../common/api-response';
import { AuthUser } from '../../common/security/jwt-auth.guard';
import { BizException } from '../../common/errors';
import { RequireRole } from '../../common/security/roles.decorator';
import { Role } from '../../common/security/roles.guard';
import { PositionsService } from './positions.service';

@Controller('positions')
export class PositionsController {
  constructor(private positionsService: PositionsService) {}

  /**
   * 职位列表：ADMIN/HR 全量（可按状态筛选）；EMPLOYEE 仅可读取发布中职位（只读、最小字段，
   * 供内推选择投递职位，REQ-006.3/006.8）。员工必须显式指定 status=PUBLISHED，其余访问一律 403
   * （最小化访问：员工不得浏览草稿/已关闭职位或其他管理列表，REQ-015）。
   */
  @Get()
  @RequireRole(Role.ADMIN, Role.HR, Role.EMPLOYEE)
  async list(@Req() req: Request & { user: AuthUser }, @Query('status') status?: string) {
    if (req.user.role === Role.EMPLOYEE) {
      if (status !== 'PUBLISHED') {
        throw BizException.forbidden('员工仅可查看发布中职位列表');
      }
      return ApiResponse.ok(await this.positionsService.listPublishedForEmployee());
    }
    return ApiResponse.ok(await this.positionsService.list(status));
  }

  /** 职位详情（含轮次与每轮面试官配置）：仅 ADMIN/HR */
  @Get(':id')
  @RequireRole(Role.ADMIN, Role.HR)
  async detail(@Param('id', ParseIntPipe) id: number) {
    return ApiResponse.ok(await this.positionsService.detail(BigInt(id)));
  }

  @Post()
  @RequireRole(Role.ADMIN, Role.HR)
  async create(@Body() body: any, @Req() req: Request & { user: AuthUser }) {
    return ApiResponse.ok(await this.positionsService.create(body, req.user), '职位创建成功');
  }

  @Put(':id')
  @RequireRole(Role.ADMIN, Role.HR)
  async update(@Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return ApiResponse.ok(await this.positionsService.update(BigInt(id), body), '职位更新成功');
  }

  @Post(':id/publish')
  @RequireRole(Role.ADMIN, Role.HR)
  async publish(@Param('id', ParseIntPipe) id: number) {
    return ApiResponse.ok(await this.positionsService.publish(BigInt(id)), '职位已发布');
  }

  @Post(':id/close')
  @RequireRole(Role.ADMIN, Role.HR)
  async close(@Param('id', ParseIntPipe) id: number) {
    return ApiResponse.ok(await this.positionsService.close(BigInt(id)), '职位已关闭，存量候选人继续流转');
  }
}
