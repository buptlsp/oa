import { Body, Controller, Get, Param, ParseIntPipe, Post, Put, Query, Req } from '@nestjs/common';
import { Request } from 'express';
import { ApiResponse } from '../../common/api-response';
import { AuthUser } from '../../common/security/jwt-auth.guard';
import { RequireRole } from '../../common/security/roles.decorator';
import { Role } from '../../common/security/roles.guard';
import { PositionsService } from './positions.service';

@Controller('positions')
@RequireRole(Role.ADMIN, Role.HR)
export class PositionsController {
  constructor(private positionsService: PositionsService) {}

  @Get()
  async list(@Query('status') status?: string) {
    return ApiResponse.ok(await this.positionsService.list(status));
  }

  @Get(':id')
  async detail(@Param('id', ParseIntPipe) id: number) {
    return ApiResponse.ok(await this.positionsService.detail(BigInt(id)));
  }

  @Post()
  async create(@Body() body: any, @Req() req: Request & { user: AuthUser }) {
    return ApiResponse.ok(await this.positionsService.create(body, req.user), '职位创建成功');
  }

  @Put(':id')
  async update(@Param('id', ParseIntPipe) id: number, @Body() body: any) {
    return ApiResponse.ok(await this.positionsService.update(BigInt(id), body), '职位更新成功');
  }

  @Post(':id/publish')
  async publish(@Param('id', ParseIntPipe) id: number) {
    return ApiResponse.ok(await this.positionsService.publish(BigInt(id)), '职位已发布');
  }

  @Post(':id/close')
  async close(@Param('id', ParseIntPipe) id: number) {
    return ApiResponse.ok(await this.positionsService.close(BigInt(id)), '职位已关闭，存量候选人继续流转');
  }
}
