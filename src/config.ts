/**
 * Configuration from environment variables.
 */

import { homedir } from 'node:os';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { ThreadsClientError } from './errors.js';
import { registerSecret } from './redact.js';

const PROJECT_ROOT = fileURLToPath(new URL('..', import.meta.url));
const DEFAULT_API_BASE = 'https://graph.threads.net/v1.0';

/** The token is sent to this host, so only the official ones are accepted. */
const ALLOWED_HOSTS = ['graph.threads.net', 'graph.threads.com'];

export interface Config {
  accessToken: string;
  /** Versioned base URL, without a trailing slash */
  apiBase: string;
  /** Where a refreshed token is stored */
  tokenFile: string;
}

/**
 * Loads `.env` from the project root (not the working directory, which the
 * MCP client picks). Variables that are already set win; empty ones count as not set.
 */
export function loadDotEnv(path = join(PROJECT_ROOT, '.env')): void {
  try {
    for (const [key, value] of Object.entries(parseEnv(readFileSync(path, 'utf8').replace(/^\uFEFF/, '')))) {
      if (!process.env[key]?.trim()) process.env[key] = value;
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw new ThreadsClientError('Could not read the .env file.');
    }
  }
}

/** Expands `~`, and resolves a relative path against the project root instead of the working directory. */
function parseFile(value: string | undefined, defaultName: string): string {
  if (!value) return join(homedir(), '.threads-mcp-server', defaultName);
  return resolve(PROJECT_ROOT, value.replace(/^~(?=[/\\]|$)/, () => homedir()));
}

function parseApiBase(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ThreadsClientError('THREADS_API_BASE is not a valid URL.');
  }
  if (url.protocol !== 'https:' || !ALLOWED_HOSTS.includes(url.host) || url.username || url.password) {
    throw new ThreadsClientError(`THREADS_API_BASE must be an https URL on ${ALLOWED_HOSTS.join(' or ')}.`);
  }
  return url.origin + url.pathname.replace(/\/+$/, '');
}

/** Where the local count of searches is kept. Needs no token. */
export function loadQuotaFile(env: NodeJS.ProcessEnv = process.env): string {
  return parseFile(env.THREADS_QUOTA_FILE?.trim(), 'search-quota.log');
}

export type SearchScope = 'own' | 'public';

/** Whose posts keyword search can see. The API does not say, so it is set by hand after App Review. */
export function loadSearchScope(env: NodeJS.ProcessEnv = process.env): SearchScope {
  const value = env.THREADS_SEARCH_SCOPE?.trim().toLowerCase() || 'own';
  if (value !== 'own' && value !== 'public') {
    throw new ThreadsClientError('THREADS_SEARCH_SCOPE must be own or public.');
  }
  return value;
}

/** Reads and checks the configuration. Error messages name variables, never their values. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const accessToken = env.THREADS_ACCESS_TOKEN?.trim();
  registerSecret(accessToken);
  registerSecret(env.THREADS_APP_SECRET?.trim());

  if (!accessToken) {
    throw new ThreadsClientError(
      'THREADS_ACCESS_TOKEN is not set. Create a long-lived Threads user token and set it in the environment or in .env.'
    );
  }
  if (/\s/.test(accessToken)) {
    throw new ThreadsClientError('THREADS_ACCESS_TOKEN contains whitespace. Check that it was copied correctly.');
  }

  return {
    accessToken,
    apiBase: parseApiBase(env.THREADS_API_BASE?.trim() || DEFAULT_API_BASE),
    tokenFile: parseFile(env.THREADS_TOKEN_FILE?.trim(), 'token.json'),
  };
}
