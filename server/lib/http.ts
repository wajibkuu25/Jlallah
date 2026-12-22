import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { sql, type Sql } from '../db';

export class ApiError extends Error {
  constructor(public status: number, message: string, public code = 'error', public details?: unknown) {
    super(message);
  }
}
export const bad = (m: string, d?: unknown) => new ApiError(400, m, 'bad_request', d);
export const notFound = (m = 'Data tidak ditemukan.') => new ApiError(404, m, 'not_found');

/** Membungkus handler async; nilai kembalian dikirim sebagai JSON. */
export const h =
  (fn: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) => {
    fn(req, res)
      .then((out) => {
        if (!res.headersSent && !res.writableEnded) res.json(out ?? { ok: true });
      })
      .catch(next);
  };

export function parse<S extends z.ZodType>(schema: S, data: unknown): z.infer<S> {
  const r = schema.safeParse(data);
  if (r.success) return r.data;
  const first = r.error.issues[0];
  throw new ApiError(422, first?.message || 'Data tidak valid.', 'validation', r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);
export function idParam(req: Request, name = 'id'): string {
  const v = req.params[name];
  if (!isUuid(v)) throw notFound();
  return v;
}
export function paging(req: Request, def = 20) {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || def));
  return { page, limit, offset: (page - 1) * limit };
}
export const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
export const likeEscape = (s: string) => `%${s.replace(/[\\%_]/g, (c) => '\\' + c)}%`;

export async function audit(req: Request | null, action: string, detail: Record<string, unknown> = {}, q: Sql = sql, userId?: string) {
  await q('INSERT INTO audit_logs (user_id, action, detail, ip) VALUES ($1,$2,$3::jsonb,$4)', [
    userId ?? req?.user?.id ?? null, action, JSON.stringify(detail), req?.ip ?? null,
  ]);
}
