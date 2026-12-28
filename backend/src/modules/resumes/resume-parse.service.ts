import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import fs from 'fs';
import mammoth from 'mammoth';
import pdfParse from 'pdf-parse';
import { BizException } from '../../common/errors';

export interface EducationExperience {
  school?: string;
  degree?: string;
  major?: string;
  startDate?: string;
  endDate?: string;
}

export interface WorkExperience {
  company?: string;
  title?: string;
  startDate?: string;
  endDate?: string;
  description?: string;
}

export interface ParsedResume {
  name?: string;
  phone?: string;
  email?: string;
  age?: number;
  highestEducation?: string;
  educationExperiences?: EducationExperience[];
  workExperiences?: WorkExperience[];
}

export const PHONE_REGEX = /^1[3-9]\d{9}$/;

const FULL_TIME_ONLY_MARKERS = ['非全日制', '在职', '函授', '自考'];

/** 方舟单次调用超时默认值（ms）；可通过 AI_PROVIDER_TIMEOUT_MS 覆盖 */
const DEFAULT_AI_PROVIDER_TIMEOUT_MS = 30000;

@Injectable()
export class ResumeParseService {
  private readonly logger = new Logger(ResumeParseService.name);

  constructor(private configService: ConfigService) {}

  /** 读取方舟调用超时（ms），非法/未配置时回退默认 30000 */
  private aiTimeoutMs(): number {
    const raw = this.configService.get<string>('AI_PROVIDER_TIMEOUT_MS');
    const parsed = Number(raw);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : DEFAULT_AI_PROVIDER_TIMEOUT_MS;
  }

  /** 从简历文件中抽取纯文本（pdf/docx；旧版 .doc 暂不支持） */
  async extractText(filePath: string, fileType?: string | null): Promise<string> {
    const ext = (fileType || '').toLowerCase().replace(/^\./, '');
    if (ext === 'pdf') {
      const data = await pdfParse(fs.readFileSync(filePath));
      return data.text || '';
    }
    if (ext === 'docx') {
      const result = await mammoth.extractRawText({ path: filePath });
      return result.value || '';
    }
    if (ext === 'doc') {
      throw new BizException('暂不支持旧版 .doc 格式，请转换为 PDF/DOCX 后重新解析', 400);
    }
    throw new BizException(`不支持的简历附件类型：${fileType || '未知'}`, 400);
  }

  /** 调用 LLM（OpenAI 兼容协议）提取结构化简历信息；失败/未配置抛出异常 */
  async parseStructured(text: string): Promise<ParsedResume> {
    const baseUrl = this.configService.get<string>('AI_PROVIDER_BASE_URL');
    const apiKey = this.configService.get<string>('AI_PROVIDER_API_KEY');
    const model = this.configService.get<string>('AI_PROVIDER_MODEL');
    if (!baseUrl || !apiKey || !model) {
      throw new BizException('AI 解析服务未配置', 400);
    }
    const systemPrompt = [
      '你是一名专业的简历信息提取助手。请从用户提供的简历文本中提取结构化信息，并仅输出 JSON 对象（不要输出任何其他文字）。',
      'JSON 字段约定（键名固定）：',
      '{"name":"姓名","phone":"手机号(11位大陆手机号，无则null)","email":"邮箱(无则null)","age":年龄数字(无则null),',
      '"highest_education":"最高学历(仅认定全日制学历；非全日制/在职/函授/自考学历不得作为最高学历；无则null)",',
      '"education_experiences":[{"school":"学校","degree":"学历","major":"专业","start_date":"开始时间","end_date":"结束时间"}],',
      '"work_experiences":[{"company":"公司","title":"职位","start_date":"开始时间","end_date":"结束时间","description":"职责描述"}]}',
    ].join('\n');
    const timeoutMs = this.aiTimeoutMs();
    try {
      const resp = await axios.post(
        `${baseUrl}/chat/completions`,
        {
          model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: text.slice(0, 20000) },
          ],
          temperature: 0,
          response_format: { type: 'json_object' },
        },
        {
          timeout: timeoutMs,
          headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        },
      );
      const content = resp.data?.choices?.[0]?.message?.content;
      if (!content) throw new Error('LLM 未返回内容');
      return this.normalize(JSON.parse(content));
    } catch (e: any) {
      const diagnostic = this.toDiagnosticMessage(e, timeoutMs);
      this.logger.warn(`AI 解析失败: ${diagnostic}`);
      throw new BizException(`简历 AI 解析失败：${diagnostic}`, 400);
    }
  }

  /**
   * 将运行态调用错误转为可诊断错误串（供 parse_error 落库与前端展示）：
   * - 超时（ECONNABORTED / timeout of ... exceeded）→ 显式标注超时与阈值
   * - Axios HTTP 错误 → 提取方舟标准错误体 { error: { code, message } }，缺失时退化为状态码
   * - 其它（LLM 未返回内容 / JSON 解析 / 网络等）→ e.message
   */
  private toDiagnosticMessage(e: any, timeoutMs: number): string {
    if (!e) return '未知错误';
    if (e.code === 'ECONNABORTED' || /timeout of \d+ms exceeded/.test(String(e.message || ''))) {
      return `火山方舟调用超时（>${timeoutMs}ms），请检查模型响应速度或调大 AI_PROVIDER_TIMEOUT_MS`;
    }
    if (e.isAxiosError && e.response) {
      const status = e.response.status;
      const arkError = e.response.data?.error;
      if (arkError && (arkError.code || arkError.message)) {
        return `火山方舟调用失败 HTTP ${status} ${arkError.code || ''}: ${arkError.message || ''}`.trim();
      }
      return `火山方舟调用失败 HTTP ${status}`;
    }
    return e?.message || String(e);
  }

  private normalize(raw: any): ParsedResume {
    const pick = (obj: any, keys: string[]) => {
      for (const k of keys) if (obj && obj[k] !== undefined && obj[k] !== null) return obj[k];
      return undefined;
    };
    const edu: EducationExperience[] = Array.isArray(raw.education_experiences || raw.educationExperiences)
      ? (raw.education_experiences || raw.educationExperiences).map((e: any) => ({
          school: pick(e, ['school', '学校']),
          degree: pick(e, ['degree', '学历']),
          major: pick(e, ['major', '专业']),
          startDate: pick(e, ['start_date', 'startDate']),
          endDate: pick(e, ['end_date', 'endDate']),
        }))
      : [];
    const work: WorkExperience[] = Array.isArray(raw.work_experiences || raw.workExperiences)
      ? (raw.work_experiences || raw.workExperiences).map((w: any) => ({
          company: pick(w, ['company', '公司']),
          title: pick(w, ['title', '职位']),
          startDate: pick(w, ['start_date', 'startDate']),
          endDate: pick(w, ['end_date', 'endDate']),
          description: pick(w, ['description', '职责描述']),
        }))
      : [];
    const highest = pick(raw, ['highest_education', 'highestEducation']);
    const fullTimeHighest =
      highest && FULL_TIME_ONLY_MARKERS.some((m) => String(highest).includes(m)) ? undefined : highest;
    const phone = pick(raw, ['phone']);
    return {
      name: pick(raw, ['name']),
      phone: phone ? String(phone).trim() : undefined,
      email: pick(raw, ['email']),
      age: typeof pick(raw, ['age']) === 'number' ? pick(raw, ['age']) : undefined,
      highestEducation: fullTimeHighest,
      educationExperiences: edu,
      workExperiences: work,
    };
  }

  static isValidPhone(phone?: string | null): boolean {
    return !!phone && PHONE_REGEX.test(phone);
  }
}
