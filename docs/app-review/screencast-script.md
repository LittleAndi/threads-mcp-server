# Screencast script

> **Draft.** Nothing has been recorded or submitted. Read the
> [gaps](#what-this-recording-cannot-show) first: some of what Meta asks for
> does not exist in this server.

Requested: `threads_keyword_search`, `threads_profile_discovery` and advanced
access to `threads_basic`. Requirements are from Meta's
[permissions reference](https://developers.facebook.com/documentation/development/permissions),
[submission guide](https://developers.facebook.com/documentation/resp-plat-initiatives/appreview/tutorial) and
[screen recordings page](https://developers.facebook.com/docs/app-review/submission-guide/screen-recordings).

## Before recording

- [ ] Make one successful call per requested permission within 30 days before
      submitting, with the app or the Graph API Explorer. Check that the dashboard shows
      it as completed: the tool showed 0 calls for `threads_keyword_search` after live searches.
- [ ] Record in 1080p or better. Meta also asks for a monitor width of 1440 or
      less. Use a large cursor, English UI and no audio. Use captions.
- [ ] Record only the window with the MCP client, and a clean browser window for
      scene 1 and the Threads permalinks. A token flow in the App Dashboard can show
      the app ID and the token: do not film that part.
- [ ] Never show the access token, authorization code, app secret, `.env`, the token
      file, app or business IDs, or email addresses. The login URL and redirect in scene 1 carry the app
      ID and the code, so hide or blur the address bar. Pause the recording while pasting a token and
      check the finished video frame by frame.
- [ ] Set `THREADS_SEARCH_SCOPE=own`. Leave it there until approval.
- [ ] Set up [MCP CLIENT] with the server. Pick a [KEYWORD] that one of your
      own posts contains, since search only returns own posts before approval.

One recording can cover all three permissions, or record each part on its own with scenes 1 and 2.

## Scenes

| # | Permission | On screen | Caption |
|---|---|---|---|
| 1 | All | The logged-out state, then logging in to Threads to authorise [APP NAME] and the list of permissions the user grants. Show the flow you really use. | "The user authorises [APP NAME] and grants read permissions. The app requests no publishing permission." |
| 2 | All | [MCP CLIENT] with the server connected and its list of tools. | "The server runs on the user's computer and uses the user's token. The token is not shown." |
| 3 | `threads_basic` | Ask: "List my latest Threads posts." `get_my_posts` runs. | "The app retrieves the user's own posts." |
| 4 | `threads_basic` | Ask for details of one post, with an image or video if there is one. `get_post` runs. Open its permalink in Threads. | "Text, media and link of one post, for the user who asked." |
| 4b | advanced `threads_basic` | Only if you request advanced access: ask for a post of a Threads tester by its numeric ID. `get_post` takes no links. Get the ID with the tester's own token in the Graph API Explorer, off camera. | "A post by a tester of the app. Before approval other people's public posts are not available. With approval the same request returns them." |
| 5 | `threads_keyword_search` | Ask: "Search Threads for [KEYWORD]." `search_posts` runs. Show `meta.scope`. Open a result's permalink in Threads. | "Search by keyword. Before approval Threads returns only the user's own posts. With approval the same request returns public posts." |
| 6 | `threads_profile_discovery` | Ask: "Show the profile @threads." `get_profile` runs. | "Public profile by exact username. Before approval only some official Meta accounts work." |
| 7 | `threads_profile_discovery` | Ask: "List their latest posts." `get_profile_posts` runs. Open a permalink. | "Public posts of that profile." |
| 8 | All | The tool list again. | "The app is read-only and has no function to create posts." |

## What this recording cannot show

| Meta asks for | Permissions | In this server | Owner decision |
|---|---|---|---|
| Threads OAuth login on the app's own platform, and the full flow of linking an account | All three | No. The token comes from configuration, so scene 1 shows a flow outside the server | Submit as is and explain, or build a login flow first |
| Results of the post creation, in the app and in Threads | `threads_keyword_search` | No. Read-only, and the project rules forbid publishing | State it in the submission. Do not fake it |
| Search for public content | `threads_keyword_search` | Only own posts before approval | Explain it in the caption |
| What advanced access adds | advanced `threads_basic` | A tester's post works with standard access, so scene 4b cannot show the difference | Explain it in the caption and the form |
| A business app; a consumer app is prohibited | All three | A personal, locally run tool may be seen as a consumer app | Confirm that the app qualifies before submitting |
| Permissions for every function shown | `threads_read_replies`, `threads_manage_insights` | `get_replies` and the insights tools need them. Not requested here, so people without a role on the app cannot use those tools | Request and record them too, or leave the tools for people with a role and say so in scenes 2 and 8 |
| An app that reviewers can access and test | All | Runs locally, with a user token. A reviewer needs the install steps and a token | Decide how to give access. Never put credentials in the repo |

Whether reviewers accept any of these is **(unverified)**. See
[the notes](../threads-api.md#can-an-individual-developer-get-approved).

## Use-case text for the form

Edit it so it is true for your use.

- `threads_basic`: "[APP NAME] shows the user their own posts, with text and
  media, so they can review their presence on Threads." Meta's allowed usage
  covers the user's *own* posts only, and own posts work without advanced access.
  The reason to request it is to open other people's posts, such as search hits,
  which that text does not cover. Either add: "It also opens a public post by
  another account, for example a search result the user selects, to show its
  text, media and link to that user." Or drop the request. Then the whole app stays limited to people with a role on it,
  since every call needs `threads_basic`, and `get_post` works only for own and tester posts.
- `threads_keyword_search`: "[APP NAME] lets the user find public posts on a
  keyword, so they can follow the topics and discussions that matter for
  managing their social media presence. It does not publish."
- `threads_profile_discovery`: Meta allows this for competitor analyses only.
  "[APP NAME] lets the user look up public profiles and their posts to compare
  with their own presence." Use it only if it describes what you do.

## Reviewer instructions

1. Install Node.js 20.12 or later, get the code, and run `npm install` and
   `npm run build`. Do not create a Meta app.
2. Set `THREADS_ACCESS_TOKEN` to [HOW THE REVIEWER GETS A TOKEN FOR THIS APP].
   It needs `threads_basic`, `threads_keyword_search` and `threads_profile_discovery`. Other tools need the
   permissions listed in the README.
   The account must have posts, one of them containing [KEYWORD]. With an
   account that has none, post once by hand in Threads and search for a word from it.
3. Add the server to [MCP CLIENT] with the command `node` and the argument
   `/path/to/threads-mcp-server/dist/index.js`.
4. Use the requests in scenes 3 to 7, except 4b, which needs [TESTER POST ID, if included]. Before approval, search returns only the
   token owner's posts, and scene 6 works with `threads`.
   The server publishes nothing.
