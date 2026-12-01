import type { Ctx } from './server';

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 500;

/** What `page` and `page_size` in the query ask for, bounded the same way the cloud bounds them. */
export function pageParams(ctx: Ctx): { page: number; size: number; offset: number } {
  const page = Math.max(1, Number(ctx.query.get('page')) || 1);
  const size = Math.min(MAX_PAGE_SIZE, Math.max(1, Number(ctx.query.get('page_size')) || DEFAULT_PAGE_SIZE));
  return { page, size, offset: (page - 1) * size };
}

function link(ctx: Ctx, page: number): string {
  const q = new URLSearchParams(ctx.query);
  q.set('page', String(page));
  return `${ctx.origin}/api/v1${ctx.path}?${q.toString()}`;
}

/** The list envelope every cloud list endpoint uses. */
export function paginated<T>(ctx: Ctx, total: number, results: T[]): { count: number; next: string | null; previous: string | null; results: T[] } {
  const { page, size } = pageParams(ctx);
  return {
    count: total,
    next: page * size < total ? link(ctx, page + 1) : null,
    previous: page > 1 ? link(ctx, page - 1) : null,
    results,
  };
}

export function notFound(): { status: number; body: unknown } {
  return { status: 404, body: { detail: 'Not found.' } };
}

export function badRequest(detail: unknown): { status: number; body: unknown } {
  return { status: 400, body: typeof detail === 'string' ? { detail } : detail };
}

export function forbidden(detail = 'You do not have permission to perform this action.'): { status: number; body: unknown } {
  return { status: 403, body: { detail } };
}
