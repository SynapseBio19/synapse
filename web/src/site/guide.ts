// SPDX-License-Identifier: AGPL-3.0-or-later
// docs/USER_GUIDE.md as HTML for the /docs/ page, rendered when the site is built. The markdown processor and its
// defaults are Astro's (the app's Help page uses the same ones), so the heading ids are the ones the app gives.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createMarkdownProcessor } from "@astrojs/markdown-remark";
import { repositoryUrl } from "../app/modules/help/guideLinks";

export interface GuideHeading {
  depth: number;
  slug: string;
  text: string;
}

export interface RenderedGuide {
  html: string;
  headings: GuideHeading[];
}

interface HastNode {
  type: string;
  tagName?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
}

const element = (tagName: string, properties: Record<string, unknown>, children: HastNode[]): HastNode => ({ type: "element", tagName, properties, children });

const textOf = (node: HastNode): string => (node as HastNode & { value?: string }).value ?? (node.children ?? []).map(textOf).join("");

/**
 * Rewrites the links, drops the guide's own title (the page has its own h1), and puts the boxes that can scroll sideways
 * (code blocks, tables) where the keyboard can reach them. A table's box is named after the heading it stands under.
 */
function rehypeGuide() {
  return (tree: HastNode) => {
    let heading = "the guide";
    const used = new Map<string, number>();
    const visit = (node: HastNode): void => {
      const children = node.children;
      if (!children) return;
      for (let i = 0; i < children.length; i += 1) {
        const child = children[i]!;
        if (child.type !== "element") continue;
        if (child.tagName === "h1") {
          children.splice(i, 1);
          i -= 1;
          continue;
        }
        if (child.tagName === "h2" || child.tagName === "h3") heading = textOf(child).trim();
        visit(child);
        if (child.tagName === "a" && typeof child.properties?.href === "string") {
          const href = child.properties.href;
          const url = repositoryUrl(href);
          if (url !== null) child.properties.href = url;
          if (!href.startsWith("#")) child.properties.rel = "noopener";
        } else if (child.tagName === "pre") {
          child.properties = { ...child.properties, tabIndex: 0 };
        } else if (child.tagName === "table") {
          const count = (used.get(heading) ?? 0) + 1;
          used.set(heading, count);
          const label = `Table: ${heading}${count > 1 ? ` (${count})` : ""}`;
          children[i] = element("div", { className: ["table-scroll"], role: "group", ariaLabel: label, tabIndex: 0 }, [child]);
        }
      }
    };
    visit(tree);
  };
}

/**
 * The guide's html without its own "Contents" section (the heading, its list and the rule before the first section): the
 * page has a contents list of its own. The app's Help keeps that section in the text and leaves it out of its navigation only.
 */
export function withoutContents(html: string): string {
  const start = html.indexOf('<h2 id="contents">');
  if (start < 0) return html;
  const end = html.indexOf("<h2 ", start + 1);
  return html.slice(0, start) + html.slice(end);
}

let cached: Promise<RenderedGuide> | undefined;

/** The user guide as HTML, and its headings with the ids they carry in the HTML. */
export function renderGuide(): Promise<RenderedGuide> {
  cached ??= (async () => {
    // The build and the tests run with web/ as the working directory.
    const path = resolve(process.cwd(), "../docs/USER_GUIDE.md");
    const processor = await createMarkdownProcessor({ syntaxHighlight: false, rehypePlugins: [rehypeGuide] });
    const { code, metadata } = await processor.render(readFileSync(path, "utf-8"));
    // Every h2 and h3 is a link to itself, so a section can be linked from anywhere.
    const html = code.replace(
      /(<h([2-3]) id="([^"]+)">)([\s\S]*?)(<\/h\2>)/g,
      (_whole, open: string, _level: string, id: string, inner: string, close: string) => `${open}<a class="heading-link" href="#${id}">${inner}</a>${close}`,
    );
    const headings: GuideHeading[] = metadata.headings.map((heading) => ({ depth: heading.depth, slug: heading.slug, text: heading.text }));
    return { html, headings };
  })();
  return cached;
}
