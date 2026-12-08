// SPDX-License-Identifier: AGPL-3.0-or-later
// Where network requests of the engine go: build-time configuration, read by both workers.

/** NCBI's BLAST URL, the one the engine's BLAST client calls; the page never sends to it directly. */
export const NCBI_BLAST_URL = "https://blast.ncbi.nlm.nih.gov/Blast.cgi";

type Env = Record<string, unknown>;

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** The relay entry of the map: NCBI's BLAST URL to the relay URL, or nothing when none is configured. */
function relayEndpoints(relay: unknown): Record<string, string> {
  const url = text(relay);
  return url ? { [NCBI_BLAST_URL]: url } : {};
}

/** Parses a test map (a JSON object of strings); anything else, or malformed text, gives an empty map. */
function parseTestEndpoints(raw: unknown): Record<string, string> {
  const map: Record<string, string> = {};
  try {
    const parsed: unknown = JSON.parse(text(raw) || "{}");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      for (const [from, to] of Object.entries(parsed)) if (typeof to === "string") map[from] = to;
    }
  } catch {
    // A malformed test map is ignored.
  }
  return map;
}

/**
 * The endpoint map for the transport, computed from an explicit environment (unit tests; the application itself
 * calls `networkEndpoints`). `PUBLIC_BLAST_RELAY_URL` maps NCBI's BLAST URL to the relay.
 * `PUBLIC_SYNAPSE_TEST_ENDPOINTS` is honoured only when `PUBLIC_SYNAPSE_TEST_BUILD=1`.
 */
export function endpointsFrom(env: Env): Record<string, string> {
  const map = relayEndpoints(env.PUBLIC_BLAST_RELAY_URL);
  if (text(env.PUBLIC_SYNAPSE_TEST_BUILD) === "1") Object.assign(map, parseTestEndpoints(env.PUBLIC_SYNAPSE_TEST_ENDPOINTS));
  return map;
}

/**
 * The map of this build. Each variable is read as a static `import.meta.env.PUBLIC_...` access, which Vite replaces
 * at build time: in a production build the test condition is a constant that is false, so the test map and its
 * handling are dropped from the bundle (tests/build/productionBuild.test.ts checks the build output).
 */
// The static `import.meta.env.PUBLIC_...` accesses below are deliberate: Vite replaces them at build time.
export function networkEndpoints(): Record<string, string> {
  const map = relayEndpoints(import.meta.env.PUBLIC_BLAST_RELAY_URL);
  if (import.meta.env.PUBLIC_SYNAPSE_TEST_BUILD === "1") Object.assign(map, parseTestEndpoints(import.meta.env.PUBLIC_SYNAPSE_TEST_ENDPOINTS));
  return map;
}
