# Threads API notes

Researched 2026-11-24 from Meta's docs. Endpoint names, parameters, limits
and permissions were checked against the official pages (linked inline) with
the `meta_devtools` MCP. Anything still marked **(unverified)** needs a live
call, another source or an actual review.

**Live results** are from 2026-11-30: Graph API Explorer, app in
development mode with standard access, calling with the maintainer's own
account and posts. They are small samples. IDs and text are not recorded here.

An **end-to-end run** on 2026-12-02 called each of the server's nine tools
once through the built server over stdio, with the same app and account.
See [End-to-end test](#end-to-end-test-2026-12-02).

Docs: https://developers.facebook.com/documentation/threads
Changelog: https://developers.facebook.com/documentation/threads/changelog

## Verifying with the Meta MCP

Meta publishes a developer tools MCP server (`meta_devtools`). Use it to
check the claims in this file against Meta's own sources. Sign in with the
Meta account that owns the app.

**What it can do**

| Need | Tools |
|---|---|
| Confirm parameters, limits, permissions and token endpoints in the official docs | `devtools_discovery` (`search_docs`), then `devtools_docs` to read the page |
| Check whether a permission needs App Review, and the review status and requirements | `devtools_app_review` (`status`, `requirements`, `privileges`, `history`); results can contradict each other, see [below](#can-an-individual-developer-get-approved) |
| Check the app's use case, settings and compliance | `devtools_app_use_cases`, `devtools_app`, `devtools_compliance` |
| Watch rate limits, call volume and deprecations | `devtools_api_usage` |
| Catch API changes | `devtools_api_changelog` |
| Create an app and add the Threads use case | `devtools_app_create`, `devtools_app_use_cases_manage` |

**What it cannot do**

Set up the optional permissions: add them in the App Dashboard under
**Use cases > Customize**. We found no tool for inviting a Threads tester
either. In our test, `devtools_app_review` (`privileges` with
`permission`) showed `standard_access: true` for working permissions, while
the overall list showed their `grant_status` as `REJECTED`.

It also has no tool that calls Graph API endpoints such as `/keyword_search`.
Anything about real responses still has to be tested in the Graph API
Explorer or with this server and a real token:

- response shapes and field names,
- whether `/keyword_search` paginates,
- how sensitive keywords behave (empty array),
- actual quota consumption.

**How to use it**

1. Go through each item marked *unverified* in this file. Search the docs
   for it, read the page, and either clear the marker with a link to the
   page or correct the entry.
2. Check the App Review state with `devtools_app_review` before starting the
   review. Its results can contradict each other, see
   [App Review results](#can-an-individual-developer-get-approved).
3. For everything it cannot cover, test live and record the result here.
4. Do not copy app IDs, business IDs or tokens from tool output into the repo.

## Basics

- Base URL: `https://graph.threads.net/v1.0` (`graph.threads.com` also works).
- Create a Meta app with the **Threads use case**. Use the *Threads* app
  ID and secret, not the Facebook ones.
- `threads_basic` is required for every call.
- A Threads tester must accept the invite in Threads under **Account
  settings > Website permissions**. Before accepting, we got error code
  1349245 ("The user has not accepted the invite to test the app").

## The big limitation: App Review

| Capability | Without approval | After approval |
|---|---|---|
| `/keyword_search` (`threads_keyword_search`) | Only the authenticated user's **own** posts | All public posts |
| `/profile_lookup`, `/profile_posts` (`threads_profile_discovery`) | Only @meta, @threads, @instagram and @facebook | Public profiles with 100+ followers |
| `/{media-id}` for other users' posts (advanced `threads_basic`) | Only posts by Threads **testers** on the app. Live: also a reply to an own post | Public posts |
| `/{user-id}/mentions` (`threads_manage_mentions`) | Only mentions made by a Threads tester | Public mentions |
| Own posts, replies, insights | Works in development mode | Same |

- App Review needs a screencast per permission and a hosted privacy policy.
  The terms of service URL is required to switch the app to Live mode
  ([Basic settings](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/basic-settings)). Third-party reports put it at about
  2–7 working days per permission, with first-round rejections common.
- **Business verification:** Meta's docs require it for advanced access in
  general, and the tool lists a matching requirement for
  `threads_keyword_search`, `threads_profile_discovery` and `threads_basic`.
  An unverified individual developer should not expect approval. Not tested by
  a review. Data handling questions are part of the review too. See
  [below](#can-an-individual-developer-get-approved).
- Profile discovery only works for public profiles with at least 100 followers
  (lowered from 1,000 on 2025-11-20, see the changelog), and is limited
  to 1,000 requests per user per rolling 24 h. See [Threads profiles](https://developers.facebook.com/documentation/threads/threads-profiles).

### Can an individual developer get approved?

Checked 2026-12-01 with `devtools_app_review` and the official docs. We have
not submitted the app, so this is not tested by an actual review.

**Short answer: not as an unverified individual, according to the docs
(untested).** They say the app must be connected to a business portfolio that
has completed Business Verification. The allowed usage and the screencast list
(last points below) are possible further obstacles.

- `privileges` with `permission` lists the requirements `ONLY_BV` and
  `ACCESS_VERIFICATION` for `threads_keyword_search`,
  `threads_profile_discovery` and `threads_basic`. We read `ONLY_BV` as
  business verification only; we found no doc that defines the code.
- [Business Verification](https://developers.facebook.com/documentation/development/release/business-verification):
  apps that request advanced access must be connected to a verified business.
  The same page also says they "might need to" verify. The
  [App Review page](https://developers.facebook.com/documentation/resp-plat-initiatives/individual-processes/app-review/content)
  says the business must be verified to complete App Review.
- The old individual verification is no substitute. Meta's
  [2023 announcement](https://developers.facebook.com/blog/post/2023/02/01/developer-platform-requiring-business-verification-for-advanced-access/)
  says it is no longer accepted for this access. The announcement predates the
  Threads API.
- [Access Verification](https://developers.facebook.com/documentation/development/release/access-verification)
  is no longer required (retired 2026-10-09, see the
  [announcement](https://developers.facebook.com/blog/post/2026/10/09/retiring-access-verification-for-tech-provider-apps/)).
  The tool still lists it. The same announcement keeps Business
  Verification and App Review.
- No verification is needed while only people with a role on the app use it
  (Business Verification page above). That is standard access, which is what
  the tool reports for us. It does **not** open public search: that needs
  approval
  ([Keyword search](https://developers.facebook.com/documentation/threads/keyword-search)).
- The [permissions reference](https://developers.facebook.com/documentation/development/permissions)
  describes `threads_keyword_search` as for a business app, to help the user
  manage their social media presence. It prohibits use in a consumer app. Its
  screencast list also asks for the Threads OAuth login and account linking on
  the app's own platform, and "the results of the post creation". This server
  loads a token from config and is read-only, so it has neither flow to show.
- The same page limits `threads_basic` to showing users their own posts in a
  business app. The table above, from other Threads docs, says advanced
  `threads_basic` opens public posts. How a reviewer would treat `get_post` on
  other users' posts is **(unverified)**.

State of our app: no owning business, and `requirements` returned
`business_verification_passes: false` and `has_privacy_policy: false`. The
tool says advanced access must be requested in the App Dashboard
(`business_use_model`), and that doing so can change how the app is set up.

Tool results not to rely on: `requirements` said a previous submission is in
review, while `status` said `UNSUBMITTED` and `history` was empty.
`api_testing` for `threads_keyword_search` showed 0 calls although we had made
live searches the day before. Neither is explained.

Open questions, checked again 2026-12-01 against official sources:

- **Can a sole trader, or a person with no registered business, pass Business
  Verification? (unverified).** The developer docs require a verified Business
  and say the dashboard offers to create a Business if you have none. They
  do not define who can pass, and refer to
  [About Business Verification](https://www.facebook.com/business/help/1095661473946872)
  for the documents. That article and the
  [document list](https://www.facebook.com/business/help/159334372093366)
  returned only their titles to an automated fetch, so the owner has to read
  them in a browser. Vendor guides found by search contradict each other.
- **Do reviewers accept a read-only tool? (unverified).** No page we read
  says a permission needs a writing feature, or that a read-only app is refused. What we found:
  - Fits: the first allowed usage of `threads_keyword_search` is showing
    public content that the user searches for. Publishing responses is a separate bullet.
  - Does not fit: the screencast list for it asks for the "results of the post
    creation", and for all three permissions the OAuth login and account
    linking on the app's own platform (permissions reference above).
  - `threads_profile_discovery` is for competitor analyses only.
  - Meta tests the app. If reviewers cannot access it, the whole submission is rejected
    ([App Review process](https://developers.facebook.com/documentation/resp-plat-initiatives/individual-processes/app-review)).
    The [submission guide](https://developers.facebook.com/documentation/resp-plat-initiatives/appreview/tutorial)
    wants a publicly available app or instructions on how to access it. How a local
    stdio server with a user token would be tested is **(unverified)**, and
    in our view the biggest risk.
  - Each permission needs a screen recording and a successful call
    within 30 days before submitting. A permission that the app does not satisfy
    the allowed usage for is not approved (submission guide).
  - Meta says App Review is not needed if only people with a role use the app,
    but public keyword search is still closed without approval (Keyword search page above).

Drafts for the submission are in [app-review/](app-review/README.md).

## Keyword search — `GET /keyword_search`

| Param | Notes |
|---|---|
| `q` | Required. Keyword(s). |
| `search_type` | `TOP` (default) or `RECENT` |
| `search_mode` | `KEYWORD` (default) or `TAG` (topic tag) |
| `media_type` | `TEXT`, `IMAGE`, `VIDEO`; omit for all |
| `since` / `until` | Unix ts or strtotime string. `since` ≥ 1688540400, `until` ≤ now |
| `limit` | Default 25, max 100 |
| `author_username` | Exact match, no `@` |
| `fields` | e.g. `id,text,media_type,permalink,timestamp,username,has_replies,is_quote_post,is_reply,topic_tag` (`topic_tag` verified live) |

- `owner` is never returned. No engagement counts in search results.
- Sensitive or offensive keywords return an **empty array**. Report that
  as "possibly filtered", not "no results".
- The [keyword search page](https://developers.facebook.com/documentation/threads/keyword-search)
  does not document pagination, but **it paginates** (live):
  - Results are in `data`, with `paging.cursors.before` and `after`.
  - With `limit=1`, the response had `paging.next`, and passing the
    `after` cursor returned the next result.
  - Without `limit`, all 6 matches came back with cursors but no
    `next`. Cursors alone do not mean there are more results.
  - Paging backwards with `before` is untested.
- Live 2026-12-01, through `search_posts`: the `after` cursor gave the next
  post, and `RECENT` with `media_type=IMAGE`, `author_username`, `since` and
  `until` together returned a matching own post. `until` is inclusive: a post
  with exactly that timestamp was returned.
- Tag mode (`search_mode=TAG`), live 2026-12-01 on own posts. The keyword
  search page only says the query "is treated as a topic tag".
  - Send the tag without a leading `#`. For the topic tag of an own post, the
    query with `#` returned nothing and without it returned the post. The
    [posts page](https://developers.facebook.com/documentation/threads/posts#topic-tags)
    describes the tag in the app as being without the hash sign, and
    `topic_tag` values come back without one. `search_posts` strips it in tag mode.
  - It does not match only topic tags. The same query also returned an own post
    with no `topic_tag` whose text has the word.
  - `topic_tag` is accepted in `fields` and returned (live 2026-12-02, query
    `twitch` on own posts): the tagged post had `topic_tag: "twitch"`, and the
    post that only had the word in its text had no `topic_tag`. `search_posts`
    requests it, so tagged hits can be told from mentions.
  - Not tested: `#` in keyword mode, and whether public results behave the same.
- A search with no matches returned `{"data": []}` with no `paging`. A
  filtered sensitive keyword has not been tested.
- Own replies are included (`is_reply: true`). A lowercase query matched
  `MCP`. It also returned replies that had the term only inside a URL in
  their text. Why they matched is not established, so do not assume URLs
  are searched.
- `GET /me?fields=recently_searched_keywords` returns `{id,
  recently_searched_keywords: [{query, timestamp}]}`, with Unix seconds
  (same page; shape confirmed live). Repeated queries are listed
  separately, oldest first in our sample.

### Search quota

- **2,200 queries per user, rolling 24 h**, counted across *all apps*.
  Older blogs say "500 per 7 days", which is outdated.
- Repeat queries count. Queries with no results do not count.
- No endpoint reports keyword-search quota usage.
  `GET /{user-id}/threads_publishing_limit` has `fields` `quota_usage`,
  `config`, `reply_quota_usage`, `reply_config`, `delete_quota_usage`,
  `delete_config`, `location_search_quota_usage`, `location_search_config`
  and nothing for keyword search
  ([User reference](https://developers.facebook.com/documentation/threads/reference/user)).
  The documented quotas on this endpoint each need a publishing,
  reply-management, delete or location-tagging permission
  ([Overview](https://developers.facebook.com/documentation/threads/overview#rate-limiting)),
  which this server does not request. Track usage locally.
  `recently_searched_keywords` might help as a cross-app count
  **(unverified)**. In the live test it showed 4 entries where we counted
  3 searches with results (one of them a cursor request). The difference
  is unexplained. A query with no results was not listed. Still untested:
  searches from other apps, how far back it goes, any size limit, and
  whether cursor requests count against the quota.

## Profile discovery

- `GET /profile_lookup?username=` returns basic public profile info.
- `GET /profile_posts?username=` returns a paginated list of a profile's
  posts (cursor `paging.cursors.before/after`; also `since`, `until`,
  `limit`). Same 100-follower and 1,000/24 h limits.
  Verified in the [User reference](https://developers.facebook.com/documentation/threads/reference/user) and
  [Retrieve user posts](https://developers.facebook.com/documentation/threads/retrieve-and-discover-posts/retrieve-posts).
- `profile_lookup` fields: `username`, `name`, `profile_picture_url`,
  `biography`, `follower_count`, `likes_count`, `quotes_count`,
  `reposts_count`, `views_count`, `is_verified`. `likes_count`,
  `quotes_count`, `reposts_count` and `views_count` cover the past 7 days;
  `follower_count` is the total. The doc's example response also shows
  `replies_count`, which its field table omits. Its period is **(unverified)**.
- The username must be an exact match
  ([Threads profiles](https://developers.facebook.com/documentation/threads/threads-profiles)).
- Live, 2026-12-01 (@meta and @threads, standard access):
  - `profile_lookup` (called without `fields`, which the docs do not list as a
    parameter) returns a plain object, with all documented fields and
    `replies_count` when no `fields` is sent. `profile_picture_url` is a
    signed, temporary link.
  - The username is not case-sensitive. With a leading `@` the request is
    refused.
  - A refused profile, one that does not exist and a username with `@` all
    give the same error: code 10, subcode 4279067. It does not say which one
    it is. What approved access returns for them is **(unverified)**.
  - `profile_posts` has `data`, cursors and `next`. Paging with `after`
    worked, and so did `since` and `until` with `limit=100` (26 posts, all in
    the range). Newest first in the 50 posts checked. `is_reply` and `topic_tag` were returned, although the User
    reference does not list them.
  - In 26 posts of one profile there were no replies, but there were
    `REPOST_FACADE` posts, without `text`. All had a `permalink`.
- The docs give the limit of 1,000 on both pages. Whether the two endpoints
  share it is **(unverified)**.
- The docs say a query counts against the 1,000 "once sent". Whether failed
  requests count is **(unverified)**.

## Own data (works without App Review)

Endpoints verified against the official docs on 2026-11-24. See
[Live response shapes](#live-response-shapes) for what real calls returned.

- `GET /{user-id}/threads?fields=...`: own posts, paginated
  (`paging.cursors.before/after`, `since`, `until`, `limit`). `me` works
  as the user ID ([Retrieve user posts](https://developers.facebook.com/documentation/threads/retrieve-and-discover-posts/retrieve-posts)).
- `GET /{media-id}?fields=...`: a single post. Without advanced
  `threads_basic`, only posts by Threads testers are retrievable. Live, a
  reply by someone else to our own post was too, see
  [Live response shapes](#live-response-shapes).
- Post fields: `id`, `media_product_type`, `media_type` (`TEXT_POST`,
  `IMAGE`, `VIDEO`, `CAROUSEL_ALBUM`, `AUDIO`, `REPOST_FACADE`),
  `media_url`, `permalink`, `text`, `username`, `timestamp`, `shortcode`,
  `is_quote_post`, `has_replies`, `link_attachment_url`, and more. See the
  page above for the full list.
- `GET /{media-id}/insights?metric=...` (`threads_manage_insights`):
  `views`, `likes`, `replies`, `reposts`, `quotes`, `shares`. `views` and
  `shares` are labelled "in development". Returns an empty array for
  `REPOST_FACADE` posts. Metrics do not capture nested replies' metrics.
  The `replies` count is all replies for a root post, but only direct
  replies if the post is itself a reply
  ([Insights](https://developers.facebook.com/documentation/threads/insights)).
- `GET /{user-id}/threads_insights?metric=...` (`threads_manage_insights`):
  `views` (profile views, time series), `likes`, `replies` (top-level
  only), `reposts`, `quotes`,
  `followers_count`, `clicks` (per link), `follower_demographics` (100+
  followers; needs one `breakdown`: `country`, `city`, `age` or `gender`).
  The docs say `since`/`until` must be on or after 1712991600; live, only
  about the last 2 years worked (see [Live response shapes](#live-response-shapes)).
  The Guide says `followers_count` and `follower_demographics` do not support
  `since`/`until`; live, `followers_count` accepted a range and ignored it. If both are
  omitted, the range is yesterday through today.
- **Metric names and the follower split, checked 2026-12-02**
  ([#3](https://github.com/LittleAndi/threads-mcp-server/issues/3)). We read
  the [Insights guide](https://developers.facebook.com/documentation/threads/insights),
  the [Insights reference](https://developers.facebook.com/documentation/threads/reference/insights)
  and the [Changelog](https://developers.facebook.com/documentation/threads/changelog)
  through the `meta_devtools` MCP.
  - The `metric` values the Reference accepts are exactly the lists above.
    Media: `views`, `likes`, `replies`, `reposts`, `quotes`, `shares`.
    User: `views`, `likes`, `replies`, `reposts`, `quotes`, `clicks`,
    `followers_count`, `follower_demographics`. The Guide lists the same
    names. Live responses used the same names in `name`; only the `id`
    differs (see [Live response shapes](#live-response-shapes)). This was
    seen for every metric except `follower_demographics`, whose response
    shape is untested.
  - **No follower vs non-follower split in the docs.** Neither page has a metric, a
    `breakdown` value or a parameter that splits views (or anything else) by
    followers and non-followers. The only `breakdown` is on
    `follower_demographics` (`country`, `city`, `age`, `gender`), and it
    describes followers, not who viewed. The Changelog has no entry adding
    such a split. This comes from the docs only; no undocumented
    `breakdown` values were tried live.
  - Changelog history: user insights launched 2024-04-26. `shares` was
    added to media insights 2024-10-28 and `clicks` to user insights
    2025-07-02. Profiles without a linked
    Instagram account could not get `followers_count` or
    `follower_demographics` from 2025-09-23; access was restored on 2026-01-30
    (Changelog entries of those dates). Not tested live with such a profile.
  - Small differences between the pages: the Reference does not list the
    `breakdown` parameter and only says `follower_demographics` ignores
    `since`/`until`; the Guide says it for `followers_count` too, which
    matches what we saw live.
- `GET /{media-id}/replies`: top-level replies only. `GET /{media-id}/conversation`:
  all replies flattened, root posts only. Both paginated, with a `reverse`
  parameter (default `true`)
  ([Replies](https://developers.facebook.com/documentation/threads/retrieve-and-manage-replies/replies-and-conversations)).
  `GET /{user-id}/replies` lists replies a user wrote. GET calls to reply
  endpoints need `threads_read_replies`
  ([Get started](https://developers.facebook.com/documentation/threads/get-started)).
  On replies, `username` and `permalink` are only returned for public users
  and yourself. The docs also say `permalink` is omitted on media with
  copyrighted material or a copyright flag.
- `GET /{user-id}/mentions` needs `threads_manage_mentions`. Private
  users' posts are not returned ([Mentions](https://developers.facebook.com/documentation/threads/threads-mentions)).

## Live response shapes

> **`paging.next` and `paging.previous` are full URLs that can include the
> access token.** Seen on `/me/threads`. Never return, log or echo them.

- `/me/threads`: `data` array, `paging.cursors` and `paging.next`.
  - Newest first, and only top-level posts. Replies the user wrote were not
    in it. `limit=101` was accepted.
  - Cursor paging with `after` worked. A made-up cursor gave code 100.
  - `since` before 1688540400, a date in the future and `since` after
    `until` all gave code 100.
- `/{media-id}`: a plain object, with no `data` wrapper or `paging`.
  - Someone else's reply under our own post could be fetched, with
    `username` and `permalink`, in development mode (one reply tried).
  - `quoted_post` was not returned for our one quote post.
- Post objects: `id` is a string, `timestamp` looks like
  `2026-01-01T12:00:00+0000`, and all our own posts had a `permalink`.
  Seen `media_type` values: `TEXT_POST`, `IMAGE`, `CAROUSEL_ALBUM`.
- `/{media-id}/insights`: `data` array of `{id, name, period, values:
  [{value}], title, description}` with `period: "lifetime"`. Match on
  `name`: the `id` ends in `thread_replies` for `replies` and
  `thread_shares` for `shares`. A post by someone else gave code 10.
- `/me/threads_insights` (no `since`/`until`):
  - `views` has `values: [{value, end_time}]`. We got two daily values,
    with `end_time` at 08:00 UTC.
  - `likes`, `replies`, `reposts`, `quotes` and `followers_count` have
    `total_value.value`. All say `period: "day"`; the response does not
    say which dates a total covers.
  - `clicks` has `link_total_values: [{value, link_url}]`, including links
    with 0.
  - With `since` and `until` the totals change with the range, except
    `followers_count`, which stayed the same and gave no error. `since` alone
    runs to now. `until` alone gives the two days up to it.
  - **Data goes back about 2 years, not to 1712991600.** An earlier `since`,
    including 1712991600 itself, gave code 100 ("Metrics data is available
    for the last 2 years"); 725 days back worked. The docs still say 1712991600.
  - An old `until` on its own (2020) gave code 100, subcode 4279031
    ("Invalid parameter").
  - Misleading answers: `since` after `until` gave code 1 (a temporary
    problem), a future `since` gave the 2-years message, and a future `until`
    gave `views` values of 0 for days that have not happened.
  - `end_time` was 07:00 UTC in October and 08:00 in November, so days look
    like US Pacific days. `views` had a whole day for every Pacific day the
    range touched, also when it covered only part of one, and the day holding
    `until` was included. `end_time` looks like the start of its day: the
    newest value was labelled with the current Pacific day.
  - Which hours the totals of the other metrics cover is unclear. Narrow
    ranges returned `views` but left out `likes`.
  - `follower_demographics` gave code 801, subcode 4279032 ("Invalid
    operation") with under 100 followers. Its response shape is untested.
  - `paging` has `previous` and `next` URLs using `since`/`until`, with
    an `access_token` parameter and no cursors.
  - Account `replies` was 0 while one of the account's posts showed 1 (a
    reply by the account itself). The cause is unknown, so do not compare
    the two directly.
- `/{media-id}/replies` and `/conversation`: `data` array, cursors and no
  `next` unless there is another page. `root_post` and `replied_to` are
  `{id}` objects.
  - `/conversation` includes nested replies, flat. Follow `replied_to` to
    rebuild the tree. On a reply it returned an empty `data`.
  - Both are newest first; `reverse=false` gives oldest first. `limit` and
    `after` worked on `/conversation`.
  - No replies gave `{"data": []}`.
- Not tested live: token exchange and refresh (the server's refresh is only tested with mocks).

## End-to-end test, 2026-12-02

The built server (`dist/index.js`) was started over stdio and sent
`initialize`, `tools/list` and one `tools/call` per tool, with the
maintainer's long-lived token. App in development mode with standard access.
No IDs or text are recorded here.

- `tools/list` returned all nine tools. Every call succeeded; none returned
  `isError`.
- `get_my_posts`: 5 posts and an `after` cursor. `get_post` on an own
  `IMAGE` post also returned `media_url` and `alt_text`.
- `get_post_insights`: all six metrics had values, `period: "lifetime"`.
- `get_replies` with `direct` and `all` on the same post: the same single reply.
- `get_account_insights` without a range: `views` with two daily values
  (`end_time` 08:00 UTC), plus `likes`, `replies`, `reposts`, `quotes` and
  `followers_count`. Matches the shapes above.
- `get_profile` for `threads`: every field, including `replies_count` and all
  four 7-day counts. `get_profile_posts` for `threads` included a
  `REPOST_FACADE`.
- `search_posts` (one keyword search, `recent`): only own posts, `meta.scope:
  own_posts`, and the local count went to 1. `get_search_quota` reported it.
- The startup token check did not refresh: the token was not close to
  expiry. Refresh against the live API is still untested
  ([#17](https://github.com/LittleAndi/threads-mcp-server/issues/17)).

## Error responses

Live, 2026-12-01: errors are `{"error": {message, type, code, error_subcode?,
fbtrace_id}}`. `type` was `OAuthException` or `THApiException`.

| Request | HTTP | Code | Message |
|---|---|---|---|
| Made-up token in a Bearer header | 401 | 190 | Failed to decrypt |
| Made-up token as a parameter | 400 | 190 | Failed to decrypt |
| No token | 400 | 190 | Invalid OAuth 2.0 Access Token |
| Unknown field | 400 | 100 | Tried accessing nonexisting field (...) |
| Unknown edge, `/me/nonsense` | 500 | 100 | Tried accessing nonexisting field (...) |
| Profile that is refused or does not exist | not recorded | 10, subcode 4279067 | Application does not have permission for this action |
| Unknown ID | 400 | 100, subcode 33 | Unsupported get request. Object with ID ... |

- **The HTTP status is not reliable. Use `code`.**
- Meanings of other codes come from the general Graph API pages
  ([errors](https://developers.facebook.com/docs/graph-api/guides/error-handling/),
  [rate limits](https://developers.facebook.com/docs/graph-api/overview/rate-limiting/)):
  1 and 2 temporary, 3, 10 and 200-299 permissions, 4, 17, 32, 341 and 613
  limits, 102 and 190 token, 368 temporarily blocked for policy violations. Whether Threads uses all of them is **(unverified)**.
- Responses had an `x-business-use-case-usage` or `x-app-usage` header. Not used.

## Tokens

Verified against [Long-lived tokens](https://developers.facebook.com/documentation/threads/get-started/long-lived-tokens).

- Getting a token ([Get access tokens](https://developers.facebook.com/documentation/threads/get-started/get-access-tokens-and-permissions)):
  open `https://threads.com/oauth/authorize` with `client_id`,
  `redirect_uri`, `scope` (comma-separated) and `response_type=code`.
  Threads redirects with `?code=...#_`; the `#_` is not part of the code.
  The code is valid for 1 h. `POST https://graph.threads.com/oauth/access_token`
  with `client_id`, `client_secret`, `grant_type=authorization_code`,
  `redirect_uri` (exact match) and `code` returns `{access_token,
  token_type, user_id}`. The README walks through it. These steps are taken
  from the docs; they were not repeated for this project's live tests.
- Short-lived token: 1 h. Exchange it for a long-lived token (60 days).
  Expired short-lived tokens cannot be exchanged.
- A long-lived token can be refreshed once it is at least **24 h old** and
  before it expires. A token not refreshed within 60 days expires for good
  and the user has to re-authorise. Most integrations break here.
- Exchange (server-side only, it carries the app secret):
  `GET https://graph.threads.com/access_token?grant_type=th_exchange_token&client_secret=...&access_token=...`
  Response: `{access_token, token_type: "bearer", expires_in}` in seconds.
- Refresh:
  `GET https://graph.threads.com/refresh_access_token?grant_type=th_refresh_token&access_token=...`
  Same response shape. Both endpoints are unversioned, with no `/v1.0`.
- The token also works as an `Authorization: Bearer` header (live; not in the
  Threads docs we read).
- `GET /debug_token?input_token=...` returns `data` with `is_valid`, `scopes`,
  `type`, `application`, `issued_at`, `expires_at`, `data_access_expires_at`
  and `user_id`. The caller needs an app token or a tester's user token
  ([Debug](https://developers.facebook.com/documentation/threads/reference/debug)).
  Live: a user token can inspect itself, with and without `/v1.0`. A fresh
  token had 60 days left and 90 days of data access.
- Permission grants last 90 days. Refreshing extends the grant only for
  public profiles. For private profiles the user must re-authorise
  when it expires.

## Rate limits (general)

- App call count is per app–user pair in a rolling 24 h window.
- Search is the scarce resource. Everything else has plenty of headroom
  for a single-user tool.
