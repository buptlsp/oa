import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PhoneCryptoUtil } from './security/phone-crypto.util';

export const PHONE_CRYPTO = 'PHONE_CRYPTO';

@Global()
@Module({
  providers: [
    {
      provide: PHONE_CRYPTO,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => new PhoneCryptoUtil(config.get<string>('PHONE_MASTER_KEY') || ''),
    },
  ],
  exports: [PHONE_CRYPTO],
})
export class CommonModule {}
