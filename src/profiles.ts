/**
 * Input schema and error handling shared by the profile discovery tools.
 */

import { z } from 'zod';
import { ThreadsClientError } from './errors.js';
import { threadsGet, type QueryParams } from './threads-client.js';

/** Seen with code 10 for refused and unknown profiles, without App Review */
const REFUSED_SUBCODE = 4279067;

/** Own check: Threads answers an unusable username with a permission error. Keeps URLs and display names out. */
export const usernameSchema = z
  .string()
  .trim()
  .regex(/^@?[A-Za-z0-9._]+$/, 'Must be a Threads username, not a URL or display name')
  .describe('Full Threads username, with or without a leading @. Not a URL or display name.');

/** GETs a profile discovery endpoint. One request, which counts against the 1,000 per 24 h. */
export async function profileGet<T>(
  endpoint: 'profile_lookup' | 'profile_posts',
  username: string,
  params: QueryParams = {}
): Promise<T> {
  try {
    // With a leading @, Threads refuses the request
    return await threadsGet<T>([endpoint], { username: username.replace(/^@/, ''), ...params });
  } catch (error) {
    if (!(error instanceof ThreadsClientError) || error.code !== 10 || error.subcode !== REFUSED_SUBCODE) throw error;
    const said = error.message.match(/ Threads says: .*$/s)?.[0] ?? '';
    // Unknown and refused usernames gave the same error, so the message must not pick one
    throw new ThreadsClientError(
      `Threads refused access to this profile (code ${error.code}/${error.subcode}). Without App Review of threads_profile_discovery only some official ` +
        'Meta accounts work, such as meta, threads, instagram and facebook; with it, public profiles with at least 100 followers. ' +
        'Without App Review, a username that does not exist has given the same error; a token without threads_profile_discovery may too.' +
        said,
      error.statusCode,
      error.code,
      error.subcode
    );
  }
}
