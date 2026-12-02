/**
 * Input schemas and output mapping shared by the tools that return posts.
 */

import { z } from 'zod';
import { ThreadsClientError } from './errors.js';

/** Digits only, so a value like `me` or `keyword_search` cannot select another endpoint. A string, because IDs are too large for a JSON number. */
export const postIdSchema = z
  .string()
  .regex(/^\d{1,32}$/, 'Must be a numeric Threads media ID, passed as a string')
  .describe('Numeric Threads media ID as a string, such as the id of a post in another result. Not a URL or shortcode.');

export const limitSchema = z.number().int().min(1).max(100).default(25).describe('Posts per page (1-100, default 25)');

export const afterSchema = z
  .string()
  .min(1)
  .optional()
  .describe('Cursor for the next page: the "after" value of a previous result from this tool with the same inputs');

/** Also sent to `/keyword_search` by search_posts: add only fields verified there too (docs/threads-api.md). */
const BASIC_FIELDS = [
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

const DETAIL_FIELDS = ['media_url', 'thumbnail_url', 'alt_text', 'link_attachment_url'] as const;

/** For lists of top-level posts, own or of another profile */
export const POST_FIELDS = BASIC_FIELDS.join(',');
/** For lists of replies */
export const REPLY_FIELDS = [...BASIC_FIELDS, 'root_post', 'replied_to'].join(',');
/** For a single post */
export const POST_DETAIL_FIELDS = [...BASIC_FIELDS, 'root_post', 'replied_to', ...DETAIL_FIELDS].join(',');

type Scalar = string | boolean;
export type RawPost = Record<string, unknown>;
export type Post = Record<string, Scalar>;

export interface RawPage {
  data?: unknown;
  paging?: { after?: string };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Copies selected fields. Fields the API leaves out stay out, except that a post must have an ID. */
export function toPost(raw: RawPost): Post {
  if (typeof raw.id !== 'string') throw new ThreadsClientError('Threads returned a post without an ID.');
  const post: Post = {};
  for (const field of [...BASIC_FIELDS, ...DETAIL_FIELDS]) {
    const value = raw[field];
    if (typeof value === 'string' || typeof value === 'boolean') post[field] = value;
  }
  if (isObject(raw.root_post) && typeof raw.root_post.id === 'string') post.root_post_id = raw.root_post.id;
  if (isObject(raw.replied_to) && typeof raw.replied_to.id === 'string') post.replied_to_id = raw.replied_to.id;
  return post;
}

/** One page of posts. `after` is only there when there is a next page, `skipped` when entries were unusable. */
export function toPostPage(page: RawPage): { posts: Post[]; after?: string; skipped?: number } {
  if (!Array.isArray(page.data)) throw new ThreadsClientError('Threads returned no list of posts.');
  const usable = page.data.filter(isObject).filter(post => typeof post.id === 'string');
  const skipped = page.data.length - usable.length;
  return { posts: usable.map(toPost), after: page.paging?.after, skipped: skipped > 0 ? skipped : undefined };
}
