// SPDX-License-Identifier: AGPL-3.0-or-later
import type { APIRoute } from "astro";
import { SITE_URL } from "../site/content/site";

/** "./docs/index.astro" -> "/docs/", "./features.astro" -> "/features/", "./index.astro" -> "/". */
export function pagePaths(files: string[]): string[] {
  return files
    .map((file) => file.replace(/^\.\//, "").replace(/\.astro$/, "").replace(/(^|\/)index$/, ""))
    .filter((route) => route !== "app" && route !== "404")
    .map((route) => (route === "" ? "/" : `/${route}/`))
    .sort();
}

export const GET: APIRoute = () => {
  const paths = pagePaths(Object.keys(import.meta.glob("./**/*.astro")));
  const urls = paths.map((path) => `  <url><loc>${SITE_URL}${path}</loc></url>`).join("\n");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
  return new Response(xml, { headers: { "Content-Type": "application/xml" } });
};
