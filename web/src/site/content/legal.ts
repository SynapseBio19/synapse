// SPDX-License-Identifier: AGPL-3.0-or-later
// The Impressum and the privacy policy. Every statement about data rests on the code (tests/unit/legal.test.ts pins it):
// the relay's stored keys and lifetimes on web/relay/src/gate.ts, what leaves the browser on docs/USER_GUIDE.md and the app.
// What only the owner can supply is an OWNER_INPUT marker, defined once here and used by both pages.
import { OWNER_INPUT } from "../owner-input";

/** The date of this version of both texts. */
export const LEGAL_VERSION_DATE = "2026-12-24";

/** What only the owner knows. */
export interface Owner { name: string; address: string; email: string }

/** The three things the owner has to supply before going live. Nothing else on the legal pages is a marker. */
export const OWNER: Owner = {
  name: OWNER_INPUT("full name"),
  address: OWNER_INPUT("postal address or place of residence"),
  email: OWNER_INPUT("contact e-mail"),
};

/** Every link of the two pages that leaves the site, in one list (checked by hand on 2026-12-20). The pages load nothing from them. */
export const LEGAL_LINKS = {
  githubPages: { label: "What is GitHub Pages", url: "https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages" },
  github: { label: "GitHub's privacy statement", url: "https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement" },
  cloudflare: { label: "Cloudflare's privacy policy", url: "https://www.cloudflare.com/privacypolicy/" },
  ncbi: { label: "NCBI and NLM web policies", url: "https://www.nlm.nih.gov/web_policies.html" },
  europePmc: { label: "Europe PMC's privacy notice", url: "https://europepmc.org/PrivacyNotice" },
  crossref: { label: "Crossref's privacy policy", url: "https://www.crossref.org/operations-and-sustainability/privacy/" },
  openAlex: { label: "OpenAlex's privacy policy", url: "https://openalex.org/privacy" },
  dsb: { label: "Datenschutzbehörde (Austrian data protection authority)", url: "https://dsb.gv.at/" },
} as const;
export type LegalLinkId = keyof typeof LEGAL_LINKS;

export type Para = (string | { link: LegalLinkId })[];
export interface DefinitionItem { term: string; def: Para; note?: string }
export type Block =
  | { kind: "p"; text: Para }
  | { kind: "ul"; items: Para[] }
  | { kind: "dl"; items: DefinitionItem[] }
  | { kind: "quote"; text: string };
export interface LegalSection { id: string; heading: string; blocks: Block[] }
export interface LegalPage { title: string; subtitle?: string; intro: Para; sections: LegalSection[] }

/** Same sentence as on the landing page. */
export const NO_COOKIES_SENTENCE = "This website sets no cookies and uses no analytics.";
/** The app's own label for deleting the saved session (a test finds it in the app's source). */
export const CLEAR_LABEL = "Clear all data";
/** How many found articles the literature search looks up afterwards (a test checks it against the code). */
export const LOOKUP_LIMIT = 12;
export const LOOKUP_LIMIT_WORD = "twelve";
/** What happens after a confirmed BLAST search (state/blast.svelte.ts); the user guide says the same sentences. */
export const BLAST_FOLLOW_UP =
  "After you confirm a search, the app waits for NCBI's estimated time (at least a minute), then asks NCBI through the relay about once a minute whether it is ready, and then fetches the result. If you close or reload the app while a search is waiting, it continues when the app restores your saved session, without a new dialog. “Wait again” and “Collect again” also contact NCBI. Of your search, these requests carry only the request ID; the relay sees your IP address.";
/** The literature providers, as the app lists them (a test compares them with the app's list). */
export const LITERATURE_PROVIDER_NAMES = ["PubMed", "Europe PMC", "OpenAlex", "Crossref"] as const;
/** The only address the relay forwards to (a test compares it with `NCBI_URL` of web/relay/wrangler.toml). */
export const BLAST_HOST = "blast.ncbi.nlm.nih.gov";
/** A sentence of web/relay/README.md, "What the relay stores and logs" (a test finds it there). */
export const RELAY_NEVER_STORED = "Never stored or logged: the sequence, any request or response body, the query string.";

