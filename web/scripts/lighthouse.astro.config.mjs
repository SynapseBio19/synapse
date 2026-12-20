// SPDX-License-Identifier: AGPL-3.0-or-later
// The site's own Astro configuration with a separate output folder, so that the Lighthouse run builds and serves a PRODUCTION
// site without touching dist/ (which a running preview server or a test build may be using).
import base from "../astro.config.mjs";

export default { ...base, outDir: ".lighthouse/site" };
