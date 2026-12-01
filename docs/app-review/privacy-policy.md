# Privacy policy for [APP NAME]

> **Draft, not published.** Replace every [PLACEHOLDER], check the text against
> the version of the code you submit, and remove this note before publishing.
> This is not legal advice.

Effective date: [DATE]

## Who this covers

[APP NAME] is a Meta app operated by [OPERATOR NAME] ("I"), [COUNTRY]. It
is used through threads-mcp-server, an open-source program that you run on
your own computer. It reads data from the Threads API and returns it to the
MCP client you use, such as an AI assistant.

This policy covers use of [APP NAME]. If you run threads-mcp-server with your
own Meta app, you are responsible for that app and its policy.

## What data is processed

- **Access token.** The program reads the Threads access token you put in its
  configuration and uses it for requests to the Threads API.
- **Your Threads content and statistics.** Your posts, the replies to them, and the metrics for your posts and account.
- **Public Threads data.** Posts, profiles and metrics of other people,
  within the access Meta has given the app. This includes usernames, display
  names, profile picture links, biographies, verified status, follower and other counts, post text,
  media links and permalinks.
- **Token details.** The token check returns your Threads user ID, the granted
  permissions and the token's dates.
- **What you ask for.** Search terms, usernames, post IDs and filters. They
  go to the Threads API as part of the request.

I have no server that receives any of this, and the program has no analytics
or telemetry. Meta processes the requests, and its App Dashboard shows me
usage figures for the app. Meta's handling is described in Meta's own privacy policy.

## Why

To answer the requests you make in your MCP client, and to keep the access
token valid. At startup and once a day the program sends the token to Meta to check it,
without a request from you. If the token is close to expiry, it asks Meta for a
new one. The program only reads Threads content. It does not publish, reply, delete, hide or repost, and
it does not sell data, use it for advertising or build profiles of people.

## Where the data goes

- **Meta.** Requests and the access token go to the Threads API, including the
  automatic token check and refresh.
- **Your MCP client.** The results go to the client you connected. The client
  may send them to an AI model provider. You choose the client, so read its
  privacy policy before you use it.
- Nobody else.

## What is stored, and where

The program writes two files on the computer it runs on:

- A token file with the refreshed access token **in plain text** and a SHA-256 fingerprint
  of the token it came from. It is written only when a token has been refreshed. Default
  location: `~/.threads-mcp-server/token.json`.
- A search log with the time of each search that returned results. It has no
  search terms and no results. Default location:
  `~/.threads-mcp-server/search-quota.log`.

Your configuration, such as a `.env` file, holds the token you entered, and
possibly an app ID and app secret. The program reads the secret only to keep it out of output, and
sends neither anywhere. The
program keeps the token in memory while it runs. If writing the token file is
interrupted, a `token.json.<random>.tmp` file with the token can remain next to it. The
program does not save posts, profiles or metrics. Your MCP client may keep
a history of them. The files stay until you delete them. The access token
expires if it is not refreshed. I have no access to what is on other people's computers. If I use the program
myself, my own files and client history can hold data that I have read.

## Deleting your data

1. Stop the program first: close every MCP client that runs it. Otherwise it keeps the
   token in memory and can write the files again.
2. Delete the token file, any `.tmp` files next to it and the search log. Remove
   the token, and any app secret, from your configuration. If you changed their location, look in `THREADS_TOKEN_FILE`
   and `THREADS_QUOTA_FILE`. Relative paths are relative to the program's folder.
3. Remove the app's access in Threads: [CHECK THE CURRENT PATH. Invites are
   accepted under Account settings > Website permissions.]
   Deleting the files alone does not revoke the token.
4. Delete the conversations in your MCP client, using its own settings.

You can also ask me to delete your data at [CONTACT METHOD]. This is open to
everyone, including people who do not use the program but whose public posts
were read with it. I will answer within [NUMBER] days and delete
what I hold. I do not have access to files on other people's computers, so
I cannot delete those for you. To remove a post itself, delete it in Threads.

## Your rights

Depending on where you live, you may have rights of access, correction,
deletion, restriction or objection, and the right to complain to a data
protection authority. Contact me at [CONTACT METHOD]. [IF THE GDPR
APPLIES: legal basis, and the supervisory authority.]

## Changes

I will post changes on this page and update the effective date.

## Contact

[OPERATOR NAME], [CONTACT METHOD]
