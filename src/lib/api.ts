export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function api<T>(
  path: string,
  options: { method?: string; body?: unknown; headers?: Record<string, string>; signal?: AbortSignal } = {},
): Promise<T> {
  const isFile = typeof Blob !== 'undefined' && options.body instanceof Blob;
  const response = await fetch(path, {
    method: options.method,
    signal: options.signal,
    headers: {
      ...(options.body !== undefined && !isFile ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
    body: options.body === undefined ? undefined : isFile ? (options.body as Blob) : JSON.stringify(options.body),
  });
  let result: { error?: { message?: string } };
  try {
    result = await response.json();
  } catch {
    throw new Error('本地服务未返回有效响应，请确认服务正在运行。');
  }
  if (!response.ok) throw new ApiError(result.error?.message || `请求失败（${response.status}）`, response.status);
  return result as T;
}

export const errorMessage = (error: unknown) => (error instanceof Error ? error.message : '操作未完成，请重试。');
