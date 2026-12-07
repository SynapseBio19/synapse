# BLAST relay

A small program between the Synapse page and NCBI's BLAST service. It forwards requests to
`https://blast.ncbi.nlm.nih.gov/Blast.cgi` only, adds the project's `TOOL` and `EMAIL` (which NCBI asks of every
client), and keeps NCBI's usage limits for all users together:

- one submission (`CMD=Put`) per 10 seconds overall,
- one status request per minute for each request ID (RID); a terminal status (READY, FAILED, UNKNOWN) seen within the
  last hour is answered from the relay's cache instead, without contacting NCBI,
- at most 30 requests per minute from one client address.

A request over a limit gets `429` with a `Retry-After` header (seconds). Requests from other origins get `403`, other
paths `404`, other methods `405`, a `CMD` other than `Put`/`Get` `400`, bodies over 100 kB `413`.

## What the relay stores and logs

- Stored: rate-limit timestamps (last submission; last status request per RID; per-client request times, keyed by a
  short one-way hash of the address and dropped after a minute) and terminal statuses by RID (dropped after an hour).
- Never stored or logged: the sequence, any request or response body, the query string. The log has one line per
  request: method, path, status code.

## Development

From `web/`: `npm run relay:dev -- <port> <NCBI Blast.cgi URL>` starts the Node server with the in-memory gate
(`RELAY_EMAIL` in the environment sets `EMAIL`). `npm run test:relay` runs the tests; they use a local stand-in for NCBI.

## Deploy (owner)

1. Create a Cloudflare account (the free plan is enough).
2. In `web/relay`: `npx wrangler login`.
3. Edit `ALLOWED_ORIGINS` in `wrangler.toml` to the site's origin.
4. `npx wrangler secret put EMAIL` and enter the project's contact e-mail (it is never written to a file).
5. `npx wrangler deploy`. Wrangler prints the Worker's URL.
6. Put that URL, ending in `/Blast.cgi`, into `PUBLIC_BLAST_RELAY_URL` for the site build.

The free plan has daily request and Durable Object limits; read the current numbers at
https://developers.cloudflare.com/workers/platform/limits/ and https://developers.cloudflare.com/durable-objects/platform/pricing/
when you deploy, as they change. BLAST use by a small tool stays far below them.
