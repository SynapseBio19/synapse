// SPDX-License-Identifier: AGPL-3.0-or-later
// Pure checks used by site.test.ts (and by later tasks' checks). They take text, so small inputs can prove they can fail.

export const attr = (tag: string, name: string): string | undefined => new RegExp(`\\s${name}\\s*=\\s*"([^"]*)"`, "i").exec(tag)?.[1];
export const tags = (html: string, name: string): string[] => html.match(new RegExp(`<${name}\\b[^>]*>`, "gi")) ?? [];

const EXTERNAL = /^\s*(https?:)?\/\//i;
const isExternal = (ref: string): boolean => EXTERNAL.test(ref);

/** External targets of `url(...)` and `@import` in CSS text (a stylesheet, a <style> body or a style attribute). */
export function externalCssLoads(css: string): string[] {
  const found: string[] = [];
  for (const m of css.matchAll(/url\(\s*(['"]?)([^'")]*)\1\s*\)/gi)) if (isExternal(m[2]!)) found.push(`url(${m[2]})`);
  for (const m of css.matchAll(/@import\s+(?:url\(\s*)?(['"]?)([^'")\s;]*)\1/gi)) if (isExternal(m[2]!)) found.push(`@import ${m[2]}`);
  return found;
}

const RESOURCE_TAGS = ["script", "link", "img", "iframe", "source", "video", "audio", "track", "embed", "object", "input", "frame", "image", "use"];

/**
 * Every way a page can load something from another origin: src, srcset, poster, object data, form action, meta refresh,
 * and url()/@import in <style> and style attributes. Plain `<a href>` links, `<link rel=canonical>` and og:url are allowed.
 */
export function externalLoads(html: string): string[] {
  const found: string[] = [];
  for (const name of RESOURCE_TAGS) {
    for (const tag of tags(html, name)) {
      const rel = attr(tag, "rel")?.toLowerCase();
      for (const key of ["src", "poster", "data", "href", "xlink:href"]) {
        const ref = attr(tag, key);
        if (ref === undefined || (name === "link" && key === "href" && rel === "canonical")) continue;
        if (name === "link" && key === "href" && rel === "alternate" && !attr(tag, "type")?.match(/css|javascript/i)) {
          // An alternate link is a navigation hint, not a load.
          continue;
        }
        if (isExternal(ref)) found.push(`<${name} ${key}="${ref}">`);
      }
      for (const key of ["srcset", "imagesrcset"]) {
        for (const candidate of (attr(tag, key) ?? "").split(",")) {
          const ref = candidate.trim().split(/\s+/)[0];
          if (ref && isExternal(ref)) found.push(`<${name} ${key}="${ref}">`);
        }
      }
    }
  }
  for (const tag of tags(html, "form")) {
    const action = attr(tag, "action");
    if (action !== undefined && isExternal(action)) found.push(`<form action="${action}">`);
  }
  for (const tag of tags(html, "meta")) {
    if (attr(tag, "http-equiv")?.toLowerCase() === "refresh") {
      const url = /url\s*=\s*['"]?([^'";]+)/i.exec(attr(tag, "content") ?? "")?.[1];
      if (url && isExternal(url)) found.push(`<meta refresh ${url}>`);
    }
  }
  for (const m of html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) found.push(...externalCssLoads(m[1]!));
  for (const m of html.matchAll(/\sstyle\s*=\s*"([^"]*)"/gi)) found.push(...externalCssLoads(m[1]!));
  return found;
}

/** Local stylesheet files a page links to ("/_astro/x.css"). */
export function stylesheetPaths(html: string): string[] {
  return tags(html, "link")
    .filter((tag) => attr(tag, "rel")?.toLowerCase() === "stylesheet")
    .map((tag) => attr(tag, "href"))
    .filter((href): href is string => href !== undefined && href.startsWith("/") && !href.startsWith("//"));
}

export interface LinkEnv {
  /** Every content page by path relative to the output ("features/index.html"). */
  pages: Map<string, string>;
  /** Does this file exist in the output (path relative to the output folder)? */
  exists: (relativePath: string) => boolean;
}

/**
 * Problems with the internal links and sources of the content pages: relative hrefs, targets that are no file of the
 * build, and fragments that are no id on the target page. The app's own pages (app/...) are out of scope as targets of
 * fragments (the app's `#module` links are state, not anchors).
 */
export function linkProblems(env: LinkEnv): string[] {
  const problems: string[] = [];
  for (const [path, html] of env.pages) {
    if (path.startsWith("app/")) continue;
    for (const name of ["a", "link", "script", "img"]) {
      for (const tag of tags(html, name)) {
        for (const key of ["href", "src"]) {
          const ref = attr(tag, key);
          if (ref === undefined || ref === "") continue;
          if (/^[a-z][a-z0-9+.-]*:/i.test(ref) || ref.startsWith("//")) continue; // other origins and mailto: are not internal
          if (!ref.startsWith("/") && !ref.startsWith("#")) {
            problems.push(`${path}: relative ${key} "${ref}" (use an absolute path)`);
            continue;
          }
          const [beforeHash, fragment] = ref.split("#") as [string, string | undefined];
          const target = decodeURIComponent(beforeHash.split("?")[0]!).replace(/^\//, "");
          let file: string | undefined;
          if (beforeHash === "") file = path;
          else {
            const candidates = [target];
            if (target === "" || target.endsWith("/") || !/\.[a-z0-9]+$/i.test(target)) candidates.push(`${target.replace(/\/?$/, "/")}index.html`.replace(/^\//, ""));
            file = candidates.find((candidate) => env.exists(candidate));
          }
          if (file === undefined || !env.exists(file)) {
            problems.push(`${path}: ${ref} does not resolve`);
            continue;
          }
          if (fragment && !file.startsWith("app/")) {
            const targetHtml = env.pages.get(file);
            if (targetHtml !== undefined && !new RegExp(`\\sid\\s*=\\s*"${fragment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`).test(targetHtml)) {
              problems.push(`${path}: ${ref} has no element with id "${fragment}" on ${file}`);
            }
          }
        }
      }
    }
  }
  return problems;
}

// ---------------------------------------------------------------------------------------------------------------------
// Claims against their sources

export const normalizeSpace = (text: string): string => text.replace(/\s+/g, " ").trim();

/** Numbers as written ("4,250", "0.0032", "69"), never a part of a longer number. */
const numbersIn = (text: string): string[] => text.match(/(?<![\d.,])\d+(?:,\d{3})*(?:\.\d+)?(?![\d])/g) ?? [];

/** Problems with a quote: too short to be a sentence, or not (whitespace-normalized) in the source text. */
function quoteProblems(what: string, quote: string, sourceText: string): string[] {
  const text = normalizeSpace(quote);
  if (text.length < 15) return [`${what}: quote "${text}" is too short to be a sentence of the source`];
  return normalizeSpace(sourceText).includes(text) ? [] : [`${what}: quote not found in the source: "${text}"`];
}

export interface ClaimLike {
  value: string;
  source: string;
  quote: string;
  caveat?: { text: string; source: string; quote: string; extraQuotes?: string[] };
}

/**
 * Problems with one claim of validation.ts. `read` returns the text of a source file by its name. Checked: an empty value
 * or quote, a value without a number, a quote that is no sentence of its source, numbers of the value that are not in
 * the quote; and the caveat: it exists, its text and quote are not empty or too short, its quote is in its source, and
 * every number of its text is in the caveat's quote or in the claim's quote.
 */
export function claimProblems(claim: ClaimLike, read: (source: string) => string): string[] {
  const problems: string[] = [];
  const valueNumbers = numbersIn(claim.value);
  if (valueNumbers.length === 0) problems.push(`value "${claim.value}" has no number`);
  problems.push(...quoteProblems("claim", claim.quote, read(claim.source)));
  const quoteNumbers = new Set(numbersIn(normalizeSpace(claim.quote)));
  for (const number of valueNumbers) if (!quoteNumbers.has(number)) problems.push(`the number ${number} of the value is not in the quote`);

  const caveat = claim.caveat;
  if (!caveat) return [...problems, "caveat is missing"];
  const text = normalizeSpace(caveat.text);
  if (text.length < 40) problems.push(`caveat text "${text}" is too short`);
  if (text.length > 450) problems.push("caveat text is longer than 450 characters (one or two plain sentences)");
  problems.push(...quoteProblems("caveat", caveat.quote, read(caveat.source)));
  const extra = caveat.extraQuotes ?? [];
  for (const quote of extra) problems.push(...quoteProblems("caveat", quote, read(caveat.source)));
  const supported = new Set([...numbersIn(normalizeSpace(caveat.quote)), ...extra.flatMap((q) => numbersIn(normalizeSpace(q))), ...quoteNumbers]);
  for (const number of numbersIn(text)) if (!supported.has(number)) problems.push(`the number ${number} of the caveat text is in neither quote`);
  return problems;
}

// ---------------------------------------------------------------------------------------------------------------------
// Copy rules (design §2, plan 5 Global Constraints). Each takes a page's HTML and returns its problems. The rendered user
// guide (/docs/) says what is NOT validated and describes every module, so Task 4 decides how these apply to it; the
// whole-site test leaves that page out of all of them.

const NAMED_ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", hyphen: "-", shy: "\u00ad" };
const decodeEntities = (text: string): string =>
  text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] === "#") return String.fromCodePoint(name[1]!.toLowerCase() === "x" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10));
    return NAMED_ENTITIES[name.toLowerCase()] ?? whole;
  });

const TEXT_ATTRIBUTES = ["content", "alt", "title", "aria-label", "placeholder"];

const INLINE = /^(a|abbr|b|bdi|bdo|cite|code|data|del|dfn|em|i|ins|kbd|mark|q|s|samp|small|span|strong|sub|sup|time|u|var|wbr)$/i;

/**
 * Everything a reader or a search engine could read on the page, as one line: the text of the elements (without style
 * and script bodies other than JSON-LD) and the text attributes (meta content, alt, title, aria-label), entities decoded.
 * With `joinInline`, inline tags (b, em, span, a, ...) leave no gap, so a word split by them ("intel<b>ligent</b>") is whole.
 */
export function pageText(html: string, options: { joinInline?: boolean } = {}): string {
  const withoutCode = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<script\b(?![^>]*application\/ld\+json)[\s\S]*?<\/script>/gi, " ");
  const text = withoutCode.replace(/<(\/?)([a-zA-Z][\w:-]*)[^>]*>/g, (tag, _close: string, name: string) => {
    if (options.joinInline && INLINE.test(name)) return "";
    return " " + TEXT_ATTRIBUTES.map((key) => attr(tag, key) ?? "").join(" ") + " ";
  });
  return normalizeSpace(decodeEntities(text).replace(/\u00ad/g, ""));
}

/**
 * "AI-powered", "intelligent", "experimentally validated" and "global databases" appear nowhere, except that the sentence
 * NOT_VALIDATED may appear (it is the one place where "validated" is allowed to follow "experimentally").
 */
export function bannedWordProblems(html: string, notValidated: string): string[] {
  const sentence = normalizeSpace(notValidated);
  const texts = [pageText(html), pageText(html, { joinInline: true })].map((text) => text.split(sentence).join(" "));
  const rules: [string, RegExp][] = [
    ["AI-powered", /\bAI[\s\-\u2010-\u2015]*powered/i],
    ["intelligent", /intelligent/i],
    ["experimentally validated", /experimentally[\s\-\u2010-\u2015]+validated/i],
    ["global databases", /global\s+databases/i],
  ];
  const problems: string[] = [];
  for (const [name, pattern] of rules) {
    for (const text of texts) {
      const hit = pattern.exec(text);
      if (hit) {
        problems.push(`"${name}" appears: "…${text.slice(Math.max(0, hit.index - 30), hit.index + hit[0].length + 30)}…"`);
        break;
      }
    }
  }
  return problems;
}

interface El {
  name: string;
  start: number;
  end: number;
  open: string;
}

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);

/** The elements of a page with their extent in the HTML text (a forgiving stack parser; comments, style and script bodies are skipped). */
export function elementsOf(html: string): El[] {
  const blank = (match: string): string => " ".repeat(match.length);
  const clean = html.replace(/<!--[\s\S]*?-->/g, blank).replace(/(<(style|script)\b[^>]*>)([\s\S]*?)(<\/\2>)/gi, (_m, open: string, _n, body: string, close: string) => open + blank(body) + close);
  const done: El[] = [];
  const stack: El[] = [];
  for (const m of clean.matchAll(/<(\/?)([a-zA-Z][\w:-]*)\b[^>]*?(\/?)>/g)) {
    const name = m[2]!.toLowerCase();
    if (m[1]) {
      const at = stack.map((el) => el.name).lastIndexOf(name);
      if (at < 0) continue;
      for (const el of stack.splice(at)) done.push({ ...el, end: m.index! + m[0].length });
    } else if (!VOID.has(name) && !m[3]) {
      stack.push({ name, start: m.index!, end: -1, open: m[0] });
    }
  }
  for (const el of stack) done.push({ ...el, end: html.length });
  return done;
}

const CARDS = ["article", "li", "tr", "dd", "figure"];
/** A card is one of the CARDS elements, or any element whose class contains "card" (card, tool-card, cardItem). */
const isCard = (el: El): boolean => CARDS.includes(el.name) || /\bclass\s*=\s*"[^"]*card/i.test(el.open);
const BLOCKS = ["p", "td", "th", "dt", "blockquote", "h1", "h2", "h3", "h4", "h5", "h6", "title", "figcaption"];

/**
 * Every mention of `mention` in the page, with the text of its "unit": the card around it (article, li, tr, dd, figure or an
 * element with "card" in its class), else its paragraph or heading, else its section, else the whole page; plus the elements that enclose the mention.
 */
function mentions(html: string, mention: RegExp): { text: string; unit: El | undefined; unitHtml: string; around: El[] }[] {
  const els = elementsOf(html);
  const found: { text: string; unit: El | undefined; unitHtml: string; around: El[] }[] = [];
  const flags = mention.flags.includes("g") ? mention.flags : mention.flags + "g";
  for (const m of html.matchAll(new RegExp(mention.source, flags))) {
    const at = m.index!;
    const around = els.filter((el) => el.start <= at && at < el.end).sort((a, b) => b.start - a.start || a.end - b.end);
    // Never the whole page when something nearer encloses the mention: a card, else its paragraph or heading, else its section.
    const unit = around.find(isCard) ?? around.find((el) => BLOCKS.includes(el.name)) ?? around.find((el) => el.name === "section");
    // A mention in an attribute of a void tag (meta description) is judged by that tag alone, not by the whole page.
    const tagStart = html.lastIndexOf("<", at);
    const insideTag = !unit && tagStart > html.lastIndexOf(">", at);
    const unitHtml = unit ? html.slice(unit.start, unit.end) : insideTag ? html.slice(tagStart, html.indexOf(">", at) + 1) : html;
    found.push({ text: pageText(unitHtml), unit, unitHtml, around });
  }
  return found;
}

const APP_HREF = /^\s*(https?:\/\/synapse-gen\.com)?\/app(?![\w-])/i;
const linksToApp = (tag: string): boolean => APP_HREF.test(attr(tag, "href") ?? "");

/**
 * The AI Experiment Planner is always "Coming soon" (matched case-insensitively) in its own card, list item or
 * paragraph, and is never a link to the app: not an <a href="/app…"> around the mention, and no such link inside its card.
 */
export function plannerProblems(html: string): string[] {
  const problems: string[] = [];
  for (const { text, unit, unitHtml, around } of mentions(html, /AI(?:\s|<[^>]*>)+Experiment(?:\s|<[^>]*>)+Planner/i)) {
    if (!/coming\s+soon/i.test(text)) problems.push(`the AI Experiment Planner is named without "Coming soon" in its ${unit?.name ?? "page"}: "${text.slice(0, 80)}"`);
    if (around.some((el) => el.name === "a" && linksToApp(el.open))) problems.push("the AI Experiment Planner is inside a link to the app");
    if (unit && isCard(unit) && tags(unitHtml, "a").some(linksToApp)) problems.push(`the card of the AI Experiment Planner contains a link to the app`);
  }
  return problems;
}

/**
 * CRISPR is always "Limited" where it is named (same unit as for the Planner), and, with `limits`, the unit also states
 * both limits: "No CFD score" and "no genome-wide off-target search".
 */
export function crisprProblems(html: string, options: { limits: boolean } = { limits: true }): string[] {
  const problems: string[] = [];
  for (const { text, unit } of mentions(html, /CRISPR/)) {
    const where = `its ${unit?.name ?? "page"}: "${text.slice(0, 80)}"`;
    if (!/\bLimited\b/.test(text)) problems.push(`CRISPR is named without "Limited" in ${where}`);
    if (options.limits) {
      if (!/\bno\s+CFD\s+score/i.test(text)) problems.push(`CRISPR is named without "no CFD score" in ${where}`);
      if (!/\bno\s+genome-wide\s+off-target\s+search/i.test(text)) problems.push(`CRISPR is named without "no genome-wide off-target search" in ${where}`);
    }
  }
  return problems;
}

/** Local BLAST databases are named only together with the terminal or desktop version (same unit as for the Planner). */
export function localBlastProblems(html: string): string[] {
  const problems: string[] = [];
  for (const { text, unit } of mentions(html, /local\s+(?:BLAST\+?|databases?)/i)) {
    if (!/\b(terminal|desktop)\b/i.test(text)) problems.push(`local BLAST is named without the terminal or desktop version in its ${unit?.name ?? "page"}: "${text.slice(0, 80)}"`);
  }
  return problems;
}

/**
 * The site is written in American English: "license", never "licence" (also "licences", "licenced"). Not applied to the
 * rendered user guide (/docs/), which is a document of its own and is left out of every copy rule.
 */
export function britishSpellingProblems(html: string): string[] {
  const hit = /\blicence[sd]?\b/i.exec(pageText(html));
  return hit ? [`British spelling "${hit[0]}" (write "license")`] : [];
}

/** All copy rules for one page. */
export function copyRuleProblems(html: string, notValidated: string): string[] {
  return [...bannedWordProblems(html, notValidated), ...plannerProblems(html), ...crisprProblems(html), ...localBlastProblems(html), ...britishSpellingProblems(html)];
}

// ---- The real screenshots of the app (public/screens, made by `npm run screens`) --------------------------------------

export const SCREEN_MAX_BYTES = 350 * 1024;
export const SCREEN_SIZE = { width: 1440, height: 900 };
export const SCREEN_FILES = ["sequence-overview.jpg", "orf-map.jpg", "restriction-map.jpg", "primer-design.jpg", "reports-export.jpg"];

export interface ScreenEntry {
  file?: unknown; title?: unknown; alt?: unknown; module?: unknown; input?: unknown;
  synapseVersion?: unknown; commit?: unknown; date?: unknown; viewport?: unknown;
}

/** Width and height of a JPEG from its start-of-frame marker, or undefined when the bytes are no JPEG. */
export function jpegSize(bytes: Uint8Array): { width: number; height: number } | undefined {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return undefined;
  let i = 2;
  while (i + 9 < bytes.length) {
    if (bytes[i] !== 0xff) return undefined;
    const marker = bytes[i + 1]!;
    if (marker === 0xff) { i += 1; continue; }
    const length = (bytes[i + 2]! << 8) | bytes[i + 3]!;
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: (bytes[i + 5]! << 8) | bytes[i + 6]!, width: (bytes[i + 7]! << 8) | bytes[i + 8]! };
    }
    i += 2 + length;
  }
  return undefined;
}

export interface ScreensEnv {
  /** The manifest's entries (parsed manifest.json). */
  manifest: ScreenEntry[];
  /** Bytes of /screens/<name>, or undefined when the file does not exist. */
  read: (name: string) => Uint8Array | undefined;
}

const text = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;

/**
 * The manifest against the files: the five expected entries, each with a JPEG of 1440x900 within the size limit and
 * every descriptive field filled.
 */
export function manifestProblems(env: ScreensEnv): string[] {
  const problems: string[] = [];
  const files = env.manifest.map((entry) => entry.file);
  for (const expected of SCREEN_FILES) if (!files.includes(expected)) problems.push(`the manifest has no entry for ${expected}`);
  for (const entry of env.manifest) {
    const name = String(entry.file);
    if (!text(entry.file) || !/^[\w-]+\.jpg$/.test(entry.file)) { problems.push(`an entry has no valid file name: ${name}`); continue; }
    for (const key of ["title", "alt", "module", "commit", "date", "synapseVersion"] as const) {
      if (!text(entry[key])) problems.push(`${name}: ${key} is missing or empty`);
    }
    if (entry.input !== "data/examples/pUC19.fasta") problems.push(`${name}: input is not data/examples/pUC19.fasta`);
    if (entry.viewport !== "1440x900") problems.push(`${name}: viewport is not 1440x900`);
    if (text(entry.date) && !/^\d{4}-\d{2}-\d{2}$/.test(entry.date)) problems.push(`${name}: date is not YYYY-MM-DD`);
    const bytes = env.read(entry.file);
    if (!bytes) { problems.push(`${name}: the file does not exist`); continue; }
    const size = jpegSize(bytes);
    if (!size) problems.push(`${name}: is not a JPEG`);
    else if (size.width !== SCREEN_SIZE.width || size.height !== SCREEN_SIZE.height) problems.push(`${name}: is ${size.width}x${size.height}, not 1440x900`);
    if (bytes.length > SCREEN_MAX_BYTES) problems.push(`${name}: ${bytes.length} bytes is over 350 kB`);
  }
  return problems;
}

/**
 * Every /screens/*.jpg a page shows: the file exists, is in the manifest, has an alt equal to the manifest's (never
 * empty), explicit width and height equal to the file's own size, and is at most 350 kB.
 */
export function screenImageProblems(html: string, env: ScreensEnv): string[] {
  const problems: string[] = [];
  for (const tag of tags(html, "img")) {
    const src = attr(tag, "src");
    const name = src === undefined ? undefined : /^\/screens\/([^/?#]+\.jpg)$/.exec(src)?.[1];
    if (name === undefined) continue;
    const bytes = env.read(name);
    if (!bytes) problems.push(`${src}: the file does not exist`);
    else if (bytes.length > SCREEN_MAX_BYTES) problems.push(`${src}: ${bytes.length} bytes is over 350 kB`);
    const entry = env.manifest.find((e) => e.file === name);
    if (!entry) { problems.push(`${src}: is not in the manifest`); continue; }
    const rawAlt = attr(tag, "alt");
    const alt = rawAlt === undefined ? undefined : decodeEntities(rawAlt);
    if (!alt || !alt.trim()) problems.push(`${src}: the alt text is missing or empty`);
    else if (alt !== entry.alt) problems.push(`${src}: the alt text differs from the manifest's`);
    const size = bytes ? jpegSize(bytes) : undefined;
    for (const key of ["width", "height"] as const) {
      const value = attr(tag, key);
      const wanted = size ? String(size[key]) : undefined;
      if (value === undefined) problems.push(`${src}: ${key} attribute is missing`);
      else if (wanted !== undefined && value !== wanted) problems.push(`${src}: ${key}="${value}" is not the file's ${wanted}`);
    }
  }
  return problems;
}
