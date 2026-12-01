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
function parseTokenFile(value: string | undefined): string {
  if (!value) return join(homedir(), '.threads-mcp-server', 'token.json');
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
    tokenFile: parseTokenFile(env.THREADS_TOKEN_FILE?.trim()),
  };
}
