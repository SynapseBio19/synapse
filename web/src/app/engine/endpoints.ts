// SPDX-License-Identifier: AGPL-3.0-or-later
// Where network requests of the engine go: build-time configuration, read by both workers.

/** NCBI's BLAST URL, the one the engine's BLAST client calls; the page never sends to it directly. */
export const NCBI_BLAST_URL = "https://blast.ncbi.nlm.nih.gov/Blast.cgi";

type Env = Record<string, unknown>;

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * The endpoint map for the transport: original URL (origin + path) to its replacement.
 * `PUBLIC_BLAST_RELAY_URL` maps NCBI's BLAST URL to the relay. `PUBLIC_SYNAPSE_TEST_ENDPOINTS` (a JSON object of
 * strings) is honoured only in a test build, recognized by `PUBLIC_SYNAPSE_TEST_BUILD=1` (set by the Playwright web
 * server); a production build ignores it.
 */
export function endpointsFrom(env: Env): Record<string, string> {
  const map: Record<string, string> = {};
  const relay = text(env.PUBLIC_BLAST_RELAY_URL);
  if (relay) map[NCBI_BLAST_URL] = relay;
  if (text(env.PUBLIC_SYNAPSE_TEST_BUILD) === "1") {
    try {
      const parsed: unknown = JSON.parse(text(env.PUBLIC_SYNAPSE_TEST_ENDPOINTS) || "{}");
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        for (const [from, to] of Object.entries(parsed)) if (typeof to === "string") map[from] = to;
      }
    } catch {
      // A malformed test map is ignored.
    }
  }
  return map;
}

/** True when a BLAST relay is configured; without one the BLAST bridge refuses. */
export function blastAvailable(env: Env = import.meta.env): boolean {
  return text(env.PUBLIC_BLAST_RELAY_URL) !== "";
}

export function networkEndpoints(): Record<string, string> {
  return endpointsFrom(import.meta.env);
}

/** True in a test build (the e2e hook of the network worker exists only there). */
export function isTestBuild(env: Env = import.meta.env): boolean {
  return text(env.PUBLIC_SYNAPSE_TEST_BUILD) === "1";
}
