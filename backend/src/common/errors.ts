import { HttpStatus } from '@nestjs/common';

/** 业务异常：携带业务错误码（响应体 code）与 HTTP 状态码 */
export class BizException extends Error {
  readonly code: number;
  readonly httpStatus: number;

  constructor(message: string, code = 400, httpStatus: number = HttpStatus.BAD_REQUEST) {
    super(message);
    this.code = code;
    this.httpStatus = httpStatus;
  }

  static badRequest(message: string): BizException {
    return new BizException(message, 400, HttpStatus.BAD_REQUEST);
  }

  static unauthorized(message = '未登录或登录已过期'): BizException {
    return new BizException(message, 401, HttpStatus.UNAUTHORIZED);
  }

  static forbidden(message = '无权限执行该操作'): BizException {
    return new BizException(message, 403, HttpStatus.FORBIDDEN);
  }

  static notFound(message = '资源不存在'): BizException {
    return new BizException(message, 404, HttpStatus.NOT_FOUND);
  }

  static conflict(message: string): BizException {
    return new BizException(message, 409, HttpStatus.CONFLICT);
  }

  static stateMachine(message: string): BizException {
    return new BizException(message, 422, HttpStatus.UNPROCESSABLE_ENTITY);
  }
}
