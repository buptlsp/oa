import { Body, Controller, Get, Param, ParseIntPipe, Post, Req, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { Request } from 'express';
import { ApiResponse } from '../../common/api-response';
import { AuthUser } from '../../common/security/jwt-auth.guard';
import { RequireRole } from '../../common/security/roles.decorator';
import { Role } from '../../common/security/roles.guard';
import { ResumesService } from './resumes.service';

@Controller('resumes')
export class ResumesController {
  constructor(private resumesService: ResumesService) {}

  /** 上传入库：HR/管理员批量（HR 上传，可选招聘来源）；员工单份内推（必选发布中职位，记录内推人） */
  @Post('upload')
  @RequireRole(Role.ADMIN, Role.HR, Role.EMPLOYEE)
  @UseInterceptors(FilesInterceptor('files', 20))
  async upload(
    @UploadedFiles() files: Express.Multer.File[],
    @Body() body: { positionId?: string; source?: string },
    @Req() req: Request & { user: AuthUser },
  ) {
    const results = await this.resumesService.upload(files, body, req.user);
    return ApiResponse.ok(results, '简历上传入库完成');
  }

  /** 我的内推记录（员工仅可见自己的内推上传） */
  @Get('my-referrals')
  @RequireRole(Role.ADMIN, Role.HR, Role.EMPLOYEE)
  async myReferrals(@Req() req: Request & { user: AuthUser }) {
    return ApiResponse.ok(await this.resumesService.myReferrals(req.user));
  }

  /** 解析失败补录手机号（触发去重合并） */
  @Post(':id/patch-phone')
  @RequireRole(Role.ADMIN, Role.HR)
  async patchPhone(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { phone: string },
    @Req() req: Request & { user: AuthUser },
  ) {
    const result = await this.resumesService.patchPhone(BigInt(id), body?.phone, req.user);
    return ApiResponse.ok(result, '手机号补录成功');
  }

  /** 重新解析 */
  @Post(':id/reparse')
  @RequireRole(Role.ADMIN, Role.HR)
  async reparse(@Param('id', ParseIntPipe) id: number, @Req() req: Request & { user: AuthUser }) {
    const result = await this.resumesService.reparse(BigInt(id), req.user);
    return ApiResponse.ok(result, result.parseStatus === 'SUCCESS' ? '重新解析成功' : '重新解析失败，请人工补录');
  }
}
