#!/usr/bin/env node

/**
 * Threads MCP Server
 * Read-only access to the Meta Threads API.
 */

import { createRequire } from 'node:module';
import { McpServer } from '@modelcontextprotocol/server';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';

import { loadConfig, loadDotEnv, loadSearchScope } from './config.js';
import { safeErrorMessage } from './redact.js';
import { refreshTokenIfNeeded } from './token.js';
import { withErrorHandling } from './tool-result.js';
import {
  getAccountInsightsSchema,
  getAccountInsightsTool,
  getMyPostsSchema,
  getMyPostsTool,
  getPostInsightsSchema,
  getPostInsightsTool,
  getPostSchema,
  getPostTool,
  getProfilePostsSchema,
  getProfilePostsTool,
  getProfileSchema,
  getProfileTool,
  getRepliesSchema,
  getRepliesTool,
  getSearchQuotaSchema,
  getSearchQuotaTool,
  searchPostsSchema,
  searchPostsTool,
} from './tools/index.js';

const ERROR_NOTE =
  'Returns an error result (isError: true) if the input or access token is invalid, a permission is missing, or the Threads API is unreachable.';

const PAGING_NOTE =
  'Returns one page; more exist only if the result has "after". Pass it back as "after" with the same inputs to get the next page.';

const POST_NOTE =
  'Each post has a permalink unless the API leaves it out (some replies by private users, or copyright-flagged media).';

const PROFILE_NOTE =
  'Without App Review of threads_profile_discovery, only some official Meta accounts work (such as meta, threads, instagram ' +
  'and facebook); with it, public profiles with at least 100 followers. Without App Review, a profile that is not accessible ' +
  'and one that does not exist have given the same error. Give the full username (case does not matter); it must match exactly, so partial names do not work. ' +
  'Limit: 1,000 profile requests per user in a rolling 24 hours. Assume every call counts, failed ones too, and that ' +
  'get_profile and get_profile_posts share it, so do not loop over many profiles.';

const READONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
} as const;

const DAY_MS = 24 * 60 * 60 * 1000;

const { version } = createRequire(import.meta.url)('../package.json') as { version: string };

// Before the tools are registered: their descriptions depend on it
try {
  loadDotEnv();
} catch (error) {
  console.error(safeErrorMessage(error));
}

/** Says whose posts search covers. An invalid setting makes the calls fail, so this must not. */
function searchScopeNote(): string {
  try {
    if (loadSearchScope() === 'public') {
      return 'Configured for public search: covers all public posts, provided Meta has approved the app for it.';
    }
  } catch (error) {
    return safeErrorMessage(error);
  }
  return (
    "Results are limited to the authenticated user's own posts until Meta approves the app in App Review, so an " +
    'empty result says nothing about what other people have posted.'
  );
}

const server = new McpServer({
  name: 'threads-mcp-server',
  version,
});

server.registerTool(
  'get_my_posts',
  {
    description:
      `List the authenticated user's own top-level Threads posts, newest first. Replies the user wrote to ` +
      `posts are not included; get_replies shows replies to a post. Works without App Review. No engagement ` +
      `counts: use get_post_insights for those. ${PAGING_NOTE} ${POST_NOTE} ${ERROR_NOTE}`,
    inputSchema: getMyPostsSchema,
    annotations: { title: 'Get My Posts', ...READONLY_ANNOTATIONS },
  },
  withErrorHandling(getMyPostsTool)
);

server.registerTool(
  'get_post',
  {
    description:
      `Get one Threads post or reply by its numeric ID, with media URL, alt text, link attachment and the ` +
      `IDs of its root and parent post if it is a reply. The single images and videos of a carousel are not ` +
      `included. Without App Review (advanced threads_basic), only ` +
      `your own posts and those by testers on the Meta app are retrievable; replies by others to your own ` +
      `posts have worked too. "Does not exist" can therefore mean "not visible to this app". ` +
      `${POST_NOTE} ${ERROR_NOTE}`,
    inputSchema: getPostSchema,
    annotations: { title: 'Get Post', ...READONLY_ANNOTATIONS },
  },
  withErrorHandling(getPostTool)
);

server.registerTool(
  'get_post_insights',
  {
    description:
      `Get lifetime metrics for one of your own posts or replies: views, likes, replies, reposts, quotes and ` +
      `shares. Only works for posts by the authenticated user; others give a permission error. "replies" ` +
      `counts all replies for a root post but only direct replies for a reply, and likes and other metrics of ` +
      `nested replies are not included. Meta labels views and shares as in development. Metrics listed in ` +
      `"unavailable" had no value, which is not the same as zero; reposts of others' posts have none. ` +
      `Use get_post for the post itself and its permalink. ${ERROR_NOTE}`,
    inputSchema: getPostInsightsSchema,
    annotations: { title: 'Get Post Insights', ...READONLY_ANNOTATIONS },
  },
  withErrorHandling(getPostInsightsTool)
);

