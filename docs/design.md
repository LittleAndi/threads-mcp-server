# Design

Build work and open questions are tracked in the [v0.1.0 milestone](https://github.com/LittleAndi/threads-mcp-server/milestone/1). This file holds the design decisions only.

## Why

This server lets an MCP client work with Threads. It has two goals:

1. **Search** Threads for relevant conversations and people (main goal).
2. **Track your own posts** and their insights straight from the API.

## Tools

| Tool | Endpoint | Works pre-approval? |
|---|---|---|
| `search_posts` | `/keyword_search` | Own posts only |
| `get_profile` | `/profile_lookup` | Official Meta accounts only |
| `get_profile_posts` | `/profile_posts` | Official Meta accounts only |
| `get_my_posts` | `/me/threads` | Yes |
| `get_post` | `/{media-id}` | Own and tester posts, and replies to own posts |
| `get_post_insights` | `/{media-id}/insights` | Yes |
| `get_account_insights` | `/me/threads_insights` | Yes |
| `get_replies` | `/{media-id}/replies` or `/conversation` | Yes |
| `get_search_quota` | local counter (no quota endpoint) | Yes |

Required permissions: `threads_basic`, `threads_read_replies`
(`get_replies`), `threads_manage_insights`, `threads_keyword_search` and
`threads_profile_discovery`.

`get_post` on another user's public post needs advanced access to
`threads_basic`. Approval of `threads_keyword_search` alone does not cover
fetching a search hit with `get_post`.

### Profile tool details

- Before approval, only some official Meta accounts work, such as @meta,
  @threads, @instagram and @facebook. After approval, public profiles with
  at least 100 followers work. The tool descriptions must say so.
- Both endpoints have a limit of 1,000 requests per user per rolling 24 h.
- `likes_count`, `quotes_count`, `reposts_count` and `views_count` cover the
  past 7 days. `follower_count` is the total. The tool returns the 7-day
  counts in a `past_7_days` object. `replies_count` is separate, since its period
  is not documented.
- Usernames: an optional leading `@` is removed, then letters, digits, `.`
  and `_` are allowed. No length check.
- Code 10 with subcode 4279067 gets its own message: a profile that does not exist and one the app
  may not see give the same error. Other errors are as for all tools.
- Neither tool adds a profile link. The API returns none, and posts have a
  `permalink`.

### Own-data tool details

- Post IDs must be numeric strings. IDs are too large for a JSON number.
- Check date ranges in the server: the API's own answers can mislead (see the
  API notes). A future `until` is left out, which means now.
- List insight metrics without a value in `unavailable`. Never report them as 0.
- `get_account_insights` leaves out `follower_demographics` until its response
  has been seen live.
- Insight results have no `permalink`. They hold metrics, not posts, and adding
  it would cost an extra request.

### `search_posts` details

- Inputs: `query` (required), `mode` (keyword|tag), `sort` (top|recent),
  `media_type`, `since`, `until`, `author`, `limit` (≤100), `after`
  (cursor from a previous result).
- Accept `author` with or without a leading `@` and strip it.
- In tag mode, strip leading `#` characters and whitespace, and reject a query
  with nothing left: a query with a leading `#` returns nothing (see the API
  notes). Keyword mode sends the query as typed. Tag mode also returns posts
  that only mention the word, so request `topic_tag`: a post is tagged with the
  query only when its `topic_tag` equals it (case-insensitive).
- Accept ISO dates and convert them to Unix time. Validate `since` ≥ 1688540400,
  `since` < `until` and `until` ≤ now.
- Return one page per call. Fetch the next one only when the caller passes
  `after`, never automatically, since it may count against the quota.
- Output: list of `{id, username, text, timestamp, permalink, media_type,
  topic_tag, is_reply, is_quote_post, has_replies}` plus a `meta` block: `scope`
  (`own_posts` | `public`), `quota_used_24h`, `possibly_filtered` (true on
  an empty result). Include an `after` cursor only when the response has
  `paging.next`.
- Detect the scope from config (`THREADS_SEARCH_SCOPE=own|public`, default
  `own`) so the tool description and output stay honest.

### Quota tracking

- Log a timestamp for each `/keyword_search` request that returns results,
  including `after` pages. Whether pages count against the quota is
  unknown, and counting too many is safer than too few. Report the count
  over the last 24 h against 2,200. This misses searches made by other apps.
  `/me?fields=recently_searched_keywords` might cover those too, but it is
  not yet shown to be complete (see the API notes).
- Store the log in a small local file (`THREADS_QUOTA_FILE`), one timestamp per
  line. No database. Lines are appended so several server processes can share
  it, and it is never pruned. A file with other content is reported and never
  changed.
- If the log cannot be read, a search still returns its results, with
  `quota_used_24h: null` and a `quota_warning`.

### Token handling

- Load the long-lived token from env/config. A refreshed token is stored in
  `THREADS_TOKEN_FILE` with a hash of the configured token it came from, and
  ignored when the configured token changes.
- Send the token as an `Authorization: Bearer` header, so it is not in URLs.
  `/debug_token` and `/refresh_access_token` still take one as a parameter.
- On startup and once a day: if the token is more than 24 h old and close
  to expiry (for example 7 days left), refresh it and persist the new one.
  `/debug_token` gives the age and expiry.
- The refresh and exchange endpoints are unversioned
  (`/refresh_access_token`, `/access_token`). Do not append them to
  `THREADS_API_BASE`, which includes `/v1.0`.
- Permission grants last 90 days. Refreshing extends them only for public
  profiles. A private profile has to re-authorise.
- Error clearly when the token is expired and needs re-authorisation.
  Never print the token.

### Response handling

- Build output from selected fields. Never pass through raw responses:
  `paging.next` and `paging.previous` URLs can include the access token.
  Return cursors only, and build every request URL in the server.
- Remove tokens from errors and logs, including any request URLs in them.
- `threadsGet` reduces every `paging` object to `{after}`, only when `next` is
  set, and `withErrorHandling` removes known secrets from all output.
- Map errors by `error.code`, not by HTTP status.
- Treat `paging` as optional. `/{media-id}` has no `data` wrapper.
- Read insights by `name`. Account insights come as either `values` or
  `total_value`, and page by date range instead of cursor.

## Out of scope

- Publishing, replying, deleting, moderating.
- Webhooks.
- Multi-user support. This is a single-user tool for now.
