import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { loadConfig, loadDotEnv } from '../config.js';
import { redact, redactSecrets } from '../redact.js';
import { withErrorHandling } from '../tool-result.js';

const TOKEN = 'CONFIG-TOKEN-123456';
const SECRET = 'CONFIG-SECRET/+123456';

describe('loadConfig', () => {
  it('uses defaults', () => {
    const config = loadConfig({ THREADS_ACCESS_TOKEN: ` ${TOKEN} `, THREADS_API_BASE: '' });
    expect(config.accessToken).toBe(TOKEN);
    expect(config.apiBase).toBe('https://graph.threads.net/v1.0');
    expect(config.tokenFile).toMatch(/token\.json$/);
  });

  it('resolves the token file independently of the working directory', () => {
    const tokenFile = (value: string) => loadConfig({ THREADS_ACCESS_TOKEN: TOKEN, THREADS_TOKEN_FILE: value }).tokenFile;
    expect(tokenFile('~/x/token.json')).toBe(join(homedir(), 'x', 'token.json'));
    expect(tokenFile('x/token.json')).toBe(resolve(import.meta.dirname, '../../x/token.json'));
    expect(isAbsolute(tokenFile(''))).toBe(true);
  });

  it('accepts both official hosts and trims the trailing slash', () => {
    expect(loadConfig({ THREADS_ACCESS_TOKEN: TOKEN, THREADS_API_BASE: 'https://graph.threads.com/v1.0/' }).apiBase).toBe(
      'https://graph.threads.com/v1.0'
    );
  });

  it.each([
    'http://graph.threads.net/v1.0',
    'https://evil.example/v1.0',
    'https://graph.threads.net.evil.example/v1.0',
    'https://user:pass@graph.threads.net/v1.0',
    'https://graph.threads.net:8443/v1.0',
    'not a url',
  ])('rejects API base %s without echoing it', base => {
    expect(() => loadConfig({ THREADS_ACCESS_TOKEN: TOKEN, THREADS_API_BASE: base })).toThrow(/THREADS_API_BASE/);
    expect(() => loadConfig({ THREADS_ACCESS_TOKEN: TOKEN, THREADS_API_BASE: base })).not.toThrow(new RegExp('evil|user:pass'));
  });

  it('rejects a missing or broken token without echoing it', () => {
    expect(() => loadConfig({})).toThrow('THREADS_ACCESS_TOKEN is not set');
    expect(() => loadConfig({ THREADS_ACCESS_TOKEN: 'abc defghijk' })).toThrow(/^THREADS_ACCESS_TOKEN contains whitespace/);
  });
});

describe('loadDotEnv', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('ignores a missing file and does not override the environment', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'threads-mcp-'));
    try {
      expect(() => loadDotEnv(join(dir, 'missing'))).not.toThrow();

      vi.stubEnv('THREADS_ACCESS_TOKEN', TOKEN);
      await writeFile(join(dir, '.env'), '\uFEFFTHREADS_ACCESS_TOKEN=from-file\n');
      loadDotEnv(join(dir, '.env'));
      expect(process.env.THREADS_ACCESS_TOKEN).toBe(TOKEN);

      vi.stubEnv('THREADS_ACCESS_TOKEN', '');
      loadDotEnv(join(dir, '.env'));
      expect(process.env.THREADS_ACCESS_TOKEN).toBe('from-file');

      expect(() => loadDotEnv(dir)).toThrow('Could not read the .env file');
    } finally {
      await rm(dir, { recursive: true });
    }
  });
});

describe('redaction', () => {
  it('removes registered secrets, plain and URL-encoded', () => {
    loadConfig({ THREADS_ACCESS_TOKEN: TOKEN, THREADS_APP_SECRET: SECRET });
    const text = redactSecrets(`${TOKEN} ${SECRET} ${encodeURIComponent(SECRET)}`);
    expect(text).toBe('[redacted] [redacted] [redacted]');
  });

  it('removes unknown credentials from errors', () => {
    expect(redact('GET /x?access_token=abc&input_token=def&limit=1')).toBe(
      'GET /x?access_token=[redacted]&input_token=[redacted]&limit=1'
    );
    expect(redact('{"client_secret":"abc"} Authorization: Bearer abc.def')).not.toMatch(/abc/);
  });
});

describe('withErrorHandling', () => {
  it('returns compact JSON without secrets and leaves other text alone', async () => {
    loadConfig({ THREADS_ACCESS_TOKEN: TOKEN });
    const result = await withErrorHandling(async () => ({ text: 'use access_token=x', leak: TOKEN }))({});
    expect(result.content[0].text).toBe('{"text":"use access_token=x","leak":"[redacted]"}');
  });

  it('returns errors as isError results without secrets', async () => {
    loadConfig({ THREADS_ACCESS_TOKEN: TOKEN });
    const result = await withErrorHandling(async () => {
      throw new Error(`bad ${TOKEN}`);
    })({});
    expect(result).toEqual({ content: [{ type: 'text', text: 'Error: bad [redacted]' }], isError: true });
  });
});
