/**
 * Low-level GET requests to the Threads API. Maps Graph API error objects to
 * readable errors. There is no support for other HTTP methods: the server is read-only.
 */

import { ThreadsClientError } from './errors.js';
import { redact, safeErrorMessage } from './redact.js';

const TIMEOUT_MS = 30_000;
const MAX_MESSAGE_LENGTH = 300;

interface GraphError {
  message?: unknown;
  code?: unknown;
  error_subcode?: unknown;
}

/**
 * Explains an error by its code. The HTTP status is not reliable: a bad token
 * gives 400 or 401, and an unknown field can give 500 (see docs/threads-api.md).
 */
function explain(code: number | undefined, subcode: number | undefined): string {
  switch (code) {
    case 102:
    case 190:
      return 'The access token is invalid, expired or revoked. Create a new long-lived token and update THREADS_ACCESS_TOKEN.';
    case 3:
    case 10:
      return 'The token or app lacks the permission this call needs, or the call needs App Review approval.';
    case 4:
    case 17:
    case 32:
    case 341:
    case 613:
      return 'Rate limit reached. Wait before trying again.';
    case 1:
    case 2:
      return 'Threads reported a problem on its side that may be temporary. Try again later.';
    case 368:
      return 'Threads has temporarily blocked this action for policy reasons.';
    case 100:
      return subcode === 33
        ? 'The object does not exist, or is not visible to this token. Without App Review, only your own and testers\' posts are.'
        : 'Threads rejected the request parameters.';
    case 1349245:
      return 'The user has not accepted the Threads tester invite (Threads: Account settings > Website permissions).';
    default:
      if (code !== undefined && code >= 200 && code <= 299) {
        return 'The token or app lacks the permission this call needs, or the call needs App Review approval.';
      }
      return 'Threads API error.';
  }
}

function toNumber(value: unknown): number | undefined {
  return typeof value === 'number' ? value : undefined;
}

function toClientError(error: GraphError, status: number): ThreadsClientError {
  const code = toNumber(error.code);
  const subcode = toNumber(error.error_subcode);
  const codes = code === undefined ? `HTTP ${status}` : `code ${code}${subcode === undefined ? '' : `/${subcode}`}`;
  const detail =
    typeof error.message === 'string' ? ` Threads says: ${redact(error.message).slice(0, MAX_MESSAGE_LENGTH)}` : '';
  return new ThreadsClientError(`${explain(code, subcode)} (${codes})${detail}`, status, code, subcode);
}

/** Node's fetch only says "fetch failed"; the reason is in `cause`. */
function networkError(error: unknown): ThreadsClientError {
  const cause = error instanceof Error ? error.cause : undefined;
  // An AggregateError (all addresses refused) has a code but no message
  const detail = cause instanceof Error ? safeErrorMessage(cause) || (cause as NodeJS.ErrnoException).code : undefined;
  const reason = detail ? ` (${detail})` : '';
  return new ThreadsClientError(`Network error calling the Threads API: ${safeErrorMessage(error)}${reason}`);
}

/** GETs a JSON object. The caller is responsible for not passing the raw result on. */
export async function getJson(url: URL, token?: string): Promise<Record<string, unknown>> {
  let response: Response;
  try {
    response = await fetch(url, {
      // A header keeps the token out of the URL
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    throw networkError(error);
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw networkError(error); // such as a timeout while reading
    // Not the parse error: it can quote the body
    throw new ThreadsClientError(`Threads API returned HTTP ${response.status} without readable JSON.`, response.status);
  }

  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new ThreadsClientError(`Threads API returned HTTP ${response.status} with unexpected JSON.`, response.status);
  }

  const { error } = body as { error?: unknown };
  if (!response.ok || error) {
    throw toClientError(typeof error === 'object' && error !== null ? (error as GraphError) : {}, response.status);
  }
  return body as Record<string, unknown>;
}
