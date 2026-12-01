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
      submitting, with the app or the Graph API Explorer.
- [ ] Record in 1080p or better. Meta also asks for a monitor width of 1440 or
      less. Use a large cursor, English UI and no audio. Use captions.
- [ ] Record only the window with the MCP client.
- [ ] Never show the access token, app secret, `.env`, the token file, app or
      business IDs, or email addresses. Pause the recording while pasting a token and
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
| An app that reviewers can access and test | All | Runs locally, with a user token. A reviewer needs the install steps and a token | Decide how to give access. Never put credentials in the repo |

Whether reviewers accept any of these is **(unverified)**. See
[the notes](../threads-api.md#can-an-individual-developer-get-approved).

## Use-case text for the form

Edit it so it is true for your use.

- `threads_basic`: "[APP NAME] shows the user their own posts, with text and
  media, so they can review their presence on Threads." Meta's allowed usage
  covers the user's *own* posts only. Reading other people's posts with
  `get_post` is not covered by it as written. If you request it for that, say so.
- `threads_keyword_search`: "[APP NAME] lets the user find public posts on a
  keyword, so they can follow the topics and discussions that matter for
  managing their social media presence. It does not publish."
- `threads_profile_discovery`: Meta allows this for competitor analyses only.
  "[APP NAME] lets the user look up public profiles and their posts to compare
  with their own presence." Use it only if it describes what you do.

## Reviewer instructions

1. Install Node.js 20.12 or later, then build the server as described in the
   [README](../../README.md#setup).
2. Set `THREADS_ACCESS_TOKEN` to [HOW THE REVIEWER GETS A TOKEN].
3. Connect the server to [MCP CLIENT].
4. Use the requests in scenes 3 to 7 and expect the results described there.
   The server publishes nothing.
