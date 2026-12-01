import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Config } from '../config.js';

const DAY = 24 * 60 * 60;
const NOW = 1_800_000_000;

describe('token loader', () => {
  let dir: string;
  let config: Config;
  let token: typeof import('../token.js');

  beforeEach(async () => {
    vi.resetModules(); // the loader keeps the refreshed token in memory
    token = await import('../token.js');
    dir = await mkdtemp(join(tmpdir(), 'threads-mcp-'));
    config = {
      accessToken: 'ENV-TOKEN-123456',
      apiBase: 'https://graph.threads.net/v1.0',
      tokenFile: join(dir, 'sub', 'token.json'),
    };
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    await rm(dir, { recursive: true });
  });

  function mockApi(info: Record<string, unknown>, refreshed: unknown = { access_token: 'NEW-TOKEN-123456', expires_in: 60 * DAY }) {
    const mockFetch = vi.fn(async (url: URL) =>
      Response.json(url.pathname === '/v1.0/debug_token' ? { data: info } : refreshed)
    );
    vi.stubGlobal('fetch', mockFetch);
    return mockFetch;
  }

  const closeToExpiry = { is_valid: true, issued_at: NOW - 55 * DAY, expires_at: NOW + 5 * DAY };

  it('uses the configured token when nothing is stored', async () => {
    expect(await token.getAccessToken(config)).toBe(config.accessToken);
  });

  it('reports a broken token file and does not refresh or overwrite it', async () => {
    const mockFetch = mockApi(closeToExpiry);
    for (const content of ['not json', 'null', '{"accessToken":1}']) {
      config.tokenFile = join(dir, 'token.json');
      await writeFile(config.tokenFile, content);
      await expect(token.getAccessToken(config)).rejects.toThrow('token file could not be read');
      await expect(token.refreshTokenIfNeeded(config, NOW)).rejects.toThrow('token file could not be read');
      expect(await readFile(config.tokenFile, 'utf8')).toBe(content);
    }
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('refreshes a token that is close to expiry and stores it', async () => {
    const mockFetch = mockApi(closeToExpiry);

    expect(await token.refreshTokenIfNeeded(config, NOW)).toBe('refreshed');

    const url = mockFetch.mock.calls[1][0];
    expect(url.origin + url.pathname).toBe('https://graph.threads.net/refresh_access_token');
    expect(url.searchParams.get('grant_type')).toBe('th_refresh_token');
    expect(await token.getAccessToken(config)).toBe('NEW-TOKEN-123456');

    const stored = await readFile(config.tokenFile, 'utf8');
    expect(stored).not.toContain(config.accessToken);
    expect(await readdir(join(dir, 'sub'))).toEqual(['token.json']);
  });

  it('reads the stored token after a restart, until the configured token changes', async () => {
    mockApi(closeToExpiry);
    await token.refreshTokenIfNeeded(config, NOW);

    vi.resetModules();
    const restarted = await import('../token.js');
    expect(await restarted.getAccessToken(config)).toBe('NEW-TOKEN-123456');
    expect(await restarted.getAccessToken({ ...config, accessToken: 'REPLACED-TOKEN-1' })).toBe('REPLACED-TOKEN-1');
  });

  it.each([
    ['has time left', { is_valid: true, issued_at: NOW - 10 * DAY, expires_at: NOW + 50 * DAY }],
    ['is under 24 h old', { is_valid: true, issued_at: NOW - 100, expires_at: NOW + 3600 }],
  ])('does not refresh a token that %s', async (_name, info) => {
    const mockFetch = mockApi(info);
    expect(await token.refreshTokenIfNeeded(config, NOW)).toBe('not_needed');
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['expired', { is_valid: true, issued_at: NOW - 61 * DAY, expires_at: NOW - 1 }],
    ['invalid', { is_valid: false }],
  ])('reports an %s token', async (_name, info) => {
    const mockFetch = mockApi(info);
    await expect(token.refreshTokenIfNeeded(config, NOW)).rejects.toThrow('expired or is no longer valid');
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('reports unreadable expiry and refresh responses', async () => {
    mockApi({ is_valid: true });
    await expect(token.refreshTokenIfNeeded(config, NOW)).rejects.toThrow('issue and expiry times');
    mockApi(closeToExpiry, {});
    await expect(token.refreshTokenIfNeeded(config, NOW)).rejects.toThrow('did not return a refreshed');
    expect(await token.getAccessToken(config)).toBe(config.accessToken);
  });

  it('keeps using a refreshed token that cannot be stored, and retries saving it', async () => {
    await writeFile(join(dir, 'sub'), 'a file where the directory should be');
    mockApi(closeToExpiry);
    expect(await token.refreshTokenIfNeeded(config, NOW)).toBe('refreshed_not_stored');
    expect(await token.getAccessToken(config)).toBe('NEW-TOKEN-123456');

    mockApi({ is_valid: true, issued_at: NOW, expires_at: NOW + 60 * DAY });
    expect(await token.refreshTokenIfNeeded(config, NOW)).toBe('refreshed_not_stored');
    await rm(join(dir, 'sub'));
    expect(await token.refreshTokenIfNeeded(config, NOW)).toBe('not_needed');
    expect(await readFile(config.tokenFile, 'utf8')).toContain('NEW-TOKEN-123456');
  });
});
