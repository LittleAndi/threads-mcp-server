import { z } from 'zod';
import { POST_FIELDS, afterSchema, limitSchema, toPostPage, type RawPage } from '../posts.js';
import { threadsGet } from '../threads-client.js';
import { EARLIEST_POST_TIME, dateSchema, parseTimeRange } from '../time-range.js';

export const getMyPostsSchema = z.object({
  since: dateSchema
    .optional()
    .describe('Only posts from this time on: ISO date (midnight UTC) or date-time with offset. Earliest 2023-07-05T07:00:00Z'),
  until: dateSchema
    .optional()
    .describe('Only posts up to this time, same format. A plain date ends at its start, so that day is not included; omit it to include today. A time in the future is treated as now'),
  limit: limitSchema,
  after: afterSchema,
});

export type GetMyPostsInput = z.infer<typeof getMyPostsSchema>;

export async function getMyPostsTool(input: GetMyPostsInput) {
  const range = parseTimeRange(input, EARLIEST_POST_TIME);
  const page = await threadsGet<RawPage>(['me', 'threads'], {
    fields: POST_FIELDS,
    since: range.since,
    until: range.until,
    limit: input.limit,
    after: input.after,
  });

  return toPostPage(page);
}
