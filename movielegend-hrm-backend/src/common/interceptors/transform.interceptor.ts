import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, map } from 'rxjs';
import { ApiSuccessResponse } from '../interfaces/api-response.interface';

interface MessagePayload<T> {
  data: T;
  message?: string;
}

function isMessagePayload<T>(value: T | MessagePayload<T>): value is MessagePayload<T> {
  return typeof value === 'object' && value !== null && 'data' in value;
}

@Injectable()
export class TransformInterceptor<T> implements NestInterceptor<T, ApiSuccessResponse<T>> {
  intercept(_context: ExecutionContext, next: CallHandler<T>): Observable<ApiSuccessResponse<T>> {
    return next.handle().pipe(
      map((value: T | MessagePayload<T>) => {
        if (isMessagePayload(value)) {
          return {
            success: true,
            data: value.data,
            message: value.message,
          };
        }
        return {
          success: true,
          data: value,
        };
      }),
    );
  }
}
