import axios from 'axios';
import { ResumeParseService } from './resume-parse.service';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

function buildService(overrides: Record<string, string | undefined> = {}) {
  const configService = { get: (key: string) => overrides[key] };
  return new ResumeParseService(configService as any);
}

const ARK_ENV = {
  AI_PROVIDER_BASE_URL: 'https://ark.cn-beijing.volces.com/api/v3',
  AI_PROVIDER_API_KEY: 'test-ark-key-1234567890',
  AI_PROVIDER_MODEL: 'ep-202612250001',
};

describe('ResumeParseService.parseStructured（火山方舟运行态调用）', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('未配置 AI_PROVIDER_* 时抛出「AI 解析服务未配置」', async () => {
    const svc = buildService({});
    await expect(svc.parseStructured('简历文本')).rejects.toThrow('AI 解析服务未配置');
    expect(mockedAxios.post).not.toHaveBeenCalled();
  });

  it('请求参数正确：model/messages/temperature=0/response_format=json_object/timeout 可配置', async () => {
    (mockedAxios.post as jest.Mock).mockResolvedValue({
      data: { choices: [{ message: { content: JSON.stringify({ name: '张三', phone: '13800001111' }) } }] },
    });
    const svc = buildService({ ...ARK_ENV, AI_PROVIDER_TIMEOUT_MS: '5000' });
    const result = await svc.parseStructured('简历文本');
    expect(result.name).toBe('张三');
    expect(result.phone).toBe('13800001111');

    const [url, body, options] = (mockedAxios.post as jest.Mock).mock.calls[0] as any[];
    expect(url).toBe('https://ark.cn-beijing.volces.com/api/v3/chat/completions');
    expect(body.model).toBe('ep-202612250001');
    expect(body.messages[0].role).toBe('system');
    expect(body.messages[1]).toEqual({ role: 'user', content: '简历文本' });
    expect(body.temperature).toBe(0);
    expect(body.response_format).toEqual({ type: 'json_object' });
    expect(options.timeout).toBe(5000);
    expect(options.headers.Authorization).toBe('Bearer test-ark-key-1234567890');
  });

  it('未配置 AI_PROVIDER_TIMEOUT_MS 时默认超时 30000ms', async () => {
    (mockedAxios.post as jest.Mock).mockResolvedValue({
      data: { choices: [{ message: { content: JSON.stringify({ name: '张三', phone: '13800001111' }) } }] },
    });
    const svc = buildService({ ...ARK_ENV });
    await svc.parseStructured('简历文本');
    const options = (mockedAxios.post as jest.Mock).mock.calls[0][2] as any;
    expect(options.timeout).toBe(30000);
  });

  it('HTTP 401：错误消息包含状态码与方舟 error.code/message（可诊断）', async () => {
    (mockedAxios.post as jest.Mock).mockRejectedValue({
      isAxiosError: true,
      message: 'Request failed with status code 401',
      response: { status: 401, data: { error: { code: 'AuthenticationError', message: 'invalid api key' } } },
    });
    const svc = buildService({ ...ARK_ENV });
    await expect(svc.parseStructured('简历文本')).rejects.toThrow(/HTTP 401/);
    await expect(svc.parseStructured('简历文本')).rejects.toThrow(/AuthenticationError/);
    await expect(svc.parseStructured('简历文本')).rejects.toThrow(/invalid api key/);
  });

  it('HTTP 404（ModelNotFound）：错误消息包含状态码与 Ark code', async () => {
    (mockedAxios.post as jest.Mock).mockRejectedValue({
      isAxiosError: true,
      message: 'Request failed with status code 404',
      response: { status: 404, data: { error: { code: 'ModelNotFound', message: 'model not found' } } },
    });
    const svc = buildService({ ...ARK_ENV });
    await expect(svc.parseStructured('简历文本')).rejects.toThrow(/HTTP 404/);
    await expect(svc.parseStructured('简历文本')).rejects.toThrow(/ModelNotFound/);
  });

  it('HTTP 错误无 error body：退化为状态码', async () => {
    (mockedAxios.post as jest.Mock).mockRejectedValue({
      isAxiosError: true,
      message: 'Request failed with status code 500',
      response: { status: 500, data: {} },
    });
    const svc = buildService({ ...ARK_ENV });
    await expect(svc.parseStructured('简历文本')).rejects.toThrow(/火山方舟调用失败 HTTP 500/);
  });

  it('超时（ECONNABORTED）：错误消息包含超时标识与阈值', async () => {
    (mockedAxios.post as jest.Mock).mockRejectedValue({
      code: 'ECONNABORTED',
      message: 'timeout of 30000ms exceeded',
      isAxiosError: true,
    });
    const svc = buildService({ ...ARK_ENV });
    await expect(svc.parseStructured('简历文本')).rejects.toThrow(/火山方舟调用超时（>30000ms）/);
    await expect(svc.parseStructured('简历文本')).rejects.toThrow(/AI_PROVIDER_TIMEOUT_MS/);
  });

  it('LLM 未返回内容：抛出可诊断错误', async () => {
    (mockedAxios.post as jest.Mock).mockResolvedValue({ data: { choices: [{ message: { content: '' } }] } });
    const svc = buildService({ ...ARK_ENV });
    await expect(svc.parseStructured('简历文本')).rejects.toThrow(/LLM 未返回内容/);
  });

  it('正常返回：normalize 提取姓名/手机号/邮箱/最高学历与经历', async () => {
    (mockedAxios.post as jest.Mock).mockResolvedValue({
      data: {
        choices: [
          {
            message: {
              content: JSON.stringify({
                name: '李四',
                phone: '13912345678',
                email: 'li@example.com',
                age: 28,
                highest_education: '本科',
                education_experiences: [
                  { school: 'XX大学', degree: '本科', major: '计算机', start_date: '2016-09', end_date: '2020-06' },
                ],
                work_experiences: [
                  { company: 'YY科技', title: '开发', start_date: '2020-07', end_date: '2023-06', description: '负责后端' },
                ],
              }),
            },
          },
        ],
      },
    });
    const svc = buildService({ ...ARK_ENV });
    const result = await svc.parseStructured('简历文本');
    expect(result.name).toBe('李四');
    expect(result.phone).toBe('13912345678');
    expect(result.email).toBe('li@example.com');
    expect(result.age).toBe(28);
    expect(result.highestEducation).toBe('本科');
    expect(result.educationExperiences?.[0].school).toBe('XX大学');
    expect(result.workExperiences?.[0].company).toBe('YY科技');
  });

  it('非全日制学历不作为最高学历（全日制过滤）', async () => {
    (mockedAxios.post as jest.Mock).mockResolvedValue({
      data: {
        choices: [
          {
            message: {
              content: JSON.stringify({ name: '王五', phone: '13712345678', highest_education: '非全日制本科' }),
            },
          },
        ],
      },
    });
    const svc = buildService({ ...ARK_ENV });
    const result = await svc.parseStructured('简历文本');
    expect(result.name).toBe('王五');
    expect(result.highestEducation).toBeUndefined();
  });
});
