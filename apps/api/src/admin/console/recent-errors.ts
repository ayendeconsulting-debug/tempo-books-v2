import { CallHandler, ExecutionContext, HttpException, Injectable, NestInterceptor } from '@nestjs/common';
import { Request } from 'express';
import { Observable, catchError, throwError } from 'rxjs';

export interface RecentError {
  at: string;
  method: string;
  path: string;
  status: number;
  message: string;
  name: string;
}

const MAX = 100;
const buffer: RecentError[] = [];

/** Phase 40.7 — newest first, kept in memory by this API process only. */
export function recentErrors(limit = 50): RecentError[] {
  return buffer.slice(0, limit);
}

export function recordError(e: RecentError) {
  buffer.unshift(e);
  if (buffer.length > MAX) buffer.length = MAX;
}

/**
 * Remembers the last server errors (status 500 and up) so the admin console
 * System page can show them. Ids in paths are masked; bodies are never kept.
 */
@Injectable()
export class RecentErrorsInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    return next.handle().pipe(
      catchError((err) => {
        const status = err instanceof HttpException ? err.getStatus() : 500;
        if (status >= 500) {
          const req = context.switchToHttp().getRequest<Request>();
          recordError({
            at: new Date().toISOString(),
            method: (req.method ?? '').toUpperCase(),
            path: maskIds((req.path ?? req.url ?? '').slice(0, 200)),
            status,
            message: (err instanceof Error ? err.message : String(err)).slice(0, 300),
            name: err instanceof Error ? err.name : 'Error',
          });
        }
        return throwError(() => err);
      }),
    );
  }
}

function maskIds(path: string): string {
  return path.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id');
}