server.registerTool(
  'get_account_insights',
  {
    description:
      `Get metrics for the authenticated user's account. "views" is profile views (not post views), with a ` +
      `total and one value per day. Every US Pacific day that the range touches counts in full, so the views ` +
      `total can cover more hours than the range; end_time appears to mark the start of the day. likes, replies ` +
      `(top-level only), reposts and quotes are totals for the range; the API does not say exactly which ` +
      `dates they cover. followers_count is the current total and ignores the range. Without since and until ` +
      `the range is yesterday and today. Do not compare the values with sums from get_post_insights: they have been seen to differ. ` +
      `Metrics listed in "unavailable" had no value, which is not the same as zero, for example in very short ` +
      `ranges. ${ERROR_NOTE}`,
    inputSchema: getAccountInsightsSchema,
    annotations: { title: 'Get Account Insights', ...READONLY_ANNOTATIONS },
  },
  withErrorHandling(getAccountInsightsTool)
);

server.registerTool(
  'get_replies',
  {
    description:
      `Get replies to one of your posts, by anyone, including your own replies. Works without App Review for ` +
      `your own posts. Use depth "all" on a root post for the whole conversation as a flat list: replied_to_id ` +
      `gives each reply's parent. username and permalink can be missing, for example on replies by private ` +
      `users. ${PAGING_NOTE} ${ERROR_NOTE}`,
    inputSchema: getRepliesSchema,
    annotations: { title: 'Get Replies', ...READONLY_ANNOTATIONS },
  },
  withErrorHandling(getRepliesTool)
);

server.registerTool(
  'search_posts',
  {
    description:
      `Search Threads posts by keyword or topic tag. ${searchScopeNote()} ` +
      `meta.scope in the result says which scope was configured (own_posts or public). An empty result may also mean ` +
      `Threads filtered a sensitive keyword (meta.possibly_filtered), so do not report it as proof that no posts exist. ` +
      `An empty page after one with posts only means there are no more. ` +
      `Returns no engagement counts. Includes replies (is_reply). Returns one page; pass meta.after as after to get the ` +
      `next one, only when it is needed. Searches with results use a quota of 2,200 per user in a rolling 24 hours, ` +
      `shared across all apps, so avoid repeated or speculative searches. meta.quota_used_24h counts this server's own ` +
      `searches only, and is null if its log could not be read. ${POST_NOTE} ${ERROR_NOTE}`,
    inputSchema: searchPostsSchema,
    annotations: {
      title: 'Search Posts',
      ...READONLY_ANNOTATIONS,
      idempotentHint: false, // uses quota
    },
  },
  withErrorHandling(searchPostsTool)
);

server.registerTool(
  'get_search_quota',
  {
    description:
      `Get how many search_posts calls with results this server has made in the last 24 hours, against the Threads ` +
      `limit of 2,200. This is a local count: Threads does not report the real usage, and searches made by other apps ` +
      `are not included, so the remaining quota can be lower than it looks. Makes no API call and uses no quota.`,
    inputSchema: getSearchQuotaSchema,
    annotations: {
      title: 'Get Search Quota',
      ...READONLY_ANNOTATIONS,
      openWorldHint: false,
    },
  },
  withErrorHandling(getSearchQuotaTool)
);

server.registerTool(
  'get_profile',
  {
    description:
      `Get public information about a Threads profile by username: name, biography, verified status, ` +
      `follower_count (total), past_7_days (views, likes, reposts and quotes of its posts in the past 7 days) and replies_count (period not documented). ` +
      `Fields the API leaves out are missing, which is not the same as zero. profile_picture_url is a temporary link. ` +
      `${PROFILE_NOTE} ${ERROR_NOTE}`,
    inputSchema: getProfileSchema,
    annotations: {
      title: 'Get Profile',
      ...READONLY_ANNOTATIONS,
      idempotentHint: false, // uses quota
    },
  },
  withErrorHandling(getProfileTool)
);

server.registerTool(
  'get_profile_posts',
  {
    description:
      `List posts of a public Threads profile by username, newest first in the posts checked. Reposts are listed with ` +
      `media_type REPOST_FACADE and without text. No replies were seen in testing, so do not read it as all activity. No engagement counts per post; get_profile has 7-day totals. ` +
      `get_post may not be able to fetch these posts, because that needs other access. ` +
      `${PROFILE_NOTE} ${PAGING_NOTE} Each page is another request. ${POST_NOTE} ${ERROR_NOTE}`,
    inputSchema: getProfilePostsSchema,
    annotations: {
      title: 'Get Profile Posts',
      ...READONLY_ANNOTATIONS,
      idempotentHint: false, // uses quota
    },
  },
  withErrorHandling(getProfilePostsTool)
);

// stdout carries the MCP protocol, so messages go to stderr
async function checkToken(): Promise<void> {
  try {
    const result = await refreshTokenIfNeeded();
    if (result === 'refreshed') {
      console.error('Access token refreshed');
    } else if (result === 'refreshed_not_stored') {
      console.error('Access token refreshed, but it could not be saved. Check THREADS_TOKEN_FILE.');
    }
  } catch (error) {
    console.error(`Token check failed: ${safeErrorMessage(error)}`);
  }
}

// Start the server
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('Threads MCP server running on stdio');

  try {
    loadSearchScope();
  } catch (error) {
    console.error(`Configuration problem: ${safeErrorMessage(error)}`); // only affects search
  }

  // Start even without valid config, so clients can list the tools. Calls then return the error.
  try {
    loadConfig();
  } catch (error) {
    console.error(`Configuration problem: ${safeErrorMessage(error)}`);
    return;
  }
  void checkToken();
  setInterval(() => void checkToken(), DAY_MS).unref();
}

main().catch(error => {
  console.error(safeErrorMessage(error));
  process.exitCode = 1;
});
