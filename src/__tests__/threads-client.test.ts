import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { threadsGet, stripPagingUrls, ThreadsClientError } from '../threads-client.js';
import postsPageFixture from './fixtures/posts-page-response.json' with { type: 'json' };

const TOKEN = 'TEST-TOKEN-123456';

function respond(body: unknown, status = 200) {
  const mockFetch = vi.fn(async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', mockFetch);
  return mockFetch;
}

async function failure(promise: Promise<unknown>): Promise<ThreadsClientError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(ThreadsClientError);
    return error as ThreadsClientError;
  }
  throw new Error('Expected a failure');
}

describe('Threads client', () => {
  beforeEach(() => {
    vi.stubEnv('THREADS_ACCESS_TOKEN', TOKEN);
    vi.stubEnv('THREADS_API_BASE', '');
    vi.stubEnv('THREADS_TOKEN_FILE', join(tmpdir(), 'threads-mcp-server-test-does-not-exist', 'token.json'));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('sends the token in a header and not in the URL', async () => {
    const mockFetch = respond({ id: '1' });

    await threadsGet(['me'], { fields: 'id,username', limit: 5, since: undefined });

    const [url, init] = mockFetch.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.toString()).toBe('https://graph.threads.net/v1.0/me?fields=id%2Cusername&limit=5');
    expect(init.headers).toEqual({ Authorization: `Bearer ${TOKEN}` });
    expect(init.method).toBeUndefined();
    expect(init.redirect).toBe('error');
  });

  it('encodes path segments and rejects ones that change the endpoint', async () => {
    const mockFetch = respond({ id: '1' });

    await threadsGet(['1/../me?x=1', 'insights']);
    expect(String((mockFetch.mock.calls[0] as unknown[])[0])).toBe(
      'https://graph.threads.net/v1.0/1%2F..%2Fme%3Fx%3D1/insights'
    );

    for (const path of [[], [''], ['.'], ['..', 'me']]) {
      await expect(threadsGet(path)).rejects.toThrow('Invalid API path');
    }
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('returns the next cursor but no paging URLs, at any depth', async () => {
    respond(postsPageFixture);

    const result = await threadsGet<Record<string, unknown>>(['me', 'threads']);

    expect(result.paging).toEqual({ after: 'CURSOR_A' });
    expect(result.data).toEqual([{ ...postsPageFixture.data[0], children: { data: [] } }]);
    expect(JSON.stringify(result)).not.toContain(TOKEN);
  });

  it('drops cursors when there is no next page', () => {
    expect(stripPagingUrls({ data: [], paging: { cursors: { before: 'b', after: 'a' } } })).toEqual({ data: [] });
    expect(stripPagingUrls({ data: [], paging: { next: 'https://x', previous: 'https://y' } })).toEqual({ data: [] });
    expect(stripPagingUrls({ data: [] })).toEqual({ data: [] });
  });

  it.each([
    [190, undefined, 400, 'invalid, expired or revoked'],
    [190, undefined, 401, 'invalid, expired or revoked'],
    [100, undefined, 500, 'rejected the request parameters'],
    [100, 33, 400, 'does not exist, or is not visible'],
    [10, undefined, 403, 'lacks the permission'],
    [200, undefined, 403, 'lacks the permission'],
    [4, undefined, 400, 'Rate limit reached'],
    [613, undefined, 400, 'Rate limit reached'],
    [2, undefined, 500, 'may be temporary'],
    [1349245, undefined, 400, 'tester invite'],
    [99999, undefined, 400, 'Threads API error.'],
  ])('maps error code %s/%s (HTTP %s)', async (code, error_subcode, status, expected) => {
    respond({ error: { message: 'Detail from Meta', type: 'THApiException', code, error_subcode, fbtrace_id: 'x' } }, status);

    const error = await failure(threadsGet(['me']));

    expect(error.message).toContain(expected);
    expect(error.message).toContain('Detail from Meta');
    expect(error.message).toContain(`code ${code}${error_subcode ? `/${error_subcode}` : ''}`);
    expect(error).toMatchObject({ statusCode: status, code, subcode: error_subcode });
  });

  it('treats an error object in a 200 response as an error', async () => {
    respond({ error: { message: 'Nope', code: 100 } });
    await expect(threadsGet(['me'])).rejects.toThrow('Nope');
  });

  it('handles an error without a usable error object', async () => {
    respond({ error: 'broken' }, 503);
    expect((await failure(threadsGet(['me']))).message).toBe('Threads API error. (HTTP 503)');
  });

  it.each(['<html>bad gateway TEST-TOKEN-123456</html>', '', '[]', 'null'])('handles unusable body %j', async body => {
    respond(body, 502);
    const error = await failure(threadsGet(['me']));
    expect(error.message).toContain('HTTP 502');
    expect(error.message).not.toContain(TOKEN);
  });

  it('removes tokens from API and network errors', async () => {
    respond({ error: { message: `Malformed access token ${TOKEN} access_token=OTHERSECRET`, code: 190 } }, 400);
    const apiError = await failure(threadsGet(['me']));
    expect(apiError.message).not.toContain(TOKEN);
    expect(apiError.message).not.toContain('OTHERSECRET');

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error(`failed https://x/?access_token=${TOKEN}&a=1`)));
    vi.mocked(fetch).mockRejectedValueOnce(new TypeError('fetch failed', { cause: new Error('getaddrinfo ENOTFOUND') }));
    await expect(threadsGet(['me'])).rejects.toThrow('fetch failed (getaddrinfo ENOTFOUND)');
    vi.mocked(fetch).mockRejectedValueOnce(
      new TypeError('fetch failed', { cause: Object.assign(new AggregateError([]), { code: 'ECONNREFUSED' }) })
    );
    await expect(threadsGet(['me'])).rejects.toThrow('fetch failed (ECONNREFUSED)');
    const networkError = await failure(threadsGet(['me']));
    expect(networkError.message).toContain('Network error');
    expect(networkError.message).not.toContain(TOKEN);
  });

  it('reports a missing token without calling the API', async () => {
    const mockFetch = respond({});
    vi.stubEnv('THREADS_ACCESS_TOKEN', '');
    await expect(threadsGet(['me'])).rejects.toThrow('THREADS_ACCESS_TOKEN is not set');
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
