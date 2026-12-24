import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { FeishuOAuthService } from './feishu-oauth.service';

@Module({
  controllers: [AuthController],
  providers: [AuthService, FeishuOAuthService],
  exports: [AuthService],
})
export class AuthModule {}
