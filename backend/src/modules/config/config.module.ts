import { Module } from '@nestjs/common';
import { ConfigController } from './config.controller';
import { SystemConfigService } from './system-config.service';

@Module({
  controllers: [ConfigController],
  providers: [SystemConfigService],
  exports: [SystemConfigService],
})
export class ConfigModule {}
