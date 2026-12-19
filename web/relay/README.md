# BLAST relay

A small program between the Synapse page and NCBI's BLAST service. It forwards requests to
`https://blast.ncbi.nlm.nih.gov/Blast.cgi` only, adds the project's `TOOL` and `EMAIL` (which NCBI asks of every
client), and keeps NCBI's usage limits for all users together:

- one submission (`CMD=Put`) per 10 seconds overall,
- one status request per minute for each request ID (RID); a terminal status (READY, FAILED, UNKNOWN) seen within the
  last hour is answered from the relay's cache instead, without contacting NCBI,
- a result fetch (`FORMAT_TYPE`, not `SearchInfo`) only after a status poll saw READY for that RID, and then at most 3
  per RID and hour; before READY it counts as a status request (NCBI answers it with the WAITING page anyway),
- at most 30 requests per minute from one client address.

A GET carries its query in the URL, so it is bounded by the platform's URL limit, not by the 100 kB body limit.

A request over a limit gets `429` with a `Retry-After` header (seconds). Requests from other origins get `403`, other
paths `404`, other methods `405`, a `CMD` other than `Put`/`Get` `400`, bodies over 100 kB `413`.

## What the relay stores and logs

- Stored (the keys of `src/gate.ts`; entries expire when the next request after their lifetime cleans up, at most once a minute):
  - `submission`: the time of the last submission overall; replaced by the next one, never removed.
  - `ip:<tag>`: the times of one client's requests of the last minute; `<tag>` is the first 8 bytes of the SHA-256 of
    the address (pseudonymised, not anonymous); removed a minute after the last request.
  - `status:<RID>`: the time of the last status request forwarded for that request ID; removed after a minute.
  - `result:<RID>`: the times (at most 3) of result downloads for that request ID; removed after an hour.
  - `done:<RID>`: the final status (READY, FAILED or UNKNOWN) seen for that request ID and when; removed after an hour.
  - `pruned`: the time of the last clean-up.
- Never stored or logged: the sequence, any request or response body, the query string. The relay's own log hook
  receives one line per request: method, path and status code, e.g. `POST /Blast.cgi 200` (no query string, address or body); the Node dev server prints it, the Worker passes none, and
  `wrangler.toml` turns Cloudflare's persisted logs and invocation logs off (`[observability]`). If you switch logging
  on later, keep it free of bodies and query strings. The settings follow Cloudflare's documented wrangler options;
  they were not verified by a deploy.

## Development

From `web/`: `npm run relay:dev -- <port> <NCBI Blast.cgi URL>` starts the Node server with the in-memory gate
(`RELAY_EMAIL` in the environment sets `EMAIL`). `npm run test:relay` runs the tests; they use a local stand-in for NCBI.

## Deploy (owner)

1. Create a Cloudflare account (the free plan is enough).
2. In `web/relay`: `npx wrangler login`.
3. `ALLOWED_ORIGINS` in `wrangler.toml` is already `https://synapse-gen.com`; nothing to change. (The relay also accepts
   `http://localhost:<port>` and `http://127.0.0.1:<port>`, for development.)
4. `npx wrangler secret put EMAIL` and enter the project's contact e-mail (it is never written to a file).
5. `npx wrangler deploy`. Wrangler prints the Worker's URL.
6. Put that URL, ending in `/Blast.cgi`, into `PUBLIC_BLAST_RELAY_URL` for the site build.

The free plan has daily request and Durable Object limits; read the current numbers at
https://developers.cloudflare.com/workers/platform/limits/ and https://developers.cloudflare.com/durable-objects/platform/pricing/
when you deploy, as they change. BLAST use by a small tool stays far below them.
