import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  getAccountInsightsSchema,
  getAccountInsightsTool,
  getMyPostsSchema,
  getMyPostsTool,
  getPostInsightsSchema,
  getPostInsightsTool,
  getPostSchema,
  getPostTool,
  getRepliesSchema,
  getRepliesTool,
} from '../tools/index.js';
import { parseTimeRange } from '../time-range.js';
import accountInsightsFixture from './fixtures/account-insights-response.json' with { type: 'json' };
import postInsightsFixture from './fixtures/post-insights-response.json' with { type: 'json' };
import postsPageFixture from './fixtures/posts-page-response.json' with { type: 'json' };
import repliesPageFixture from './fixtures/replies-page-response.json' with { type: 'json' };

const TOKEN = 'TEST-TOKEN-123456';
const POST_ID = '10000000000000001';

function respond(body: unknown, status = 200) {
  const mockFetch = vi.fn(async (_url: URL) => Response.json(body, { status }));
  vi.stubGlobal('fetch', mockFetch);
  return mockFetch;
}

function requested(mockFetch: ReturnType<typeof respond>) {
  expect(mockFetch).toHaveBeenCalledTimes(1);
  const url = mockFetch.mock.calls[0][0];
  return { path: url.pathname, params: Object.fromEntries(url.searchParams) };
}

