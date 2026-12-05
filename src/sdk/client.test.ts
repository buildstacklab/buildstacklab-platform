import assert from 'node:assert/strict';
import { api } from '../services/api';
import { BuildStackApiError, createBuildStackClient, normalizeSdkBaseUrl } from './index';

interface RecordedCall {
  url: string;
  init?: RequestInit;
}

function getHeader(headers: HeadersInit | undefined, name: string): string | undefined {
  if (!headers) return undefined;
  if (headers instanceof Headers) return headers.get(name) ?? undefined;
  const target = name.toLowerCase();
  if (Array.isArray(headers)) {
    const match = headers.find(([key]) => key.toLowerCase() === target);
    return match?.[1];
  }
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === target) return value;
  }
  return undefined;
}

export async function runSdkClientTests(): Promise<void> {
  // 1. normalizeSdkBaseUrl prevents double `/api/api` prefixing across environments
  assert.equal(normalizeSdkBaseUrl(''), '');
  assert.equal(normalizeSdkBaseUrl('/'), '');
  assert.equal(normalizeSdkBaseUrl('/api'), '');
  assert.equal(normalizeSdkBaseUrl('http://localhost:8080/'), 'http://localhost:8080');
  assert.equal(normalizeSdkBaseUrl('http://localhost:8080/api'), 'http://localhost:8080');
  assert.equal(normalizeSdkBaseUrl('https://api.buildstacklab.dev///'), 'https://api.buildstacklab.dev');

  // 2. Standalone OpenAPI SDK client (Node / CLI / external usage with custom fetchApi)
  {
    const calls: RecordedCall[] = [];
    let currentToken = 'tok_initial';
    let responder: (url: string, init?: RequestInit) => Response = () =>
      new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } });

    const client = createBuildStackClient({
      baseUrl: 'http://localhost:8080/api',
      token: () => currentToken,
      fetchApi: async (input, init) => {
        const url = String(input);
        calls.push({ url, init });
        return responder(url, init);
      },
    });

    assert.equal(client.baseUrl, 'http://localhost:8080');
    assert.equal(
      client.buildUrl('/api/courses/c 1/documents/d1/file', { download: true }),
      'http://localhost:8080/api/courses/c 1/documents/d1/file?download=true'
    );

    // Dynamic token + track query parameter
    responder = () =>
      new Response(JSON.stringify([{ id: 'p1', title: 'Retry Middleware', track: 'SDK' }]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    const problems = await client.courses.getCourseProblems({ id: 'c1', track: 'SDK' });
    assert.equal(problems.length, 1);
    assert.equal(problems[0].track, 'SDK');
    assert.equal(calls[0].url, 'http://localhost:8080/api/courses/c1/problems?track=SDK');
    assert.equal(getHeader(calls[0].init?.headers, 'Authorization'), 'Bearer tok_initial');

    // Empty 204 GET response decodes cleanly as null
    currentToken = 'tok_refreshed';
    responder = () => new Response(null, { status: 204 });
    const missingDraft = await client.problems.getDraft({ id: 'p1', language: 'TypeScript' });
    assert.equal(missingDraft, null);
    assert.equal(getHeader(calls[1].init?.headers, 'Authorization'), 'Bearer tok_refreshed');

    // JSON error normalization -> BuildStackApiError
    responder = () =>
      new Response(JSON.stringify({ message: 'Token expired' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    await assert.rejects(
      () => client.courses.getAllCourses(),
      (err: unknown) =>
        err instanceof BuildStackApiError && err.status === 401 && err.message === 'Token expired'
    );

    // Token override on getCurrentUser
    responder = () =>
      new Response(JSON.stringify({ id: 'u1', email: 'dev@buildstacklab.dev', fullName: 'Dev', role: 'LEARNER' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    const me = await client.getCurrentUser('tok_explicit');
    assert.equal(me.email, 'dev@buildstacklab.dev');
    assert.equal(getHeader(calls[3].init?.headers, 'Authorization'), 'Bearer tok_explicit');

    // getOpenApiSpec & tryCall fallback
    responder = () =>
      new Response(JSON.stringify({ openapi: '3.0.1', paths: { '/api/courses': {} } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    const spec = await client.getOpenApiSpec();
    assert.equal(spec?.openapi, '3.0.1');

    const fallbackValue = await client.tryCall(async () => {
      throw new Error('boom');
    }, [] as string[]);
    assert.deepEqual(fallbackValue, []);
  }

  // 3. Frontend `api` facade delegates cleanly to the generated OpenAPI SDK
  const originalFetch = globalThis.fetch;
  try {
    const calls: RecordedCall[] = [];
    let responder: (url: string, init?: RequestInit) => Promise<Response> | Response = async () =>
      new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } });

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init });
      return responder(url, init);
    }) as typeof fetch;

    // Date fields returned by generated models are normalized back to ISO strings for React UI components
    responder = () =>
      new Response(
        JSON.stringify([{ id: 'c1', title: 'SDK Engineering', createdAt: '2026-12-05T03:00:00.000Z' }]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    const courses = await api.getCourses();
    assert.equal(typeof courses[0].createdAt, 'string');
    assert.equal(courses[0].createdAt, '2026-12-05T03:00:00.000Z');

    // Typed GameIntuitionDto decodes cleanly without raw string parsing
    responder = () =>
      new Response(
        JSON.stringify({ gameTitle: 'Cache Aside', gameArchetype: 'PUZZLE', tagline: 'Fast cache lookup' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    const intuition = await api.getProblemGameIntuition('p1');
    assert.equal(intuition.gameTitle, 'Cache Aside');
    assert.equal(intuition.gameArchetype, 'PUZZLE');

    // Typed UserTagsSnapshotDto & ProblemTagRequest
    responder = () =>
      new Response(
        JSON.stringify({
          tagsByProblem: { p1: ['REVISIT'] },
          availableTags: ['REVISIT', 'IMPORTANT'],
          systemTags: ['REVISIT', 'IMPORTANT'],
          problemId: 'p1',
          tag: 'REVISIT',
          enabled: true,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    const updatedTag = await api.setProblemTag('p1', 'REVISIT', true);
    assert.deepEqual(updatedTag?.tagsByProblem, { p1: ['REVISIT'] });
    assert.equal(updatedTag?.enabled, true);

    // Typed TitleUpdateRequest on illustration title patch
    responder = () =>
      new Response(
        JSON.stringify({ id: 'ill_1', title: 'Architecture Flow', createdAt: '2026-12-05T03:00:00.000Z' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    const updatedIllustration = await api.updateProblemIllustrationTitle('p1', 'ill_1', 'Architecture Flow');
    assert.equal(updatedIllustration.title, 'Architecture Flow');
    assert.equal(typeof updatedIllustration.createdAt, 'string');

    // OpenAPI Set<string> fields (e.g. solvedProblemIds) normalize back to arrays cleanly
    responder = () =>
      new Response(
        JSON.stringify({
          userId: 'u1',
          totalProblems: 10,
          solvedCount: 2,
          solvedProblemIds: ['p1', 'sdk_1'],
          attemptedProblemIds: ['p1', 'sdk_1', 'db_1'],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    const stats = await api.getUserStats('u1');
    assert.equal(Array.isArray(stats.solvedProblemIds), true);
    assert.equal(stats.solvedProblemIds.includes('sdk_1'), true);
    assert.equal(new Set(stats.attemptedProblemIds).size, 3);

    // Auth login handles network failures with clear UX error
    responder = () => {
      throw new TypeError('Failed to fetch');
    };
    await assert.rejects(() => api.login('dev@example.com', 'secret'), /Unable to connect to authentication server/);
  } finally {
    globalThis.fetch = originalFetch;
  }
}
