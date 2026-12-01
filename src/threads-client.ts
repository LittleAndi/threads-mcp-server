/**
 * Threads API client. Tools build their requests on `threadsGet`.
 */

import { loadConfig } from './config.js';
import { ThreadsClientError } from './errors.js';
import { getJson } from './http.js';
import { getAccessToken } from './token.js';

export { ThreadsClientError } from './errors.js';

export type QueryParams = Record<string, string | number | boolean | undefined>;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Replaces every `paging` object with just `{ after }`, at any depth.
 * `paging.next` and `paging.previous` are full URLs that can contain the access
 * token. Cursors alone do not mean there is more, so `after` is only kept when `next` is set.
 */
export function stripPagingUrls(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripPagingUrls);
  if (!isObject(value)) return value;

  const result: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value)) {
    if (key !== 'paging') {
      result[key] = stripPagingUrls(child);
      continue;
    }
    if (isObject(child) && child.next && isObject(child.cursors) && typeof child.cursors.after === 'string') {
      result.paging = { after: child.cursors.after };
    }
  }
  return result;
}

/**
 * GETs an API path, such as `['me', 'threads']`. Segments are encoded, so they
 * cannot add to the path, but tools must check that IDs from input are numeric: `me` or
 * `keyword_search` as an ID would select that endpoint. Never fetches further pages by itself.
 */
export async function threadsGet<T>(path: readonly string[], params: QueryParams = {}): Promise<T> {
  if (path.length === 0 || path.some(segment => !segment || segment === '.' || segment === '..')) {
    throw new ThreadsClientError('Invalid API path.');
  }

  const config = loadConfig();
  const url = new URL(`${config.apiBase}/${path.map(encodeURIComponent).join('/')}`);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) url.searchParams.set(key, String(value));
  }

  return stripPagingUrls(await getJson(url, await getAccessToken(config))) as T;
}
