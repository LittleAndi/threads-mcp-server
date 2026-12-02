# Threads MCP Server

[![CI](https://github.com/LittleAndi/threads-mcp-server/actions/workflows/ci.yml/badge.svg)](https://github.com/LittleAndi/threads-mcp-server/actions/workflows/ci.yml)

Read-only MCP server for the [Meta Threads API](https://developers.facebook.com/documentation/threads): search posts, look up profiles, and read your own posts, replies and insights.

> **Status:** all nine tools were tested against the live Threads API on 2026-12-02 with the maintainer's own account, using a Meta app in development mode that has not been through App Review. See [docs/design.md](docs/design.md) for the design.

## Read this first: App Review limits what search can see

Threads only lets an app search other people's posts after Meta approves it in **App Review**. Until then:

| Capability | Before approval | After approval |
|---|---|---|
| Keyword search (`threads_keyword_search`) | Your **own** posts only | All public posts |
| Profile lookup and profile posts (`threads_profile_discovery`) | Only some official Meta accounts, such as @meta, @threads, @instagram and @facebook | Public profiles with 100+ followers |
| A single post by someone else (advanced access to `threads_basic`) | Posts by accounts added as **testers** only | Public posts |
| Your own posts, replies and insights | Works | Works |

So if you run this server with your own Meta app and have not been through App Review, `search_posts` will not find anyone else's posts. This is a Threads platform rule, not a bug in the server. The tool output states which scope was used.

App Review is not open to everyone. Meta's docs say the app must belong to a business that has passed **Business Verification**, so an unverified individual developer should not expect approval for keyword search or the other advanced access. Nobody has tested this with a real review yet. See [Can an individual developer get approved?](docs/threads-api.md#can-an-individual-developer-get-approved)

Keyword search is also rate limited to **2,200 queries per user in a rolling 24 hours**, shared across all apps that use the same account. Queries that return no results do not count. The server never searches in a loop and keeps a local count of its own searches. That count does not include searches made by other apps.

Profile lookup and profile posts have a separate limit of 1,000 requests per user in a rolling 24 hours.

## Tools

| Tool | Status | Description | Works before App Review? |
|---|---|---|---|
| `get_my_posts` | Available | Your own top-level posts | Yes |
| `get_post` | Available | A single post | Own and tester posts, and replies to your own posts |
| `get_replies` | Available | Replies to one of your posts, direct or the whole conversation | Yes |
| `get_post_insights` | Available | Metrics for one of your posts | Yes |
| `get_account_insights` | Available | Metrics for your account | Yes |
| `search_posts` | Available | Keyword or topic-tag search, one page per call | Own posts only |
| `get_search_quota` | Available | Search queries made by this server in the last 24 hours | Yes |
| `get_profile` | Available | Public profile info, with 7-day counts | Official Meta accounts only |
| `get_profile_posts` | Available | Posts of a profile | Official Meta accounts only |

Every post in a result includes its `permalink` when the API returns one. It is left out for some posts, such as replies by private users.

## What it will not do

- Publish, reply, delete, hide or repost. The server is read-only and never requests the publishing or reply-management permissions.
- Scrape Threads. It only uses the official API.

## Setup

You need a Meta developer account, a Threads account and Node.js 20.12 or later.

### 1. Create a Meta app

1. At [developers.facebook.com](https://developers.facebook.com/), create an app and pick the **Access the Threads API** use case.
2. Under **Use cases > Customize**, add the permissions the tools use: `threads_basic` (always on), `threads_read_replies`, `threads_manage_insights`, `threads_keyword_search` and `threads_profile_discovery`. Do not add the publishing or reply-management permissions. The server does not use them.
3. In the use case **Settings**, note the **Threads app ID** and **Threads app secret**. They are not the same as the Facebook app ID and secret. Add a redirect URI under **Client OAuth Settings**. It can be any HTTPS URL you control, because you only need to copy the code from the address bar after the redirect.
4. Under **App roles > Roles**, click **Add People**, choose **Threads Tester** and invite your Threads account.
5. Accept the invite in Threads under **Account settings > Website permissions**. Until you do, calls fail with error code 1349245 ("The user has not accepted the invite to test the app").

The app can stay in development mode. That is enough for everything in the "Before approval" column above.

### 2. Get a long-lived access token

Tokens come from the [Threads OAuth flow](https://developers.facebook.com/documentation/threads/get-started/get-access-tokens-and-permissions). Run these steps yourself, on your own machine. The commands include the app secret and the token, so they end up in your shell history and are visible to other users of the machine while curl runs: clear the history afterwards, and do not run them on a shared machine.

1. Open this URL in a browser while signed in to Threads, with your own app ID and redirect URI:

   ```
   https://threads.com/oauth/authorize?client_id=<THREADS_APP_ID>&redirect_uri=<REDIRECT_URI>&scope=threads_basic,threads_read_replies,threads_manage_insights,threads_keyword_search,threads_profile_discovery&response_type=code
   ```

2. Allow access. Threads redirects to your redirect URI with `?code=...#_`. Copy the code, without the trailing `#_`. It is valid for 1 hour and can be used once.
3. Exchange the code for a short-lived token (valid 1 hour). `redirect_uri` must match the one in step 1 exactly:

   ```bash
   curl -X POST https://graph.threads.com/oauth/access_token \
     --form-string client_id=<THREADS_APP_ID> \
     --form-string client_secret=<THREADS_APP_SECRET> \
     --form-string grant_type=authorization_code \
     --form-string redirect_uri=<REDIRECT_URI> \
     --form-string code=<CODE>
   ```

4. Exchange the short-lived token for a [long-lived one](https://developers.facebook.com/documentation/threads/get-started/long-lived-tokens) (valid 60 days) before it expires:

   ```bash
   curl -G https://graph.threads.com/access_token \
     --data-urlencode grant_type=th_exchange_token \
     --data-urlencode client_secret=<THREADS_APP_SECRET> \
     --data-urlencode access_token=<SHORT_LIVED_TOKEN>
   ```

   The `access_token` in the response goes into `THREADS_ACCESS_TOKEN`.

The token is tied to this app and this Threads account. Never commit it or paste it into an issue.

### 3. Install and configure

1. Clone the repo and build the server:

   ```bash
   npm install
   npm run build
   ```

2. Copy `.env.example` to `.env` and fill in the values, or set them in your MCP client's config. The server reads `.env` from the project folder, not from the working directory. Keep `.env` out of version control.
3. Add the server to your MCP client. For Claude Code:

   ```bash
   claude mcp add threads -- node /path/to/threads-mcp-server/dist/index.js
   ```

   Other clients take a block like this in their MCP config:

   ```json
   {
     "mcpServers": {
       "threads": {
         "command": "node",
         "args": ["/path/to/threads-mcp-server/dist/index.js"]
       }
     }
   }
   ```

| Variable | Required | Description |
|---|---|---|
| `THREADS_ACCESS_TOKEN` | Yes | Long-lived user token |
| `THREADS_APP_ID` | No | Not read by the server. The token steps above need the app ID, but you type it into the commands yourself |
| `THREADS_APP_SECRET` | No | Not used for API calls. If set, it is kept out of logs and error messages |
| `THREADS_API_BASE` | No | Default `https://graph.threads.net/v1.0`. Only `graph.threads.net` and `graph.threads.com` are accepted |
| `THREADS_TOKEN_FILE` | No | Where a refreshed token is stored. Default `~/.threads-mcp-server/token.json` |
| `THREADS_SEARCH_SCOPE` | No | `own` (default) or `public`. Set it to `public` once Meta has approved your app for keyword search. It only changes how results are described, not what Threads returns |
| `THREADS_QUOTA_FILE` | No | Where searches are counted. Default `~/.threads-mcp-server/search-quota.log`. The limit is per Threads user, so use one file per account |

### 4. Token refresh

A long-lived token lasts 60 days and can be refreshed once it is at least 24 hours old. On startup and once a day the server checks the token. If it is more than 24 hours old and expires within 7 days, the server refreshes it and stores the new one **in plain text** in the token file, so keep that file private. A stored token is ignored once you change `THREADS_ACCESS_TOKEN`.

- The server only refreshes while it is running. If it has not run in the last week of the token's life, the token expires.
- An expired token cannot be refreshed. Repeat step 2 to get a new one.
- Permission grants last 90 days. A refresh extends them only for public Threads profiles, so with a private profile you have to authorise again when they run out.

Automatic refresh has only been tested with mocks so far ([#17](https://github.com/LittleAndi/threads-mcp-server/issues/17)).

Tokens and the app secret are never logged or included in tool output.

## Example prompts

Ask your MCP client in plain language. The tool calls below are what a client would typically make. The dates are examples.

### What did I post this week, and how did it do?

```
Tool: get_my_posts
Input: { "since": "2026-11-25" }

Tool: get_post_insights
Input: { "post_id": "<id from get_my_posts>" }
```

### Who replied to my latest post?

```
Tool: get_replies
Input: { "post_id": "<id>", "depth": "all" }
```

`depth: "all"` returns the whole conversation as a flat list for a root post. `replied_to_id` gives each reply's parent. If the post is itself a reply, use `depth: "direct"`: `all` comes back empty for replies.

### How many profile views did I get in November?

```
Tool: get_account_insights
Input: { "since": "2026-11-01", "until": "2026-12-01" }
```

### Find my posts about MCP

```
Tool: search_posts
Input: { "query": "mcp", "sort": "recent" }
```

Before App Review this only searches your own posts. Each search with results uses quota.

### What has @threads posted lately?

```
Tool: get_profile
Input: { "username": "threads" }

Tool: get_profile_posts
Input: { "username": "threads", "limit": 10 }
```

Before App Review, only some official Meta accounts work.

### How much search quota is left?

```
Tool: get_search_quota
Input: {}
```

## Development

```bash
npm install
npm run typecheck   # source, then tests (tsconfig.test.json)
npm test
npm run build
```

## Documentation

- [docs/threads-api.md](docs/threads-api.md): what the Threads API allows, its limits, and what is still unverified.
- [docs/design.md](docs/design.md): tool list and design decisions.
- [docs/app-review](docs/app-review/README.md): drafts for the App Review submission.

## License

[MIT](LICENSE)
