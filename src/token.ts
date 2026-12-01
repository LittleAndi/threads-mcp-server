/**
 * Loads the long-lived user token and keeps it alive.
 *
 * The token comes from THREADS_ACCESS_TOKEN. A refreshed one is stored in the
 * token file, and used as long as THREADS_ACCESS_TOKEN has not been changed since.
 */

import { createHash, randomUUID } from 'node:crypto';
import { chmod, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { loadConfig, type Config } from './config.js';
import { ThreadsClientError } from './errors.js';
import { getJson } from './http.js';
import { registerSecret } from './redact.js';

const DAY_SECONDS = 24 * 60 * 60;
/** Threads refuses to refresh a token younger than this */
const MIN_AGE_SECONDS = DAY_SECONDS;
const REFRESH_BEFORE_EXPIRY_SECONDS = 7 * DAY_SECONDS;

interface StoredToken {
  accessToken: string;
  /** SHA-256 of the THREADS_ACCESS_TOKEN that this token was refreshed from */
  source: string;
}

/** The token refreshed by this process */
let current: StoredToken | undefined;
/** True until `current` has been written to the token file */
let unsaved = false;

function fingerprint(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

async function readStored(path: string): Promise<StoredToken | undefined> {
  try {
    const parsed = JSON.parse(await readFile(path, 'utf8')) as Partial<StoredToken> | null;
    if (typeof parsed?.accessToken === 'string' && parsed.accessToken && typeof parsed.source === 'string') {
      registerSecret(parsed.accessToken);
      return { accessToken: parsed.accessToken, source: parsed.source };
    }
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    if (code === 'ENOENT' || code === 'ENOTDIR') return undefined;
  }
  // Do not fall back to the configured token: it may have expired since, and
  // refreshing it would overwrite the stored one
  throw new ThreadsClientError(
    'The token file could not be read. Check its permissions, or delete it to use THREADS_ACCESS_TOKEN (see THREADS_TOKEN_FILE).'
  );
}

async function writeStored(path: string, token: StoredToken): Promise<void> {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  const temp = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, JSON.stringify(token), { mode: 0o600 });
    await chmod(temp, 0o600);
    await rename(temp, path);
  } catch (error) {
    await rm(temp, { force: true });
    throw error;
  }
}

/** Writes the refreshed token. A failed write is retried at the next check. */
async function saveCurrent(path: string): Promise<void> {
  if (!current || !unsaved) return;
  try {
    await writeStored(path, current);
    unsaved = false;
  } catch {
    // Still usable from memory; reported through RefreshResult
  }
}

/** Returns the token to use. Never log or return it to the client. */
export async function getAccessToken(config: Config = loadConfig()): Promise<string> {
  const source = fingerprint(config.accessToken);
  if (current?.source === source) return current.accessToken;
  const stored = await readStored(config.tokenFile);
  return stored?.source === source ? stored.accessToken : config.accessToken;
}

export type RefreshResult = 'not_needed' | 'refreshed' | 'refreshed_not_stored';

/**
 * Refreshes the token if it is over 24 h old and expires within 7 days.
 * Throws if it has expired, since an expired token cannot be refreshed.
 */
export async function refreshTokenIfNeeded(
  config: Config = loadConfig(),
  nowSeconds: number = Date.now() / 1000
): Promise<RefreshResult> {
  await saveCurrent(config.tokenFile);
  const token = await getAccessToken(config);

  const debugUrl = new URL(`${config.apiBase}/debug_token`);
  debugUrl.searchParams.set('input_token', token);
  const { data } = await getJson(debugUrl, token);
  const info = (data ?? {}) as { is_valid?: unknown; issued_at?: unknown; expires_at?: unknown };

  if (info.is_valid === false || (typeof info.expires_at === 'number' && info.expires_at <= nowSeconds)) {
    throw new ThreadsClientError(
      'The access token has expired or is no longer valid. Create a new long-lived token and update THREADS_ACCESS_TOKEN.'
    );
  }
  if (typeof info.issued_at !== 'number' || typeof info.expires_at !== 'number') {
    throw new ThreadsClientError('Could not read the access token\'s issue and expiry times.');
  }
  if (
    nowSeconds - info.issued_at < MIN_AGE_SECONDS ||
    info.expires_at - nowSeconds > REFRESH_BEFORE_EXPIRY_SECONDS
  ) {
    return unsaved ? 'refreshed_not_stored' : 'not_needed';
  }

  // Unversioned endpoint, documented with the token as a query parameter
  const refreshUrl = new URL('/refresh_access_token', config.apiBase);
  refreshUrl.searchParams.set('grant_type', 'th_refresh_token');
  refreshUrl.searchParams.set('access_token', token);
  const refreshed = (await getJson(refreshUrl)).access_token;
  if (typeof refreshed !== 'string' || !refreshed) {
    throw new ThreadsClientError('Threads did not return a refreshed access token.');
  }
  registerSecret(refreshed);
  current = { accessToken: refreshed, source: fingerprint(config.accessToken) };
  unsaved = true;
  await saveCurrent(config.tokenFile);
  return unsaved ? 'refreshed_not_stored' : 'refreshed';
}
