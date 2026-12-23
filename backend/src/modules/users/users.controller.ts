import { Body, Controller, Get, Param, ParseIntPipe, Put, Query } from '@nestjs/common';
import { ApiResponse } from '../../common/api-response';
import { RequireRole } from '../../common/security/roles.decorator';
import { Role } from '../../common/security/roles.guard';
import { UsersService } from './users.service';

@Controller('users')
export class UsersController {
  constructor(private usersService: UsersService) {}

  @Get()
  @RequireRole(Role.ADMIN, Role.HR, Role.INTERVIEWER)
  async list(@Query('role') role?: string) {
    return ApiResponse.ok(await this.usersService.list(role));
  }

  @Put(':id/role')
  @RequireRole(Role.ADMIN)
  async updateRole(@Param('id', ParseIntPipe) id: number, @Body() body: { role: string }) {
    return ApiResponse.ok(await this.usersService.updateRole(BigInt(id), body.role), '角色已更新');
  }
}
