import { z } from 'zod';
import { POST_DETAIL_FIELDS, postIdSchema, toPost, type RawPost } from '../posts.js';
import { threadsGet } from '../threads-client.js';

export const getPostSchema = z.object({
  post_id: postIdSchema,
});

export type GetPostInput = z.infer<typeof getPostSchema>;

export async function getPostTool(input: GetPostInput) {
  return toPost(await threadsGet<RawPost>([input.post_id], { fields: POST_DETAIL_FIELDS }));
}
