import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { Response } from 'express';
import { ApiResponse } from './api-response';
import { BizException } from './errors';

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    if (res.headersSent) return;

    if (exception instanceof BizException) {
      res.status(exception.httpStatus).json(ApiResponse.error(exception.code, exception.message));
      return;
    }
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const resp = exception.getResponse() as any;
      const message = typeof resp === 'string' ? resp : Array.isArray(resp?.message) ? resp.message.join('；') : resp?.message || exception.message;
      res.status(status).json(ApiResponse.error(status, message));
      return;
    }
    this.logger.error(exception instanceof Error ? exception.stack : String(exception));
    res.status(HttpStatus.INTERNAL_SERVER_ERROR).json(ApiResponse.error(500, '服务器内部错误'));
  }
}
