// SPDX-License-Identifier: AGPL-3.0-or-later
// Links in docs/USER_GUIDE.md are relative to docs/; in the app they point at the repository on GitHub.
const REPOSITORY = "https://github.com/SynapseBio19/synapse/blob/main/";

/** The repository URL of a link relative to docs/, or null for an in-page anchor or an absolute link. */
export function repositoryUrl(href: string): string | null {
  if (href.startsWith("#") || /^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith("//")) return null;
  const resolved = new URL(href, "https://repository.invalid/docs/");
  return REPOSITORY + resolved.pathname.slice(1) + resolved.hash;
}

/** Rewrites the file links of the rendered guide; anchors stay as they are. */
export function prepareGuide(root: ParentNode): void {
  for (const link of root.querySelectorAll("a[href]")) {
    const url = repositoryUrl(link.getAttribute("href") ?? "");
    if (url === null) continue;
    link.setAttribute("href", url);
    link.setAttribute("target", "_blank");
    link.setAttribute("rel", "noopener");
  }
}
