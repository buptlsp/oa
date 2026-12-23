import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const seeds: Array<{ key: string; value: string; desc: string }> = [
    { key: 'score.pass-threshold', value: '3.0', desc: '面试轮次通过阈值（默认 3.0）' },
    { key: 'position.max-rounds', value: '5', desc: '职位面试轮次上限' },
    { key: 'position.max-interviewers-per-round', value: '5', desc: '每轮可选面试官上限' },
    { key: 'offer.email.retry-limit', value: '5', desc: 'Offer 邮件发送重试上限' },
    { key: 'mail.pull.cron', value: '0 */5 * * * *', desc: '邮箱拉取频率' },
    { key: 'mail.attachment.whitelist', value: 'pdf,doc,docx', desc: '邮件附件白名单' },
    { key: 'position.match.enabled', value: 'true', desc: '邮箱投递职位自动匹配开关' },
  ];
  for (const s of seeds) {
    await prisma.sysConfig.upsert({
      where: { configKey: s.key },
      update: { configValue: s.value },
      create: { configKey: s.key, configValue: s.value, description: s.desc },
    });
  }
  console.log('seed done');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