/** The object stores of the app's IndexedDB database (db.ts), the number of recent projects it keeps, and what the session holds (projectFile.ts). Tests compare all of it with the code. */
export const APP_STORES = ["session", "recent"] as const;
export const RECENT_LIMIT = 5;
export const RECENT_LIMIT_WORD = "five";
export const SESSION_FIELDS = ["records", "selected_record", "selected_orf_key", "params", "declared", "variant_set", "blast_jobs"] as const;
/** The analyses whose settings the session keeps in `params` (the engine bridge writes these four). */
export const SETTINGS_MODULES = ["overview", "orfs", "rna", "motif"] as const;
/** All fields of a saved BLAST search (BlastJob in projectFile.ts); the page names each in plain words. */
export const BLAST_JOB_FIELDS = ["rid", "program", "database", "query_name", "query_sha256", "submitted_at", "rtoe", "state", "next_check_at", "message", "parameters", "source"] as const;

export interface RelayRow {
  /** The key of the relay's store (web/relay/src/gate.ts). */
  key: "submission" | "ip:<tag>" | "status:<RID>" | "result:<RID>" | "done:<RID>" | "pruned";
  term: string;
  holds: string;
  /** Lifetime in seconds as in gate.ts; null where the entry is replaced instead of removed. */
  seconds: number | null;
  kept: string;
}

/** What the relay keeps, in plain words, with its lifetime (gate.ts: SUBMISSION_GAP_MS aside, CLIENT_WINDOW_MS, STATUS_GAP_MS, TERMINAL_TTL_MS). */
export const RELAY_STORED: RelayRow[] = [
  { key: "submission", term: "Time of the last submission", holds: "The time of the most recent BLAST submission from any visitor, to keep NCBI's limit of one submission per 10 seconds.", seconds: null, kept: "Until the next submission replaces it." },
  { key: "ip:<tag>", term: "Your recent requests", holds: "A one-way hash of your IP address (the first 8 bytes of its SHA-256 value) with the times of your requests, to keep a limit of 30 requests per minute for each client. This is pseudonymized, not anonymous.", seconds: 60, kept: "About a minute after your last request." },
  { key: "status:<RID>", term: "Status check of a search", holds: "For a request ID, the time of the last status check that was passed on to NCBI, to keep NCBI's limit of one status check per minute and request ID.", seconds: 60, kept: "About a minute." },
  { key: "result:<RID>", term: "Result downloads of a search", holds: "For a request ID, the times of up to three result downloads, to keep the limit of three per hour.", seconds: 3600, kept: "Up to an hour." },
  { key: "done:<RID>", term: "Final status of a search", holds: "For a request ID, its final status (READY, FAILED or UNKNOWN) and when it was seen, so that repeated checks are answered without contacting NCBI.", seconds: 3600, kept: "Up to an hour." },
  { key: "pruned", term: "Time of the last clean-up", holds: "The time when the relay last removed expired entries.", seconds: null, kept: "Replaced at each clean-up." },
];

const GUIDE_FACT = (text: string): Block => ({ kind: "p", text: [text] });

const impressum = (owner: Owner): LegalPage => ({
  title: "Impressum",
  subtitle: "Legal notice",
  intro: ["Information about the operator of this website."],
  sections: [
    {
      id: "operator",
      heading: "Operator of this website",
      blocks: [
        {
          kind: "dl",
          items: [
            { term: "Name", def: [owner.name] },
            { term: "Address", def: [owner.address] },
            { term: "Contact e-mail", def: [owner.email] },
          ],
        },
      ],
    },
    {
      id: "purpose",
      heading: "Purpose of this website",
      blocks: [GUIDE_FACT("Information about the open-source software Synapse and a browser version of it.")],
    },
    {
      id: "content",
      heading: "Source of the content",
      blocks: [
        GUIDE_FACT(
          "The operator is responsible for the content of this website. The Validation page names, next to each result, the document in the software's source repository that it comes from. Synapse is published under the GNU Affero General Public License, version 3 or later; the source code is in the repository linked in the footer of every page.",
        ),
      ],
    },
  ],
});

const fact = (text: Para): Block => ({ kind: "p", text });

