import { CallHandler, ExecutionContext, HttpException, Injectable, Logger, NestInterceptor } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Request, Response } from 'express';
import { Observable, catchError, tap, throwError } from 'rxjs';
import { Repository } from 'typeorm';
import { AdminAuditLog } from '../../entities/admin-audit-log.entity';
import { isAdminConsolePath } from '../../auth/jwt.strategy';

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
/** POST endpoints that only read (no audit row). */
const READ_ONLY_POSTS = [/\/preview$/, /\/generate-link$/];
const SECRET_KEY = /secret|token|password|api[_-]?key|authorization/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VERB: Record<string, string> = { PATCH: 'update', PUT: 'update', DELETE: 'delete' };
const COLLECTIONS = new Set(['campaigns', 'leads', 'templates', 'automations', 'partners']);

/**
 * Phase 40.7 — writes an admin_audit_logs row for every data-changing
 * request a platform admin makes to an admin endpoint, successful or not.
 * Registered globally from AdminModule; other requests pass straight through.
 */
@Injectable()
export class AdminAuditInterceptor implements NestInterceptor {
  private readonly logger = new Logger(AdminAuditInterceptor.name);

  constructor(@InjectRepository(AdminAuditLog) private readonly repo: Repository<AdminAuditLog>) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const req = context.switchToHttp().getRequest<Request>();
    const method = (req.method ?? 'GET').toUpperCase();
    const path = req.path ?? req.url ?? '';
    if (READ_METHODS.has(method) || !isAdminConsolePath(req) || READ_ONLY_POSTS.some((r) => r.test(path))) {
      return next.handle();
    }

    return next.handle().pipe(
      tap(() => {
        const res = context.switchToHttp().getResponse<Response>();
        void this.write(req, method, path, res.statusCode ?? 200);
      }),
      catchError((err) => {
        const status = err instanceof HttpException ? err.getStatus() : 500;
        void this.write(req, method, path, status, err instanceof Error ? err.message : String(err));
        return throwError(() => err);
      }),
    );
  }

  private async write(req: Request, method: string, path: string, status: number, error?: string) {
    const userId = req.user?.userId;
    if (!userId || req.user?.platform_role !== 'admin') return;
    const { action, targetId } = describeAdminAction(method, path);
    const details: Record<string, any> = {};
    const body = redact(req.body);
    if (body && Object.keys(body).length) details.body = body;
    if (req.query && Object.keys(req.query).length) details.query = redact(req.query);
    if (error) details.error = error.slice(0, 500);
    try {
      await this.repo.insert({
        admin_user_id: userId,
        action,
        method,
        path: path.slice(0, 300),
        target_id: targetId,
        details: Object.keys(details).length ? details : null,
        status_code: status,
        success: status < 400,
        ip: (req.ip ?? '').slice(0, 64) || null,
      });
    } catch (err) {
      this.logger.error(`Admin audit write failed for ${method} ${path}: ${(err as Error).message}`);
    }
  }
}

/** "POST /admin/campaigns/<id>/send" → { action: "campaigns.send", targetId: "<id>" }. */
export function describeAdminAction(method: string, path: string): { action: string; targetId: string | null } {
  const parts = path.split('?')[0].split('/').filter(Boolean);
  if (parts[0] === 'admin') parts.shift();
  let targetId: string | null = null;
  const words: string[] = [];
  for (const p of parts) {
    if (UUID.test(p) || /^(org|user|inv)_[A-Za-z0-9]+$/.test(p)) {
      targetId ??= p;
    } else {
      words.push(p);
    }
  }
  // POST to a collection creates; POST to anything else (send, cancel,
  // comp, seed-all...) is named by its path. Other methods add their verb.
  const last = words[words.length - 1] ?? '';
  const action =
    method === 'POST'
      ? (COLLECTIONS.has(last) && parts[parts.length - 1] === last ? [...words, 'create'] : words).join('.')
      : [...words, VERB[method] ?? method.toLowerCase()].join('.');
  return { action: action.slice(0, 80) || method.toLowerCase(), targetId };
}

function redact(value: any, depth = 0): any {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return value.length > 300 ? `${value.slice(0, 300)}… (${value.length} chars)` : value;
  if (typeof value !== 'object') return value;
  if (depth > 3) return '[nested]';
  if (Array.isArray(value)) {
    const head = value.slice(0, 25).map((v) => redact(v, depth + 1));
    return value.length > 25 ? [...head, `… ${value.length - 25} more`] : head;
  }
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(value)) out[k] = SECRET_KEY.test(k) ? '[redacted]' : redact(v, depth + 1);
  return out;
}
