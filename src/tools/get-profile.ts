import { z } from 'zod';
import { ThreadsClientError } from '../errors.js';
import { profileGet, usernameSchema } from '../profiles.js';

export const getProfileSchema = z.object({
  username: usernameSchema,
});

export type GetProfileInput = z.infer<typeof getProfileSchema>;

const TEXT_FIELDS = ['username', 'name', 'biography', 'profile_picture_url'] as const;
/** Over the past 7 days */
const WEEK_COUNTS = ['views_count', 'likes_count', 'reposts_count', 'quotes_count'] as const;

type Profile = Record<string, string | number | boolean | Record<string, number>>;

export async function getProfileTool(input: GetProfileInput): Promise<Profile> {
  const raw = await profileGet<Record<string, unknown>>('profile_lookup', input.username);
  if (typeof raw.username !== 'string') throw new ThreadsClientError('Threads returned a profile without a username.');

  // Values the API leaves out stay out: a missing count is not zero
  const profile: Profile = {};
  for (const field of TEXT_FIELDS) {
    const value = raw[field];
    if (typeof value === 'string') profile[field] = value;
  }
  if (typeof raw.is_verified === 'boolean') profile.is_verified = raw.is_verified;
  if (typeof raw.follower_count === 'number') profile.follower_count = raw.follower_count;
  // The period of replies_count is not documented, so it stays out of past_7_days
  if (typeof raw.replies_count === 'number') profile.replies_count = raw.replies_count;

  const week: Record<string, number> = {};
  for (const field of WEEK_COUNTS) {
    const value = raw[field];
    if (typeof value === 'number') week[field] = value;
  }
  profile.past_7_days = week;
  return profile;
}
