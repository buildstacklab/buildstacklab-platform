import assert from 'node:assert/strict';
import { BuildStackTransport } from './transport';

interface RecordedFetch {
  url: string;
  init?: RequestInit;
}

export async function runTransportTests(): Promise<void> {
  // 1. buildUrl normalizes slashes (absolute & relative bases) and keeps falsy 0/false query params
  {
    const abs = new BuildStackTransport({ baseUrl: 'https://api.buildstacklab.dev///' });
    assert.equal(
      abs.buildUrl('/api/problems', { track: 'SDK', limit: 0, archived: false, tag: null, q: undefined }),
      'https://api.buildstacklab.dev/api/problems?track=SDK&limit=0&archived=false'
    );
    assert.equal(abs.buildUrl(''), 'https://api.buildstacklab.dev');

    const rel = new BuildStackTransport({ baseUrl: '/api/' });
    assert.equal(rel.buildUrl('/courses/c1/problems', { track: 'SDK' }), '/api/courses/c1/problems?track=SDK');

    const root = new BuildStackTransport({ baseUrl: '' });
    assert.equal(root.buildUrl('/v3/api-docs'), '/v3/api-docs');
  }

  // 2. request() handles JSON bodies, FormData, 204/empty responses, and error messages cleanly
  const originalFetch = globalThis.fetch;
  try {
    const calls: RecordedFetch[] = [];
    let nextResponse: () => Response = () => new Response(JSON.stringify({ ok: true }), { status: 200 });

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      calls.push({ url: String(input), init });
      return nextResponse();
    }) as typeof fetch;

    const client = new BuildStackTransport({
      baseUrl: '/api',
      getDefaultHeaders: (opts) => (opts.skipAuth ? undefined : { Authorization: 'Bearer tok_1' }),
    });

    // POST JSON object
    nextResponse = () => new Response(JSON.stringify({ id: 'c1' }), { status: 201 });
    const created = await client.request<{ id: string }>('POST', 'courses', {
      body: { title: 'SDK Track' },
    });
    assert.deepEqual(created, { id: 'c1' });
    const postHeaders = new Headers(calls[0].init?.headers);
    assert.equal(calls[0].url, '/api/courses');
    assert.equal(calls[0].init?.method, 'POST');
    assert.equal(postHeaders.get('Authorization'), 'Bearer tok_1');
    assert.equal(postHeaders.get('Content-Type'), 'application/json');
    assert.equal(calls[0].init?.body, '{"title":"SDK Track"}');

    // POST FormData preserves boundary and skips Content-Type: application/json
    const fd = new FormData();
    fd.append('title', 'Spec');
    nextResponse = () => new Response(JSON.stringify({ id: 'doc_1' }), { status: 201 });
    await client.request('POST', '/courses/c1/documents', { body: fd });
    const fdHeaders = new Headers(calls[1].init?.headers);
    assert.equal(fdHeaders.get('Content-Type'), null);
    assert.ok(calls[1].init?.body instanceof FormData);

    // skipAuth omits default Authorization header unless overridden explicitly
    nextResponse = () => new Response(JSON.stringify({ ok: true }), { status: 200 });
    await client.request('POST', '/auth/login', { skipAuth: true, body: { email: 'a@b.c' } });
    const pubHeaders = new Headers(calls[2].init?.headers);
    assert.equal(pubHeaders.get('Authorization'), null);

    // 204 No Content & empty 200 body return undefined cleanly
    nextResponse = () => new Response(null, { status: 204 });
    assert.equal(await client.request<void>('DELETE', '/courses/c1'), undefined);

    nextResponse = () => new Response('', { status: 200, headers: { 'content-length': '0' } });
    assert.equal(await client.request<void>('DELETE', '/courses/c2'), undefined);

    // Non-OK propagates server message or fallback
    nextResponse = () => new Response(JSON.stringify({ message: 'Forbidden resource' }), { status: 403 });
    await assert.rejects(() => client.request('GET', '/courses/secret'), /Forbidden resource/);

    // tryRequest returns fallback on error or empty response
    nextResponse = () => new Response('boom', { status: 500 });
    assert.deepEqual(await client.tryRequest('GET', '/problems/tags', { ok: false }), { ok: false });

    nextResponse = () => new Response(null, { status: 204 });
    assert.equal(await client.tryRequest('GET', '/problems/1/draft', null), null);
  } finally {
    globalThis.fetch = originalFetch;
  }
}
