import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { BizException } from '../../common/errors';

@Injectable()
export class SystemConfigService {
  constructor(private prisma: PrismaService) {}

  async list() {
    const rows = await this.prisma.sysConfig.findMany({ orderBy: { configKey: 'asc' } });
    return rows.map((c) => ({ key: c.configKey, value: c.configValue, description: c.description }));
  }

  async update(key: string, value: string) {
    if (!key) throw BizException.badRequest('配置 key 必填');
    await this.prisma.sysConfig.upsert({
      where: { configKey: key },
      update: { configValue: value },
      create: { configKey: key, configValue: value },
    });
    return { key, value };
  }
}
