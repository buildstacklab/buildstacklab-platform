import {
  AiAssistantControllerApi,
  AuthControllerApi,
  Configuration,
  CourseControllerApi,
  ProblemControllerApi,
  ProblemIllustrationControllerApi,
  SubmissionControllerApi,
  TeachingBoardControllerApi,
  TestCaseControllerApi,
  querystring,
  type FetchAPI,
  type HTTPHeaders,
  type HTTPQuery,
  type Middleware,
} from './generated';

export * from './generated';

/** Static Bearer JWT or sync/async token supplier invoked per SDK request. */
export type TokenProvider =
  | string
  | (() => string | null | undefined | Promise<string | null | undefined>);

export interface BuildStackClientConfig {
  /**
   * Server origin WITHOUT `/api` suffix (for example `""` for Vite proxy / same-origin
   * browser requests, or `"http://localhost:8080"` for Node.js, CLI, or external apps).
   */
  baseUrl?: string;
  /** Static JWT string or callback returning the current Bearer token. */
  token?: TokenProvider;
  /** Custom Fetch implementation (defaults to global `fetch`). */
  fetchApi?: FetchAPI;
  /** Default headers added to every request. */
  headers?: HTTPHeaders;
  /** Optional Fetch credentials mode. */
  credentials?: RequestCredentials;
}

/** Structured error thrown by the BuildStackLab SDK for non-2xx API responses. */
export class BuildStackApiError extends Error {
  readonly status: number;
  readonly data?: unknown;

  constructor(message: string, status: number, data?: unknown) {
    super(message);
    this.name = 'BuildStackApiError';
    this.status = status;
    this.data = data;
  }
}

/**
 * Normalizes an origin URL for OpenAPI paths that already start with `/api/...`.
 * Strips trailing slashes and any accidental trailing `/api` segment.
 */
export function normalizeSdkBaseUrl(baseUrl?: string): string {
  const trimmed = (baseUrl ?? '').trim().replace(/\/+$/, '');
  if (!trimmed || trimmed === '/api') {
    return '';
  }
  return trimmed.replace(/\/api$/i, '');
}

function buildSdkUrl(baseUrl: string, path: string, query?: HTTPQuery): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  let url = `${baseUrl}${normalizedPath}`;
  if (query && Object.keys(query).length > 0) {
    const qs = querystring(query);
    if (qs) {
      url += `?${qs}`;
    }
  }
  return url;
}

async function resolveToken(token?: TokenProvider): Promise<string> {
  if (!token) {
    return '';
  }
  const value = typeof token === 'function' ? await token() : token;
  return typeof value === 'string' ? value.trim() : '';
}

function parseErrorPayload(rawText: string): { data: unknown; message: string } {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { data: undefined, message: '' };
  }
  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>;
    const msg =
      typeof parsed?.message === 'string' && parsed.message.trim()
        ? parsed.message.trim()
        : typeof parsed?.error === 'string' && parsed.error.trim()
          ? parsed.error.trim()
          : '';
    return { data: parsed, message: msg };
  } catch {
    return { data: rawText, message: trimmed };
  }
}

function createSdkMiddleware(): Middleware {
  return {
    async post({ response, init }) {
      const method = (init.method || 'GET').toUpperCase();

      // Convert empty 204 responses on GET endpoints into JSON `null` so generated
      // JSONApiResponse decoders return `null` cleanly instead of crashing on `.json()`.
      if (response.status === 204 && method === 'GET') {
        return new Response('null', {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (!response.ok) {
        let rawText = '';
        try {
          rawText = await response.text();
        } catch {
          rawText = '';
        }
        const { data, message } = parseErrorPayload(rawText);
        const fallback = `Request failed (${response.status || 'network error'})`;
        throw new BuildStackApiError(message || response.statusText || fallback, response.status, data);
      }

      return response;
    },
  };
}

/**
 * Creates a typed, OpenAPI-generated BuildStackLab SDK client usable in React/browser apps,
 * Node.js 18+, CLI scripts, or automated test harnesses.
 */
export function createBuildStackClient(config: BuildStackClientConfig = {}) {
  const baseUrl = normalizeSdkBaseUrl(config.baseUrl);
  const fetchImpl: FetchAPI = config.fetchApi ?? ((...args) => fetch(...args));

  const configuration = new Configuration({
    basePath: baseUrl,
    fetchApi: fetchImpl,
    headers: config.headers,
    credentials: config.credentials,
    accessToken: () => resolveToken(config.token),
    middleware: [createSdkMiddleware()],
  });

  const auth = new AuthControllerApi(configuration);

  return {
    baseUrl,
    configuration,
    auth,
    courses: new CourseControllerApi(configuration),
    problems: new ProblemControllerApi(configuration),
    testCases: new TestCaseControllerApi(configuration),
    submissions: new SubmissionControllerApi(configuration),
    illustrations: new ProblemIllustrationControllerApi(configuration),
    ai: new AiAssistantControllerApi(configuration),
    teachingBoard: new TeachingBoardControllerApi(configuration),

    buildUrl(path: string, query?: HTTPQuery): string {
      return buildSdkUrl(baseUrl, path, query);
    },

    /** Fetches current user while optionally overriding Bearer token for token validation flows. */
    getCurrentUser(tokenOverride?: string) {
      if (!tokenOverride) {
        return auth.getCurrentUser();
      }
      return auth.getCurrentUser({}, async ({ init }) => ({
        ...init,
        headers: {
          ...(init.headers as HTTPHeaders | undefined),
          Authorization: `Bearer ${tokenOverride}`,
        },
      }));
    },

    /** Fetches the live OpenAPI JSON contract (`/v3/api-docs`). */
    async getOpenApiSpec<T = Record<string, unknown>>(): Promise<T | null> {
      try {
        const headers: HTTPHeaders = { ...(config.headers ?? {}) };
        const bearer = await resolveToken(config.token);
        if (bearer) {
          headers.Authorization = `Bearer ${bearer}`;
        }
        const res = await fetchImpl(buildSdkUrl(baseUrl, '/v3/api-docs'), {
          method: 'GET',
          headers,
          credentials: config.credentials,
        });
        if (!res.ok) {
          return null;
        }
        return (await res.json()) as T;
      } catch {
        return null;
      }
    },

    /** Executes an SDK call, returning `fallback` instead of throwing on error. */
    async tryCall<T>(operation: () => Promise<T>, fallback: T): Promise<T> {
      try {
        return await operation();
      } catch {
        return fallback;
      }
    },
  };
}

export type BuildStackClient = ReturnType<typeof createBuildStackClient>;