const privacy = (owner: Owner): LegalPage => ({
  title: "Privacy policy",
  intro: [
    "This page says which data of yours reach which service when you use this website and the browser version of Synapse, why, and for how long. It follows what the software does.",
  ],
  sections: [
    {
      id: "summary",
      heading: "In short",
      blocks: [
        {
          kind: "ul",
          items: [
            ["Your sequences stay in your browser unless you send one to BLAST. Loading, saving and the analyses send none of your data to any server."],
            [NO_COOKIES_SENTENCE + " The content pages load nothing from other servers."],
            ["Like any web server, the hosting service sees your IP address when you visit."],
            ["Two modules contact other services, each only after you confirm a search in a dialog or ask the app to continue one: BLAST (through Synapse's relay to NCBI) and the literature search (directly to the providers you tick)."],
          ],
        },
      ],
    },
    {
      id: "controller",
      heading: "Who is responsible",
      blocks: [
        fact(["The controller for this website and for the BLAST relay is the operator named in the Impressum:"]),
        {
          kind: "dl",
          items: [
            { term: "Name", def: [owner.name] },
            { term: "Address", def: [owner.address] },
            { term: "Contact e-mail", def: [owner.email] },
          ],
        },
        fact(["NCBI and the literature providers run their own services. What they receive is governed by their own policies, linked below."]),
      ],
    },
    {
      id: "website",
      heading: "Visiting this website",
      blocks: [
        fact([
          "The website is hosted on GitHub Pages, a service of GitHub in the United States. GitHub's documentation says that when a GitHub Pages site is visited, the visitor's IP address is logged and stored for security purposes. See ",
          { link: "githubPages" },
          " and ",
          { link: "github" },
          ".",
        ]),
        fact([NO_COOKIES_SENTENCE + " The content pages load no fonts, scripts or images from other servers and store nothing on your device. Only the browser app stores data on your device, and only for your own session (see below)."]),
        fact(["Purpose: delivering the website securely. Legal basis: legitimate interests in running the site securely (Art. 6(1)(f) GDPR). Recipient: GitHub. How long GitHub keeps its logs is stated in its documentation."]),
      ],
    },
    {
      id: "app",
      heading: "The browser app",
      blocks: [
        fact(["The app runs in your browser. The page and the app load their own files, including the analysis engine, from this website. Loading, saving and the analyses send none of your data to any server, and the operator receives none of the data below."]),
        fact([
          `Synapse saves your session in your browser's own storage (IndexedDB) as you work, in two stores. The session store holds your sequences (file names and sequence text), the selected record and ORF, the settings of some analyses (overview profile, ORF search, RNA profile and motif search), the sequence types you declared, the log of the variant workspace, and the BLAST searches. A saved BLAST search holds its request ID, program, database, settings and query name, a SHA-256 fingerprint of the query, the time it was submitted, NCBI's estimated waiting time, the time of the next status check, the state of the search with its last message, and which record or ORF it came from. The recent-projects store holds the names of the last ${RECENT_LIMIT_WORD} projects you opened and when you opened them.`,
        ]),
        fact([
          `Both stay until you choose “${CLEAR_LABEL}” on the loading page, which deletes the session and the recent projects, or until you clear the site's data in your browser.`,
        ]),
        fact(["The text of a literature search, its date range and its results are kept only in the open page; they are not part of the saved session or the project file."]),
        fact(["“Save project” downloads a project file to your computer. You decide where it goes. It holds the saved session described above, and also a list of the analyses run in the session with their settings and a SHA-256 fingerprint of their input."]),
      ],
    },
    {
      id: "blast",
      heading: "BLAST searches",
      blocks: [
        fact(["A BLAST search is sent only after you confirm in a dialog. Opening the module, typing and canceling the dialog send nothing. If you confirm, these go to NCBI's BLAST service at " + BLAST_HOST + ":"]),
        {
          kind: "ul",
          items: [
            ["the query sequence;"],
            ["the settings of the search (program, database and parameters);"],
            [
              "the query's name, sent as the FASTA header of the query. For a whole record it is the record's description, or its identifier when it has none. For a selected ORF it is the name of the ORF, such as ORF-001, and does not contain the record's name. Headers of records can hold project or sample names; the dialog shows the name before you confirm.",
            ],
          ],
        },
        fact([
          "The request travels through Synapse's relay, a small program that runs on Cloudflare. It forwards to NCBI's BLAST address only, adds the project's tool name and, when one is set, the project's contact address (NCBI asks both of every client), and does not add your IP address to the request.",
        ]),
        fact([BLAST_FOLLOW_UP + " A search in a project file that you open is stopped instead: nothing is sent until you press “Wait again”."]),
        fact(["If no relay is configured, the BLAST module says so and sends nothing."]),
        fact([
          "Purposes: running the search you asked for; and, in the relay, keeping NCBI's usage limits for all users together. Legal basis: the search is made at your request after your confirmation; the relay's rate limits rest on legitimate interests (Art. 6(1)(f) GDPR) in keeping NCBI's limits. Recipients: Cloudflare, which runs the relay (",
          { link: "cloudflare" },
          "), and NCBI (",
          { link: "ncbi" },
          "). Both are in the United States.",
        ]),
      ],
    },
    {
      id: "relay",
      heading: "What the relay stores and logs",
      blocks: [
        fact(["To keep NCBI's limits the relay keeps a few small pieces of data. They are stored in the relay's own storage at Cloudflare:"]),
        { kind: "dl", items: RELAY_STORED.map((row) => ({ term: row.term, def: [row.holds], note: row.kept })) },
        fact(["The relay clears expired entries when the next request arrives, at most once a minute. An entry can therefore stay longer than its lifetime until then."]),
        fact(["To apply the limit for each client, the relay reads your IP address while it handles your request and keeps only the one-way hash described above."]),
        fact(["What the relay does not keep, in the words of its documentation:"]),
        { kind: "quote", text: RELAY_NEVER_STORED },
        fact(["The relay writes no log of its own. It is configured to switch off Cloudflare's persisted logs and invocation logs."]),
      ],
    },
    {
      id: "literature",
      heading: "Literature search",
      blocks: [
        fact([
          `A literature search is sent only after you confirm in a dialog that names the providers you ticked among ${LITERATURE_PROVIDER_NAMES.join(", ")}. If you confirm, your browser sends the text of the search field, the number of results per source, the date range and the open-access choice directly to those providers. No relay is involved.`,
        ]),
        fact([
          `Then Synapse looks up missing details of up to ${LOOKUP_LIMIT_WORD} of the found articles at Europe PMC, PubMed and Crossref, even if you did not tick them, and the dialog says so. These lookups carry the article's PMID or DOI and no query text and no sequence.`,
        ]),
        fact(["Every provider that is contacted sees your IP address, as with any web request. Their policies: ", { link: "ncbi" }, " (PubMed), ", { link: "europePmc" }, ", ", { link: "openAlex" }, " and ", { link: "crossref" }, "."]),
        fact(["Purpose: running the search you asked for. Legal basis: the search is made at your request after your confirmation. The operator receives none of it, and the app does not save it (see above)."]),
      ],
    },
    {
      id: "transfers",
      heading: "Recipients and transfers outside the EU/EEA",
      blocks: [
        fact(["GitHub, Cloudflare and NCBI are in the United States, so data that reaches them is processed there, outside the EU/EEA. The literature providers run their own services; where they process data is stated in their policies."]),
      ],
    },
    {
      id: "rights",
      heading: "Your rights",
      blocks: [
        fact(["Under the GDPR you have the right of access, rectification, erasure and restriction of processing of your personal data, and the right to object to processing that rests on legitimate interests. To use a right, write to the contact e-mail above: ", owner.email, ". What you send by e-mail is used to answer it."]),
        fact(["You can complain to a supervisory authority. In Austria this is the ", { link: "dsb" }, "."]),
      ],
    },
    {
      id: "version",
      heading: "Version of this policy",
      blocks: [fact([`This version is dated ${LEGAL_VERSION_DATE}.`])],
    },
  ],
});

/** The two pages for a given owner (the tests give their own). */
export const legalPages = (owner: Owner): { IMPRESSUM: LegalPage; PRIVACY: LegalPage } => ({ IMPRESSUM: impressum(owner), PRIVACY: privacy(owner) });

export const { IMPRESSUM, PRIVACY } = legalPages(OWNER);
