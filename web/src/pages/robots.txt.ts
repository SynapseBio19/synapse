// SPDX-License-Identifier: AGPL-3.0-or-later
import type { APIRoute } from "astro";
import { SITE_URL } from "../site/content/site";

export const GET: APIRoute = () =>
  new Response(`User-agent: *\nAllow: /\nDisallow: /app/engine/\n\nSitemap: ${SITE_URL}/sitemap.xml\n`, {
    headers: { "Content-Type": "text/plain" },
  });
