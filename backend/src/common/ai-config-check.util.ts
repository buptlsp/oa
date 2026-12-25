/**
 * 启动期 AI 简历解析配置健康检查（纯函数，可单测）。
 * 返回告警文案数组；空数组表示配置就绪。仅校验占位/缺失，不输出任何密钥明文。
 */
export function checkAiProviderConfig(env: NodeJS.ProcessEnv): string[] {
  const warnings: string[] = [];

  const baseUrl = env.AI_PROVIDER_BASE_URL;
  if (!baseUrl || !/^https:\/\//.test(baseUrl)) {
    warnings.push('AI_PROVIDER_BASE_URL 缺失或非 https:// 开头，简历 AI 解析不可用');
  }

  const apiKey = env.AI_PROVIDER_API_KEY;
  if (!apiKey || apiKey === 'change-me' || /xxxx/i.test(apiKey) || apiKey.trim().length < 16) {
    warnings.push('AI_PROVIDER_API_KEY 缺失或为占位符（change-me / 含 xxxx / 长度过短），简历 AI 解析调用将失败');
  }

  const model = env.AI_PROVIDER_MODEL;
  if (!model || model === 'change-me' || model === 'ep-xxxxxxxxxxxx' || /xxxx/i.test(model)) {
    warnings.push('AI_PROVIDER_MODEL 缺失或为占位符（接入点 ID 未替换，如 ep-xxxxxxxxxxxx），简历 AI 解析调用将失败');
  }

  return warnings;
}
