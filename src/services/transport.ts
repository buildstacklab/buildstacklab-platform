export type QueryParams = Record<string, string | number | boolean | null | undefined>;

export interface TransportConfig {
  baseUrl: string;
  getDefaultHeaders?: (options: RequestOptions) => HeadersInit | undefined;
}

export interface RequestOptions {
  query?: QueryParams;
  body?: unknown;
  headers?: HeadersInit;
  keepalive?: boolean;
  skipAuth?: boolean;
  fallbackError?: string;
}

const parseError = async (res: Response, fallback: string): Promise<string> => {
  try {
    const errJson = await res.json();
    return errJson?.message || errJson?.error || fallback;
  } catch {
    try {
      const text = await res.text();
      return text || fallback;
    } catch {
      return fallback;
    }
  }
};

/**
 * Shared HTTP transport core modeled on sdk_1 (URL normalization, query encoding,
 * JSON/FormData payload handling, and empty/204 response protection).
 */
export class BuildStackTransport {
  private readonly baseUrl: string;
  private readonly getDefaultHeaders?: TransportConfig['getDefaultHeaders'];

  constructor(config: TransportConfig) {
    this.baseUrl = config.baseUrl;
    this.getDefaultHeaders = config.getDefaultHeaders;
  }

  buildUrl(path: string, query?: QueryParams): string {
    const cleanBase = this.baseUrl.replace(/\/+$/, '');
    const cleanPath = path.replace(/^\/+/, '');
    const fullUrl = cleanPath ? `${cleanBase}/${cleanPath}` : cleanBase || '/';
    if (!query) return fullUrl;

    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value != null) {
        params.append(key, String(value));
      }
    }
    const queryString = params.toString();
    return queryString ? `${fullUrl}?${queryString}` : fullUrl;
  }

  async request<T>(method: string, path: string, options: RequestOptions = {}): Promise<T> {
    const url = this.buildUrl(path, options.query);
    const headers = new Headers(this.getDefaultHeaders?.(options));
    const init: RequestInit = { method, headers, keepalive: options.keepalive };

    if (typeof FormData !== 'undefined' && options.body instanceof FormData) {
      init.body = options.body;
    } else if (options.body !== undefined) {
      headers.set('Content-Type', 'application/json');
      init.body = typeof options.body === 'string' ? options.body : JSON.stringify(options.body);
    }

    if (options.headers) {
      new Headers(options.headers).forEach((val, key) => headers.set(key, val));
    }

    const res = await fetch(url, init);
    if (!res.ok) {
      throw new Error(await parseError(res, options.fallbackError || `HTTP ${res.status}`));
    }

    if (res.status === 204 || res.headers.get('content-length') === '0') {
      return undefined as T;
    }

    const text = await res.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }

  async tryRequest<T>(method: string, path: string, fallback: T, options: RequestOptions = {}): Promise<T> {
    try {
      const result = await this.request<T>(method, path, options);
      return result === undefined ? fallback : result;
    } catch {
      return fallback;
    }
  }
}
