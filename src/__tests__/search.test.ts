import { appendFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import searchFixture from './fixtures/keyword-search-response.json' with { type: 'json' };
import { loadSearchScope } from '../config.js';

const TOKEN = 'SEARCH-TOKEN-123456';
const NOW = Date.parse('2026-06-01T12:00:00Z');
const HOUR = 60 * 60 * 1000;

describe('search tools', () => {
  let dir: string;
  let file: string;
  let search: typeof import('../tools/search-posts.js');
  let quota: typeof import('../tools/get-search-quota.js');

  beforeEach(async () => {
    vi.resetModules(); // unsaved searches are kept in memory
    dir = await mkdtemp(join(tmpdir(), 'threads-mcp-'));
    file = join(dir, 'sub', 'search-quota.log');
    vi.stubEnv('THREADS_ACCESS_TOKEN', TOKEN);
    vi.stubEnv('THREADS_API_BASE', '');
    vi.stubEnv('THREADS_TOKEN_FILE', join(dir, 'token.json'));
    vi.stubEnv('THREADS_QUOTA_FILE', file);
    vi.stubEnv('THREADS_SEARCH_SCOPE', '');
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    search = await import('../tools/search-posts.js');
    quota = await import('../tools/get-search-quota.js');
  });

  afterEach(async () => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    await rm(dir, { recursive: true });
  });

  function respond(body: unknown, status = 200) {
    const mockFetch = vi.fn(async (_url: URL) => Response.json(body, { status }));
    vi.stubGlobal('fetch', mockFetch);
    return mockFetch;
  }

  const run = (input: Record<string, unknown>) => search.searchPostsTool(search.searchPostsSchema.parse(input));

  it('sends all inputs as API parameters in one request', async () => {
    const mockFetch = respond(searchFixture);

    await run({
      query: ' mcp ',
      mode: 'tag',
      sort: 'recent',
      media_type: 'image',
      since: '2026-01-01',
      until: '2026-01-02T02:00:00+02:00',
      author: '@some.user_1',
      limit: 2,
      after: 'CURSOR_0',
    });

    expect(mockFetch).toHaveBeenCalledTimes(1); // although the response has paging.next
    const url = mockFetch.mock.calls[0][0];
    expect(url.pathname).toBe('/v1.0/keyword_search');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      q: 'mcp',
      search_type: 'RECENT',
      search_mode: 'TAG',
      media_type: 'IMAGE',
      since: String(Date.parse('2026-01-01T00:00:00Z') / 1000),
      until: String(Date.parse('2026-01-02T00:00:00Z') / 1000),
      author_username: 'some.user_1',
      limit: '2',
      after: 'CURSOR_0',
      fields: 'id,username,text,timestamp,permalink,media_type,topic_tag,is_reply,is_quote_post,has_replies',
    });
  });

  it.each([
    ['tag', '#mcp', 'mcp'],
    ['tag', '# AI Threads', 'AI Threads'],
    ['tag', '##mcp', 'mcp'],
    ['tag', 'c#', 'c#'],
    ['keyword', '#mcp', '#mcp'],
  ])('in %s mode sends %j as %j', async (mode, query, q) => {
    const mockFetch = respond({ data: [] });
    await run({ query, mode });
    expect(mockFetch.mock.calls[0][0].searchParams.get('q')).toBe(q);
  });

  it.each(['#', '##', '# #'])('rejects the tag %j before searching', async query => {
    const mockFetch = respond({ data: [] });
    await expect(run({ query, mode: 'tag' })).rejects.toThrow('no topic tag');
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('uses defaults and leaves out unset parameters', async () => {
    const mockFetch = respond({ data: [] });
    await run({ query: 'mcp' });
    const { fields: _fields, ...params } = Object.fromEntries(mockFetch.mock.calls[0][0].searchParams);
    expect(params).toEqual({ q: 'mcp', search_type: 'TOP', search_mode: 'KEYWORD', limit: '25' });
  });

  it('returns selected fields and a cursor, without paging URLs', async () => {
    respond(searchFixture);

    const result = await run({ query: 'mcp' });

    const { owner: _owner, ...first } = searchFixture.data[0];
    expect(result).toEqual({
      posts: [first, searchFixture.data[1]],
      meta: { scope: 'own_posts', quota_used_24h: 1, possibly_filtered: false, after: 'CURSOR_A' },
    });
    expect(JSON.stringify(result)).not.toMatch(/SEARCH-TOKEN|access_token|paging/);
  });

  it('returns no cursor when there is no next page', async () => {
    respond({ data: searchFixture.data, paging: { cursors: { before: 'b', after: 'a' } } });
    expect((await run({ query: 'mcp' })).meta).not.toHaveProperty('after');
  });

  it('reports an empty result as possibly filtered and does not count it', async () => {
    respond({ data: [] });
    expect(await run({ query: 'mcp' })).toEqual({
      posts: [],
      meta: { scope: 'own_posts', quota_used_24h: 0, possibly_filtered: true },
    });
  });

  it('reports the configured scope and rejects an unknown one before searching', async () => {
    const mockFetch = respond({ data: [] });
    vi.stubEnv('THREADS_SEARCH_SCOPE', ' Public ');
    expect((await run({ query: 'mcp' })).meta.scope).toBe('public');

    vi.stubEnv('THREADS_SEARCH_SCOPE', 'all');
    await expect(run({ query: 'mcp' })).rejects.toThrow('THREADS_SEARCH_SCOPE must be');
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(loadSearchScope({})).toBe('own');
  });

  it.each([
    [{ query: '  ' }],
    [{}],
    [{ query: 'x', mode: 'other' }],
    [{ query: 'x', sort: 'new' }],
    [{ query: 'x', media_type: 'audio' }],
    [{ query: 'x', limit: 0 }],
    [{ query: 'x', limit: 101 }],
    [{ query: 'x', limit: 1.5 }],
    [{ query: 'x', author: '@' }],
    [{ query: 'x', author: '@@a' }],
    [{ query: 'x', author: 'a b' }],
    [{ query: 'x', after: '' }],
    [{ query: 'x', since: 'yesterday' }],
    [{ query: 'x', since: '2026-02-30' }],
    [{ query: 'x', since: '2026-01-01T00:00:00' }],
    [{ query: 'x', until: '1767225600' }],
  ])('rejects input %j', input => {
    expect(() => search.searchPostsSchema.parse(input)).toThrow();
  });

  it.each([
    [{ since: '2023-07-05T06:59:59Z' }, 'since must not be before 2023-07-05'],
    [{ until: '2020-01-01' }, 'until must not be before 2023-07-05'],
    [{ until: '2026-06-02' }, 'until must not be in the future'],
    [{ since: '2026-06-02' }, 'since must not be in the future'],
    [{ since: '2026-01-02', until: '2026-01-02' }, 'since must be before until'],
    [{ since: '2026-01-03', until: '2026-01-02' }, 'since must be before until'],
  ])('rejects date range %j without a request', async (range, message) => {
    const mockFetch = respond({ data: [] });
    await expect(run({ query: 'x', ...range })).rejects.toThrow(message);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('accepts a post timestamp as a date', async () => {
    const mockFetch = respond({ data: [] });
    await run({ query: 'x', until: '2026-01-01T12:00:00+0000' });
    expect(mockFetch.mock.calls[0][0].searchParams.get('until')).toBe(String(Date.parse('2026-01-01T12:00:00Z') / 1000));
  });

  it('skips unusable entries in the result', async () => {
    respond({ data: [null, { id: '1' }] });
    expect(await run({ query: 'x' })).toMatchObject({ posts: [{ id: '1' }], meta: { quota_used_24h: 1, skipped: 1 } });
  });

  it('accepts the earliest since and until = now', async () => {
    respond({ data: [] });
    await run({ query: 'x', since: '2023-07-05T07:00:00Z', until: '2026-06-01T12:00:00Z' });
  });

  it('does not count failed searches', async () => {
    respond({ error: { message: 'Nope', code: 100 } }, 400);
    await expect(run({ query: 'mcp' })).rejects.toThrow('Nope');
    respond({ unexpected: true });
    await expect(run({ query: 'mcp' })).rejects.toThrow('no list of posts');
    expect((await quota.getSearchQuotaTool({})).quota_used_24h).toBe(0);
  });

  describe('quota log', () => {
    it('counts pages and drops searches older than 24 h', async () => {
      respond(searchFixture);
      await run({ query: 'mcp' });
      vi.setSystemTime(NOW + 23 * HOUR);
      expect((await run({ query: 'mcp', after: 'CURSOR_A' })).meta.quota_used_24h).toBe(2);
      vi.setSystemTime(NOW + 24 * HOUR);

      expect(await quota.getSearchQuotaTool({})).toMatchObject({
        quota_used_24h: 1,
        quota_limit_24h: 2200,
        oldest_counted: new Date(NOW + 23 * HOUR).toISOString(),
      });
    });

    it('works without a token and before the first search', async () => {
      vi.stubEnv('THREADS_ACCESS_TOKEN', '');
      expect(await quota.getSearchQuotaTool({})).toMatchObject({ quota_used_24h: 0, oldest_counted: null });
    });

    it('counts concurrent searches and those of another process', async () => {
      respond(searchFixture);
      await Promise.all([run({ query: 'a' }), run({ query: 'b' }), run({ query: 'c' })]);
      await appendFile(file, `${NOW}\n`);
      expect((await quota.getSearchQuotaTool({})).quota_used_24h).toBe(4);
    });

    it('ignores old entries and ones more than a day ahead', async () => {
      await mkdir(join(dir, 'sub'));
      await writeFile(file, [NOW - 25 * HOUR, NOW - HOUR, NOW + HOUR, NOW + 25 * HOUR].join('\n') + '\n');
      expect((await quota.getSearchQuotaTool({})).quota_used_24h).toBe(2);
    });

    it('counts an entry that was appended to an interrupted write', async () => {
      await mkdir(join(dir, 'sub'));
      await writeFile(file, `17672${NOW}\n`);
      expect((await quota.getSearchQuotaTool({})).quota_used_24h).toBe(1);
    });

    it('handles a log that does not end in a newline, or in a whole entry', async () => {
      await mkdir(join(dir, 'sub'));
      respond(searchFixture);
      await writeFile(file, String(NOW));
      expect((await run({ query: 'mcp' })).meta.quota_used_24h).toBe(2);
      await appendFile(file, '17672');
      expect((await run({ query: 'mcp' })).meta.quota_used_24h).toBe(3);
      expect(await readFile(file, 'utf8')).toBe(`${NOW}\n${NOW}\n17672\n${NOW}\n`);
    });

    it('does not count a search twice, or miss it, when read at the same time', async () => {
      const log = await import('../search-quota.js');
      const results = await Promise.all([log.recordSearch(NOW), log.readSearchUsage(NOW), log.recordSearch(NOW), log.readSearchUsage(NOW)]);
      expect(results.map(result => result.used)).toEqual([1, 1, 2, 2]);
    });

    it('returns results and leaves the file alone when it is not a log', async () => {
      await mkdir(join(dir, 'sub'));
      await writeFile(file, 'THREADS_APP_ID=1\n');
      respond(searchFixture);

      const { posts, meta } = await run({ query: 'mcp' });

      expect(posts).toHaveLength(2);
      expect(meta).toMatchObject({ quota_used_24h: null, quota_warning: expect.stringContaining('unexpected content') });
      await expect(quota.getSearchQuotaTool({})).rejects.toThrow('unexpected content');
      expect(await readFile(file, 'utf8')).toBe('THREADS_APP_ID=1\n');
    });

    it('keeps counting when the log cannot be written, and saves it later', async () => {
      await writeFile(join(dir, 'sub'), 'a file where the directory should be');
      respond(searchFixture);
      const first = await run({ query: 'mcp' });
      expect(first.posts).toHaveLength(2);
      expect(first.meta).toMatchObject({ quota_used_24h: 1, quota_warning: expect.stringContaining('could not be saved') });
      expect((await quota.getSearchQuotaTool({})).warning).toContain('could not be saved');

      await rm(join(dir, 'sub'));
      expect((await run({ query: 'mcp' })).meta.quota_used_24h).toBe(2);
      expect(await readFile(file, 'utf8')).toBe(`${NOW}\n${NOW}\n`);
    });
  });
});
