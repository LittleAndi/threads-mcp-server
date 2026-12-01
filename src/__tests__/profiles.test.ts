import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { withErrorHandling } from '../tool-result.js';
import { getProfilePostsSchema, getProfilePostsTool, getProfileSchema, getProfileTool } from '../tools/index.js';

const TOKEN = 'TEST-TOKEN-123456';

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

describe('username input', () => {
  it.each(['', ' ', '@', '@@meta', 'me ta', 'meta/x', 'meta&x=1', 'meta?', 'me\nta', 'ｍｅｔａ', 'åsa', 'https://www.threads.com/@meta', 1])(
    'rejects %j',
    username => {
      expect(getProfileSchema.safeParse({ username }).success).toBe(false);
      expect(getProfilePostsSchema.safeParse({ username }).success).toBe(false);
    }
  );

  it.each([
    ['meta', 'meta'],
    ['@Meta', 'Meta'],
    [' @a.b_1 ', 'a.b_1'],
  ])('sends %j as %j', async (username, sent) => {
    const lookup = respond({ username: sent });
    await getProfileTool(getProfileSchema.parse({ username }));
    expect(requested(lookup)).toEqual({ path: '/v1.0/profile_lookup', params: { username: sent } });

    const posts = respond({ data: [] });
    await getProfilePostsTool(getProfilePostsSchema.parse({ username }));
    expect(requested(posts).params.username).toBe(sent);
  });
});

describe('get_profile', () => {
  it('returns selected fields, with the 7-day counts apart from the total', async () => {
    respond({
      username: 'example',
      name: 'Example',
      profile_picture_url: 'https://cdn.example/1.jpg',
      biography: '',
      is_verified: false,
      follower_count: 100,
      likes_count: 1,
      quotes_count: 0,
      replies_count: 2,
      reposts_count: 3,
      views_count: 4,
      id: '1',
    });

    expect(await getProfileTool({ username: 'example' })).toEqual({
      username: 'example',
      name: 'Example',
      biography: '',
      profile_picture_url: 'https://cdn.example/1.jpg',
      is_verified: false,
      follower_count: 100,
      replies_count: 2,
      past_7_days: { views_count: 4, likes_count: 1, reposts_count: 3, quotes_count: 0 },
    });
  });

  it('does not report missing counts as zero', async () => {
    respond({ username: 'example', views_count: null });
    expect(await getProfileTool({ username: 'example' })).toEqual({ username: 'example', past_7_days: {} });
  });

  it('reports a response without a profile', async () => {
    respond({});
    await expect(getProfileTool({ username: 'example' })).rejects.toThrow('without a username');
  });
});

describe('get_profile_posts', () => {
  it('requests posts of a profile and returns selected fields and cursor, without URLs', async () => {
    const mockFetch = respond({
      data: [{ id: '1', username: 'example', text: 'Hi', permalink: 'https://www.threads.com/@example/post/a', shortcode: 'a' }],
      paging: {
        cursors: { before: 'B', after: 'A' },
        next: `https://graph.threads.net/v1.0/profile_posts?access_token=${TOKEN}&after=A`,
      },
    });

    const handler = withErrorHandling(getProfilePostsTool);
    const result = await handler(
      getProfilePostsSchema.parse({ username: '@example', since: '2026-01-01', until: '2026-01-02', limit: 1, after: 'PREV' })
    );

    const { path, params } = requested(mockFetch);
    expect(path).toBe('/v1.0/profile_posts');
    expect(params).toMatchObject({ username: 'example', since: '1767225600', until: '1767312000', limit: '1', after: 'PREV' });
    expect(params.fields).toContain('permalink');
    expect(JSON.parse(result.content[0].text)).toEqual({
      posts: [{ id: '1', username: 'example', text: 'Hi', permalink: 'https://www.threads.com/@example/post/a' }],
      after: 'A',
    });
  });

  it('does not call the API with a bad range', async () => {
    const mockFetch = respond({ data: [] });
    const input = getProfilePostsSchema.parse({ username: 'example', since: '2020-01-01' });
    await expect(getProfilePostsTool(input)).rejects.toThrow('must not be before');
    expect(mockFetch).not.toHaveBeenCalled();
  });
});

describe('profile errors', () => {
  it('explains that a refused profile may not exist', async () => {
    for (const call of [
      () => getProfileTool({ username: 'example' }),
      () => getProfilePostsTool(getProfilePostsSchema.parse({ username: 'example' })),
    ]) {
      respond({ error: { message: 'Application does not have permission', code: 10, error_subcode: 4279067 } }, 400);
      await expect(call()).rejects.toMatchObject({
        message: expect.stringMatching(/10\/4279067.*App Review.*100 followers.*does not exist.*Threads says: Application does not/),
        code: 10,
        subcode: 4279067,
      });
    }
  });

  it('leaves other errors as they are', async () => {
    respond({ error: { message: 'Needs threads_profile_discovery', code: 10 } }, 400);
    await expect(getProfileTool({ username: 'example' })).rejects.toThrow('Threads says: Needs threads_profile_discovery');
    respond({ error: { message: 'Expired', code: 190 } }, 401);
    await expect(getProfileTool({ username: 'example' })).rejects.toThrow('expired or revoked');
  });
});
