/** 统一响应体 {code, message, data}：code=0 表示成功 */
export class ApiResponse<T> {
  code: number;
  message: string;
  data: T | null;

  constructor(code: number, message: string, data: T | null = null) {
    this.code = code;
    this.message = message;
    this.data = data;
  }

  static ok<T>(data: T, message = 'ok'): ApiResponse<T> {
    return new ApiResponse<T>(0, message, data);
  }

  static error(code: number, message: string): ApiResponse<null> {
    return new ApiResponse<null>(code, message, null);
  }
}

/** 业务错误码 */
export const ErrorCode = {
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  STATE_MACHINE: 422,
  VALIDATION: 400,
  INTERNAL: 500,
} as const;
