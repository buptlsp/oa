import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';

export interface FeishuUserInfo {
  unionId: string;
  openId: string;
  name: string;
  avatarUrl?: string;
}

@Injectable()
export class FeishuOAuthService {
  private readonly logger = new Logger(FeishuOAuthService.name);

  constructor(private configService: ConfigService) {}

  getAuthorizeUrl(state: string): string {
    const appId = this.configService.get<string>('FEISHU_APP_ID') || '';
    const redirectUri = this.configService.get<string>('FEISHU_REDIRECT_URI') || '';
    if (!appId || !redirectUri) throw new Error('飞书 OAuth 未配置');
    const params = new URLSearchParams({
      app_id: appId,
      redirect_uri: redirectUri,
      state,
    });
    return `https://open.feishu.cn/open-apis/authen/v1/authorize?${params.toString()}`;
  }

  /** 授权码换取用户信息（OIDC access_token + user_info） */
  async getUserInfoByCode(code: string): Promise<FeishuUserInfo> {
    const appId = this.configService.get<string>('FEISHU_APP_ID') || '';
    const appSecret = this.configService.get<string>('FEISHU_APP_SECRET') || '';
    if (!appId || !appSecret) throw new Error('飞书 OAuth 未配置');

    // 1. 获取应用 tenant_access_token（OIDC 换 token 接口要求请求头携带 app access token）
    const tatResp = await axios.post(
      'https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal',
      { app_id: appId, app_secret: appSecret },
      { timeout: 5000 },
    );
    const tenantAccessToken = tatResp.data?.tenant_access_token;
    if (!tenantAccessToken) {
      throw new Error(`获取飞书 tenant_access_token 失败: ${tatResp.data?.code || ''} ${tatResp.data?.msg || ''}`);
    }

    const tokenResp = await axios.post(
      'https://open.feishu.cn/open-apis/authen/v1/oidc/access_token',
      {
        grant_type: 'authorization_code',
        client_id: appId,
        code,
      },
      { timeout: 5000, headers: { Authorization: `Bearer ${tenantAccessToken}` } },
    );
    const accessToken = tokenResp.data?.data?.access_token;
    if (!accessToken) {
      throw new Error(`飞书授权码换取 access_token 失败: ${tokenResp.data?.code || ''} ${tokenResp.data?.message || tokenResp.data?.msg || ''}`);
    }

    const userResp = await axios.get('https://open.feishu.cn/open-apis/authen/v1/user_info', {
      timeout: 5000,
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const data = userResp.data?.data;
    if (!data?.union_id) {
      throw new Error(`飞书用户信息获取失败（未获取到 union_id）: ${userResp.data?.code || ''} ${userResp.data?.message || userResp.data?.msg || ''}`);
    }
    return {
      unionId: data.union_id,
      openId: data.open_id || '',
      name: data.name || '飞书用户',
      avatarUrl: data.avatar_url || undefined,
    };
  }
}
