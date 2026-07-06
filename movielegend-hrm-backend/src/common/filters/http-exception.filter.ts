import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Response } from 'express';
import { ApiErrorResponse } from '../interfaces/api-response.interface';

interface ErrorBody {
  code?: string;
  message?: string | string[];
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const status =
      exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    const exceptionResponse = exception instanceof HttpException ? exception.getResponse() : null;
    const body = this.toErrorBody(exceptionResponse);

    const payload: ApiErrorResponse = {
      success: false,
      error: {
        code: body.code ?? this.defaultCode(status),
        message: this.toMessage(body.message, status),
      },
    };

    response.status(status).json(payload);
  }

  private toErrorBody(value: unknown): ErrorBody {
    if (typeof value === 'object' && value !== null) {
      return value as ErrorBody;
    }
    if (typeof value === 'string') {
      return { message: value };
    }
    return {};
  }

  private toMessage(message: string | string[] | undefined, status: number): string {
    if (Array.isArray(message)) {
      return message.join('; ');
    }
    return message ?? (status >= 500 ? 'Loi he thong' : 'Yeu cau khong hop le');
  }

  private defaultCode(status: number): string {
    if (status === HttpStatus.UNAUTHORIZED) return 'UNAUTHORIZED';
    if (status === HttpStatus.FORBIDDEN) return 'FORBIDDEN';
    if (status === HttpStatus.NOT_FOUND) return 'NOT_FOUND';
    if (status === HttpStatus.CONFLICT) return 'CONFLICT';
    if (status === HttpStatus.BAD_REQUEST) return 'BAD_REQUEST';
    return 'INTERNAL_SERVER_ERROR';
  }
}
