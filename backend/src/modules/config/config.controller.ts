import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiResponse } from '../../common/api-response';
import { RequireRole } from '../../common/security/roles.decorator';
import { Role } from '../../common/security/roles.guard';
import { SystemConfigService } from './system-config.service';

@Controller('configs')
@RequireRole(Role.ADMIN)
export class ConfigController {
  constructor(private configService: SystemConfigService) {}

  @Get()
  async list() {
    return ApiResponse.ok(await this.configService.list());
  }

  @Put()
  async update(@Body() body: { key: string; value: string }) {
    return ApiResponse.ok(await this.configService.update(body.key, body.value), '配置已更新');
  }
}
