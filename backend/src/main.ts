import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';
import { checkAiProviderConfig } from './common/ai-config-check.util';
import { GlobalExceptionFilter } from './common/exception.filter';

// Prisma BigInt 序列化为字符串，避免 JSON.stringify 抛错
(BigInt.prototype as any).toJSON = function () {
  return this.toString();
};

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('api');
  app.use(cookieParser());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  app.useGlobalFilters(new GlobalExceptionFilter());
  app.enableCors({
    origin: true,
    credentials: true,
  });
  const port = Number(process.env.PORT || 3000);
  await app.listen(port);

  // 启动期 AI 配置告警：占位符/缺失配置在部署后立即可见（验收标准 3）
  const configLogger = new Logger('ConfigHealth');
  const warnings = checkAiProviderConfig(process.env);
  if (warnings.length === 0) {
    configLogger.log('[config] AI 简历解析配置已就绪（baseUrl/model）');
  } else {
    for (const w of warnings) configLogger.warn(`[config] ${w}`);
  }

  console.log(`OA backend listening on :${port}`);
}

bootstrap();
