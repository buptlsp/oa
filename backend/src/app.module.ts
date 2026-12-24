import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { ScheduleModule } from '@nestjs/schedule';
import { CommonModule } from './common/common.module';
import { JwtAuthGuard } from './common/security/jwt-auth.guard';
import { RolesGuard } from './common/security/roles.guard';
import { AuthModule } from './modules/auth/auth.module';
import { CandidatesModule } from './modules/candidates/candidates.module';
import { ConfigModule as SysConfigModule } from './modules/config/config.module';
import { InterviewsModule } from './modules/interviews/interviews.module';
import { MailModule } from './modules/mail/mail.module';
import { OffersModule } from './modules/offers/offers.module';
import { PositionsModule } from './modules/positions/positions.module';
import { ResumesModule } from './modules/resumes/resumes.module';
import { UsersModule } from './modules/users/users.module';
import { PrismaModule } from './prisma/prisma.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('JWT_SECRET') || 'dev-secret-change-me',
        signOptions: { expiresIn: `${Number(config.get<string>('JWT_EXPIRE_HOURS') || 2)}h` },
      }),
    }),
    PrismaModule,
    CommonModule,
    AuthModule,
    UsersModule,
    PositionsModule,
    CandidatesModule,
    ResumesModule,
    InterviewsModule,
    OffersModule,
    MailModule,
    SysConfigModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
