import { z } from 'zod';
import { loadSearchScope } from '../config.js';
import { limitSchema, toPostPage, type RawPage } from '../posts.js';
import { safeErrorMessage } from '../redact.js';
import { readSearchUsage, recordSearch } from '../search-quota.js';
import { threadsGet, ThreadsClientError } from '../threads-client.js';
import { dateSchema, EARLIEST_POST_TIME, parseTimeRange } from '../time-range.js';

/** The fields the API notes list for keyword search */
const FIELDS = [
  'id',
  'username',
  'text',
  'timestamp',
  'permalink',
  'media_type',
  'topic_tag',
  'is_reply',
  'is_quote_post',
  'has_replies',
] as const;

export const searchPostsSchema = z.object({
  query: z.string().trim().min(1).describe('Keyword(s) to search for, or a topic tag when mode is "tag" (with or without a leading #)'),
  mode: z.enum(['keyword', 'tag']).default('keyword').describe('Search post text ("keyword") or topic tags ("tag"). "tag" also returns posts that only mention the word (seen on own posts, untested on public posts): a post with the tag has topic_tag, one without topic_tag only mentions it.'),
  sort: z.enum(['top', 'recent']).default('top').describe('Most popular or most recent first'),
  media_type: z.enum(['text', 'image', 'video']).optional().describe('Only posts of this type. Omit for all.'),
  since: dateSchema
    .optional()
    .describe('Start of the time range. ISO date (00:00 UTC) or date-time with offset, 2023-07-05T07:00:00Z or later'),
  until: dateSchema
    .optional()
    .describe('End of the time range. ISO date (00:00 UTC, the start of that day) or date-time with offset, not in the future'),
  author: z
    .string()
    .trim()
    .regex(/^@?[A-Za-z0-9._]+$/, 'Must be a Threads username')
    .optional()
    .describe('Only posts by this username, with or without a leading @'),
  limit: limitSchema,
  after: z
    .string()
    .min(1)
    .optional()
    .describe('Cursor (`meta.after`) from a previous result, to get its next page. Keep the other inputs the same.'),
});

export type SearchPostsInput = z.infer<typeof searchPostsSchema>;

export async function searchPostsTool(input: SearchPostsInput) {
  const { since, until } = parseTimeRange(input, EARLIEST_POST_TIME);
  // parseTimeRange leaves a future `until` out. Search rejects it, as the design says
  if (input.until !== undefined && until === undefined) throw new ThreadsClientError('until must not be in the future.');
  // A tag search with a leading # comes back empty (see docs/threads-api.md)
  const query = input.mode === 'tag' ? input.query.replace(/^[#\s]+/, '') : input.query;
  if (!query) throw new ThreadsClientError('query has no topic tag after the #.');
  const scope = loadSearchScope() === 'public' ? 'public' : 'own_posts';

  // One request per call. Further pages may count against the quota, so only the caller asks for them.
  const page = await threadsGet<RawPage>(['keyword_search'], {
    q: query,
    search_type: input.sort.toUpperCase(),
    search_mode: input.mode.toUpperCase(),
    media_type: input.media_type?.toUpperCase(),
    since,
    until,
    author_username: input.author?.replace(/^@/, ''),
    limit: input.limit,
    after: input.after,
    fields: FIELDS.join(','),
  });
  const { posts, after, skipped = 0 } = toPostPage(page);
  const isEmpty = posts.length + skipped === 0;

  return {
    posts,
    meta: {
      scope,
      ...(await quotaMeta(!isEmpty)),
      possibly_filtered: isEmpty,
      ...(after ? { after } : {}),
      ...(skipped > 0 ? { skipped } : {}),
    },
  };
}

/** A search without results does not use quota. A problem with the log must not lose the results. */
async function quotaMeta(hasResults: boolean): Promise<{ quota_used_24h: number | null; quota_warning?: string }> {
  try {
    const { used, warning } = await (hasResults ? recordSearch() : readSearchUsage());
    return { quota_used_24h: used, ...(warning ? { quota_warning: warning } : {}) };
  } catch (error) {
    return { quota_used_24h: null, quota_warning: safeErrorMessage(error) };
  }
}
