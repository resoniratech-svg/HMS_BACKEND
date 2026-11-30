export interface PaginationOptions {
  page?: number;
  limit?: number;
}

export interface PaginatedResult<T> {
  data: T[];
  page: number;
  limit: number;
  total: number;
}

export function parsePagination(query: Record<string, unknown>): { skip: number; take: number; page: number; limit: number } {
  const page = Math.max(1, parseInt(String(query.page ?? '1'), 10) || 1);
  const rawLimit = parseInt(String(query.limit ?? '20'), 10) || 20;
  const limit = Math.min(100, Math.max(1, rawLimit));
  return { skip: (page - 1) * limit, take: limit, page, limit };
}

export function paginatedResponse<T>(data: T[], total: number, page: number, limit: number): PaginatedResult<T> {
  return { data, page, limit, total };
}

export function parseSort(query: Record<string, unknown>, allowedFields: string[], defaultField: string): { field: string; order: 'asc' | 'desc' } {
  const sort = String(query.sort ?? defaultField);
  const field = allowedFields.includes(sort) ? sort : defaultField;
  const order = String(query.order ?? 'desc').toLowerCase() === 'asc' ? 'asc' : 'desc';
  return { field, order };
}
