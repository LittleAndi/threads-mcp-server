import { z } from 'zod';
import { REPLY_FIELDS, afterSchema, limitSchema, postIdSchema, toPostPage, type RawPage } from '../posts.js';
import { threadsGet } from '../threads-client.js';

export const getRepliesSchema = z.object({
  post_id: postIdSchema,
  depth: z
    .enum(['direct', 'all'])
    .default('direct')
    .describe(
      '"direct" (default): direct replies to the post. "all": replies at every depth as a flat list, for root posts only; it comes back empty for a reply'
    ),
  order: z.enum(['newest', 'oldest']).default('newest').describe('Sort order by time (default newest first)'),
  limit: limitSchema,
  after: afterSchema,
});

export type GetRepliesInput = z.infer<typeof getRepliesSchema>;

export async function getRepliesTool(input: GetRepliesInput) {
  const edge = input.depth === 'all' ? 'conversation' : 'replies';
  const page = await threadsGet<RawPage>([input.post_id, edge], {
    fields: REPLY_FIELDS,
    reverse: input.order === 'newest',
    limit: input.limit,
    after: input.after,
  });

  const { posts, after, skipped } = toPostPage(page);
  return {
    post_id: input.post_id,
    replies: posts,
    after,
    skipped,
    note:
      input.depth === 'all' && posts.length === 0 && input.after === undefined
        ? 'Empty. depth "all" only works for root posts: if this post is a reply, use depth "direct".'
        : undefined,
  };
}
