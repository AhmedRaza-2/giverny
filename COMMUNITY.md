# Community stars and feedback

Giverny stars are per-skill community votes, separate from the originating project's
GitHub repository star count. The default recommendation order has not changed.
Selecting **Community stars** ranks all matching skills by actual Giverny votes before
pagination, with the previous order as the tie-breaker. Equal positive counts share a
rank. Unvoted skills are unranked. No accounts or copy gates are introduced.

## Activation on Vercel

The feature is deliberately inactive without a real durable database. In the exact
Giverny Vercel project, create/connect a dedicated Redis database using a free plan
(where available; check the current quota before opting in). An Upstash REST
integration is compatible. It uses standard Redis sorted sets and atomic Lua scripts,
not ephemeral serverless instance memory.

Set the following **server-side Production environment variables**, then redeploy.
Never expose or commit their values.

| Variable | Purpose |
|---|---|
| `UPSTASH_REDIS_REST_URL` | Redis REST HTTPS URL |
| `UPSTASH_REDIS_REST_TOKEN` | Redis write-enabled REST token |
| `GIVERNY_COMMUNITY_SECRET` | Optional dedicated signing secret, at least 32 random characters. If omitted, the project's existing `SESSION_SECRET` is used. Keep stable across deploys. |

The aliases `GIVERNY_REDIS_REST_URL` and `GIVERNY_REDIS_REST_TOKEN` (preferred over generic
variables) or `KV_REST_API_URL` and `KV_REST_API_TOKEN` also work. A read-only token is
not sufficient. Use a dedicated database/credentials for this project, not a shared
database belonging to another site. The environment must permit writes. The indexer,
weekly GitHub workflow, original source stars, sitemap and URLs are independent of
this integration.

After deploying, GET `/api/community` in a browser. With working credentials it should
return `available: true`, `feedback: true`, and empty community scores before any real
votes. In a fresh browser try starring/un-starring a skill, reload and check a second
browser; removing the test vote leaves no fake count. If Redis is unavailable, the
regular catalog still works, the UI does not show invented vote numbers, and feedback
offers LinkedIn private messaging or a clearly public GitHub issue instead.

## Feedback inbox and optional email

Site feedback is private, text-only, rate limited, and stored in the database as a
list of the latest 500 accepted submissions:

```text
LRANGE giverny:community:v1:feedback:inbox 0 49
```

Run the read command in the owner's Redis console. Each entry contains a timestamp,
category, message and deduplication ID. There is intentionally no public feedback
list endpoint. The website tells visitors messages are stored privately. Do not
publish them or include contact details from messages in public reports.

For automatic email forwarding, additionally configure:

| Variable | Purpose |
|---|---|
| `GIVERNY_FEEDBACK_API_KEY` | Resend send-only API key (or `RESEND_API_KEY`) |
| `GIVERNY_FEEDBACK_FROM` | Sender accepted by your Resend account |
| `GIVERNY_FEEDBACK_TO` | Owner's chosen feedback recipient address |

Configure the sender and recipient according to the mail provider's verification
rules. Use a free plan if it fits expected volume. No feedback address or API key is
included in client JS, and no visitor can choose the destination. The app reports
**accepted for email delivery** only when the email provider accepts the message,
not proof of inbox delivery. If email fails, the private Redis copy is still saved.
Redeploy after setting these variables, and verify one synthetic feedback receipt
with the owner's approval before announcing direct email is live.

## Privacy and abuse

A signed, HTTP-only, same-site random browser cookie remembers a person's star
choices. Votes are toggleable and idempotent; the Redis Lua update changes membership
and score in one operation. Signed cookie plus time-limited hashed network
rate limits reduce spam and accidental duplicates, but cannot prove unique humans
or stop every coordinated attacker; clearing cookies may permit another vote within
the network limits. No raw IP, visitor email or search query is recorded by these
community endpoints. The feedback form asks visitors not to include sensitive
information; a visitor may choose to include reply details in the text. Redis
maintainer access and optional email are the only feedback destinations.

See [Upstash REST documentation](https://upstash.com/docs/redis/features/restapi)
and [Resend API documentation](https://resend.com/docs/api-reference/emails/send-email)
for provider setup and limitations.

## Tests

`npm run test:seo`, `npm test` (Playwright + Chromium), and `npm run test:community`.
The latter starts a disposable loopback Redis and exercises the actual Lua scripts
via a local REST adapter; set `REDIS_SERVER`, `REDIS_CLI`, and optionally
`PLAYWRIGHT_CHROMIUM_EXECUTABLE` to local binaries. Nothing is submitted to production
or an external email provider.
