import { checkAiProviderConfig } from './ai-config-check.util';

describe('checkAiProviderConfig（启动期 AI 配置告警）', () => {
  it('全部缺失：三条告警', () => {
    const warnings = checkAiProviderConfig({});
    expect(warnings).toHaveLength(3);
    expect(warnings.some((w) => w.includes('AI_PROVIDER_BASE_URL'))).toBe(true);
    expect(warnings.some((w) => w.includes('AI_PROVIDER_API_KEY'))).toBe(true);
    expect(warnings.some((w) => w.includes('AI_PROVIDER_MODEL'))).toBe(true);
  });

  it('占位符（change-me / ep-xxxxxxxxxxxx）：API_KEY 与 MODEL 告警', () => {
    const warnings = checkAiProviderConfig({
      AI_PROVIDER_BASE_URL: 'https://ark.cn-beijing.volces.com/api/v3',
      AI_PROVIDER_API_KEY: 'change-me',
      AI_PROVIDER_MODEL: 'ep-xxxxxxxxxxxx',
    });
    expect(warnings.some((w) => w.includes('AI_PROVIDER_API_KEY'))).toBe(true);
    expect(warnings.some((w) => w.includes('AI_PROVIDER_MODEL'))).toBe(true);
  });

  it('API_KEY 含 xxxx：告警', () => {
    const warnings = checkAiProviderConfig({
      AI_PROVIDER_BASE_URL: 'https://ark.cn-beijing.volces.com/api/v3',
      AI_PROVIDER_API_KEY: 'sk-xxxx-1234',
      AI_PROVIDER_MODEL: 'ep-202612250001',
    });
    expect(warnings.some((w) => w.includes('AI_PROVIDER_API_KEY'))).toBe(true);
  });

  it('BASE_URL 非 https:// 开头：告警', () => {
    const warnings = checkAiProviderConfig({
      AI_PROVIDER_BASE_URL: 'http://ark.cn-beijing.volces.com/api/v3',
      AI_PROVIDER_API_KEY: 'test-ark-key-1234567890',
      AI_PROVIDER_MODEL: 'ep-202612250001',
    });
    expect(warnings.some((w) => w.includes('AI_PROVIDER_BASE_URL'))).toBe(true);
  });

  it('真实配置：无告警（就绪）', () => {
    const warnings = checkAiProviderConfig({
      AI_PROVIDER_BASE_URL: 'https://ark.cn-beijing.volces.com/api/v3',
      AI_PROVIDER_API_KEY: 'test-ark-key-1234567890',
      AI_PROVIDER_MODEL: 'ep-202612250001',
    });
    expect(warnings).toEqual([]);
  });
});
