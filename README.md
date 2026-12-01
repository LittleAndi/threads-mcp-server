# Threads MCP Server

[![CI](https://github.com/LittleAndi/threads-mcp-server/actions/workflows/ci.yml/badge.svg)](https://github.com/LittleAndi/threads-mcp-server/actions/workflows/ci.yml)

Read-only MCP server for the [Meta Threads API](https://developers.facebook.com/documentation/threads): search posts, look up profiles, and read your own posts, replies and insights.

> **Status: early development.** The tools for search, profiles and your own posts, replies and insights work. See [docs/design.md](docs/design.md) and the [v0.1.0 milestone](https://github.com/LittleAndi/threads-mcp-server/milestone/1).

## Read this first: App Review limits what search can see

Threads only lets an app search other people's posts after Meta approves it in **App Review**. Until then:

| Capability | Before approval | After approval |
|---|---|---|
| Keyword search (`threads_keyword_search`) | Your **own** posts only | All public posts |
| Profile lookup and profile posts (`threads_profile_discovery`) | Only some official Meta accounts, such as @meta, @threads, @instagram and @facebook | Public profiles with 100+ followers |
| A single post by someone else (advanced access to `threads_basic`) | Posts by accounts added as **testers** only | Public posts |
| Your own posts, replies and insights | Works | Works |

So if you run this server with your own Meta app and have not been through App Review, `search_posts` will not find anyone else's posts. This is a Threads platform rule, not a bug in the server. The tool output states which scope was used.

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

1. Create a Meta app with the **Threads use case** at [developers.facebook.com](https://developers.facebook.com/).
2. Add your Threads account as a tester and generate a long-lived access token. The tools need `threads_basic`, `threads_read_replies`, `threads_manage_insights`, `threads_keyword_search` and `threads_profile_discovery`.
3. Copy `.env.example` to `.env` and fill in the values, or set them in your MCP client's config. Keep `.env` out of version control.
4. Build the server (Node.js 20.12 or later):

   ```bash
   npm install
   npm run build
   ```

5. Add it to your MCP client:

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
| `THREADS_APP_ID`, `THREADS_APP_SECRET` | No | Not used by the server yet |
| `THREADS_API_BASE` | No | Default `https://graph.threads.net/v1.0`. Only `graph.threads.net` and `graph.threads.com` are accepted |
| `THREADS_TOKEN_FILE` | No | Where a refreshed token is stored. Default `~/.threads-mcp-server/token.json` |
| `THREADS_SEARCH_SCOPE` | No | `own` (default) or `public`. Set it to `public` once Meta has approved your app for keyword search. It only changes how results are described, not what Threads returns |
| `THREADS_QUOTA_FILE` | No | Where searches are counted. Default `~/.threads-mcp-server/search-quota.log`. The limit is per Threads user, so use one file per account |

On startup and once a day the server checks the token. If it is more than 24 hours old and expires within 7 days, the server refreshes it and stores the new one **in plain text** in the token file, so keep that file private. A stored token is ignored once you change `THREADS_ACCESS_TOKEN`. An expired token cannot be refreshed: create a new one.

Tokens and the app secret are never logged or included in tool output.

Detailed setup and example prompts will be added as the tools are built.

## Documentation

- [docs/threads-api.md](docs/threads-api.md): what the Threads API allows, its limits, and what is still unverified.
- [docs/design.md](docs/design.md): tool list and design decisions.
- [docs/app-review](docs/app-review/README.md): drafts for the App Review submission.

## License

[MIT](LICENSE)