beforeEach(() => {
  vi.stubEnv('THREADS_ACCESS_TOKEN', TOKEN);
  vi.stubEnv('THREADS_API_BASE', '');
  vi.stubEnv('THREADS_TOKEN_FILE', join(tmpdir(), 'threads-mcp-server-test-does-not-exist', 'token.json'));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('post ID input', () => {
  it.each(['me', 'keyword_search', '1/../me', '123\n', ' 123', '', '-1', '1e5', '１２３', 123, 'https://www.threads.com/@a/post/x'])(
    'rejects %j',
    post_id => {
      for (const schema of [getPostSchema, getPostInsightsSchema, getRepliesSchema]) {
        expect(schema.safeParse({ post_id }).success).toBe(false);
      }
    }
  );

  it('accepts a numeric string', () => {
    expect(getPostSchema.parse({ post_id: POST_ID })).toEqual({ post_id: POST_ID });
  });
});

describe('time range', () => {
  const now = Date.parse('2026-02-01T00:00:00Z') / 1000;

  it('converts ISO dates to Unix seconds', () => {
    expect(parseTimeRange({ since: '2026-01-01', until: '2026-01-02T01:00:00+01:00' }, undefined, now)).toEqual({
      since: Date.parse('2026-01-01T00:00:00Z') / 1000,
      until: Date.parse('2026-01-02T00:00:00Z') / 1000,
    });
    // A future until is left out, which means now
    expect(parseTimeRange({ since: '2026-01-01', until: '2026-02-03' }, undefined, now).until).toBeUndefined();
    // The format Threads returns
    expect(parseTimeRange({ since: '2026-01-01T12:00:00+0000' }, undefined, now).since).toBe(
      Date.parse('2026-01-01T12:00:00Z') / 1000
    );
    expect(getMyPostsSchema.safeParse({ since: '2026-01-01T12:00:00+0000' }).success).toBe(true);
    expect(parseTimeRange({}, undefined, now)).toEqual({ since: undefined, until: undefined });
  });

  it.each([
    [{ since: '2026-01-02', until: '2026-01-01' }, 'since must be before until'],
    [{ since: '2026-01-02', until: '2026-01-02' }, 'since must be before until'],
    [{ since: '2026-02-02' }, 'since must not be in the future'],
    [{ since: '2020-01-01' }, 'since must not be before 2023-07-05T07:00:00Z'],
    [{ until: '2020-01-01' }, 'until must not be before'],
  ])('rejects %j', (input, message) => {
    expect(() => parseTimeRange(input, 1688540400, now)).toThrow(message);
  });

  it.each(['yesterday', '2026-13-01', '2026-01-01T00:00:00', '1767225600'])('does not accept %j as a date', since => {
    expect(getMyPostsSchema.safeParse({ since }).success).toBe(false);
    expect(getAccountInsightsSchema.safeParse({ since }).success).toBe(false);
  });
});

describe('get_my_posts', () => {
  it('requests own posts and returns selected fields, permalink and cursor', async () => {
    const mockFetch = respond(postsPageFixture);

    const result = await getMyPostsTool(getMyPostsSchema.parse({ since: '2026-01-01', limit: 5, after: 'PREV' }));

    const { path, params } = requested(mockFetch);
    expect(path).toBe('/v1.0/me/threads');
    expect(params).toMatchObject({ since: '1767225600', limit: '5', after: 'PREV' });
    expect(params.fields).toContain('permalink');
    expect(result).toEqual({
      posts: [
        {
          id: POST_ID,
          text: 'Hello',
          timestamp: '2026-01-01T12:00:00+0000',
          permalink: 'https://www.threads.com/@example/post/abc',
        },
      ],
      after: 'CURSOR_A',
    });
  });

  it('does not call the API with a bad range', async () => {
    const mockFetch = respond(postsPageFixture);
    await expect(getMyPostsTool(getMyPostsSchema.parse({ since: '2020-01-01' }))).rejects.toThrow('must not be before');
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('limits page size', () => {
    expect(getMyPostsSchema.parse({}).limit).toBe(25);
    for (const limit of [0, 101, 1.5]) expect(getMyPostsSchema.safeParse({ limit }).success).toBe(false);
  });

  it('handles a page without posts, but not a response without a list', async () => {
    respond({ data: [] });
    expect(await getMyPostsTool(getMyPostsSchema.parse({}))).toEqual({ posts: [], after: undefined, skipped: undefined });
    respond({ data: [{ id: '1' }, {}, null] });
    expect(await getMyPostsTool(getMyPostsSchema.parse({}))).toMatchObject({ posts: [{ id: '1' }], skipped: 2 });
    respond({});
    await expect(getMyPostsTool(getMyPostsSchema.parse({}))).rejects.toThrow('no list of posts');
  });
});

describe('get_post', () => {
  it('returns selected fields without passing on the rest', async () => {
    const mockFetch = respond({
      id: POST_ID,
      permalink: 'https://www.threads.com/@example/post/abc',
      media_type: 'CAROUSEL_ALBUM',
      media_url: 'https://cdn.example/1.jpg',
      has_replies: false,
      owner: { id: '1' },
      root_post: { id: '2' },
      replied_to: { id: '3' },
      children: { data: [{ id: '4' }], paging: { next: `https://x/?access_token=${TOKEN}` } },
    });

    const result = await getPostTool({ post_id: POST_ID });

    const { path, params } = requested(mockFetch);
    expect(path).toBe(`/v1.0/${POST_ID}`);
    expect(params.fields).toContain('permalink');
    expect(result).toEqual({
      id: POST_ID,
      permalink: 'https://www.threads.com/@example/post/abc',
      media_type: 'CAROUSEL_ALBUM',
      media_url: 'https://cdn.example/1.jpg',
      has_replies: false,
      root_post_id: '2',
      replied_to_id: '3',
    });
  });

  it('reports a response without a post', async () => {
    respond({});
    await expect(getPostTool({ post_id: POST_ID })).rejects.toThrow('without an ID');
  });

  it('reports a post that is not visible', async () => {
    respond({ error: { message: 'Unsupported get request', code: 100, error_subcode: 33 } }, 400);
    await expect(getPostTool({ post_id: POST_ID })).rejects.toThrow('does not exist, or is not visible');
  });
});

describe('get_post_insights', () => {
  it('reads metrics by name', async () => {
    const mockFetch = respond(postInsightsFixture);

    const result = await getPostInsightsTool({ post_id: POST_ID });

    expect(requested(mockFetch)).toEqual({
      path: `/v1.0/${POST_ID}/insights`,
      params: { metric: 'views,likes,replies,reposts,quotes,shares' },
    });
    expect(result).toEqual({
      post_id: POST_ID,
      period: 'lifetime',
      metrics: { views: 67, likes: 3, replies: 2, reposts: 0, quotes: 1, shares: 0 },
      unavailable: undefined,
    });
  });

  it('reports missing metrics instead of zeros', async () => {
    respond({ data: [] });
    const result = await getPostInsightsTool({ post_id: POST_ID });
    expect(result.metrics).toEqual({});
    expect(result.unavailable).toEqual(['views', 'likes', 'replies', 'reposts', 'quotes', 'shares']);
  });

  it('reports a response without metrics', async () => {
    respond({});
    await expect(getPostInsightsTool({ post_id: POST_ID })).rejects.toThrow('no list of metrics');
  });

  it('reports the permission error for posts by others', async () => {
    respond({ error: { message: 'Application does not have permission', code: 10 } }, 400);
    await expect(getPostInsightsTool({ post_id: POST_ID })).rejects.toThrow('lacks the permission');
  });
});

describe('get_account_insights', () => {
  it('returns totals, the daily series and link clicks, without paging URLs', async () => {
    const mockFetch = respond(accountInsightsFixture);

    const result = await getAccountInsightsTool(
      getAccountInsightsSchema.parse({ metrics: ['views', 'likes', 'followers_count', 'clicks', 'likes'], since: '2026-01-01' })
    );

    expect(requested(mockFetch)).toEqual({
      path: '/v1.0/me/threads_insights',
      params: { metric: 'views,likes,followers_count,clicks', since: '1767225600' },
    });
    expect(result).toEqual({
      range: { since: '2026-01-01T00:00:00Z', until: null },
      metrics: {
        views: {
          total: 144,
          daily: [
            { end_time: '2026-01-01T08:00:00+0000', value: 66 },
            { end_time: '2026-01-02T08:00:00+0000', value: 78 },
          ],
        },
        likes: 2,
        followers_count: 82,
        clicks: [{ url: 'https://example.com/', value: 11 }],
      },
      unavailable: undefined,
    });
    expect(JSON.stringify(result)).not.toContain(TOKEN);
  });

  it.each([{ total_value: { value: 5 } }, { values: [], total_value: { value: 5 } }])('accepts views as a total: %j', async views => {
    respond({ data: [{ name: 'views', period: 'day', ...views }] });
    const result = await getAccountInsightsTool(getAccountInsightsSchema.parse({ metrics: ['views'] }));
    expect(result.metrics).toEqual({ views: 5 });
  });

  it('does not report part of a series as the total', async () => {
    const series = [{ value: 2, end_time: '2026-01-01T08:00:00+0000' }, { value: 40 }];
    respond({ data: [{ name: 'views', values: series }, { name: 'likes', values: series }, { name: 'clicks', link_total_values: [{ value: 1 }] }] });
    const result = await getAccountInsightsTool(getAccountInsightsSchema.parse({ metrics: ['views', 'likes', 'clicks'] }));
    expect(result.metrics).toEqual({});
    expect(result.unavailable).toEqual(['views', 'likes', 'clicks']);
  });

  it('reports metrics the API left out', async () => {
    respond({ data: [{ name: 'views', period: 'day', values: [] }] });
    const result = await getAccountInsightsTool(getAccountInsightsSchema.parse({ metrics: ['views', 'likes', 'clicks'] }));
    expect(result.metrics).toEqual({});
    expect(result.unavailable).toEqual(['views', 'likes', 'clicks']);
  });

  it('rejects unknown metrics and a reversed range', async () => {
    const mockFetch = respond({});
    expect(getAccountInsightsSchema.safeParse({ metrics: ['follower_demographics'] }).success).toBe(false);
    expect(getAccountInsightsSchema.safeParse({ metrics: [] }).success).toBe(false);
    await expect(
      getAccountInsightsTool(getAccountInsightsSchema.parse({ since: '2026-01-02', until: '2026-01-01' }))
    ).rejects.toThrow('since must be before until');
    expect(mockFetch).not.toHaveBeenCalled();
  });
});

describe('get_replies', () => {
  it('lists direct replies, newest first by default', async () => {
    const mockFetch = respond(repliesPageFixture);

    const result = await getRepliesTool(getRepliesSchema.parse({ post_id: POST_ID }));

    const { path, params } = requested(mockFetch);
    expect(path).toBe(`/v1.0/${POST_ID}/replies`);
    expect(params).toMatchObject({ reverse: 'true', limit: '25' });
    expect(result).toEqual({
      post_id: POST_ID,
      replies: [
        {
          id: '20000000000000001',
          username: 'example_two',
          text: 'Direct reply',
          timestamp: '2026-01-01T13:00:00+0000',
          permalink: 'https://www.threads.com/@example_two/post/def',
          media_type: 'TEXT_POST',
          is_reply: true,
          is_quote_post: false,
          has_replies: true,
          root_post_id: POST_ID,
          replied_to_id: POST_ID,
        },
        {
          id: '20000000000000002',
          text: 'Nested reply by a private user',
          timestamp: '2026-01-01T14:00:00+0000',
          media_type: 'TEXT_POST',
          is_reply: true,
          is_quote_post: false,
          has_replies: false,
          root_post_id: POST_ID,
          replied_to_id: '20000000000000001',
        },
      ],
      after: undefined,
      note: undefined,
    });
  });

  it('uses the conversation edge for all replies and passes the cursor', async () => {
    const mockFetch = respond({ data: [] });

    const input = { post_id: POST_ID, depth: 'all', order: 'oldest', after: 'A' };
    const result = await getRepliesTool(getRepliesSchema.parse(input));

    const { path, params } = requested(mockFetch);
    expect(path).toBe(`/v1.0/${POST_ID}/conversation`);
    expect(params).toMatchObject({ reverse: 'false', after: 'A' });
    expect(result.note).toBeUndefined();

    respond({ data: [] });
    const firstPage = await getRepliesTool(getRepliesSchema.parse({ ...input, after: undefined }));
    expect(firstPage.note).toContain('root posts');
  });
});
