// SPDX-License-Identifier: AGPL-3.0-or-later
// What the Download page tells a visitor to type. The commands are copied from docs/USER_GUIDE.md section 2 ("From the
// project folder"); a unit test finds each quote in the guide, so a changed guide fails the test that names the text.

export interface Quoted {
  /** What the page shows. */
  text: string;
  /** Sentences or commands of the source it was taken from (whitespace runs count as one space). */
  quotes: string[];
  source: "docs/USER_GUIDE.md";
}

/** The commands of the guide, character for character (the spaces before "(Windows)" are the guide's own). */
export const INSTALL_COMMANDS: Quoted = {
  text: ["python -m venv .venv", ".venv\\Scripts\\activate          (Windows)", "source .venv/bin/activate       (Linux, macOS)", "pip install ."].join("\n"),
  quotes: ["python -m venv .venv .venv\\Scripts\\activate (Windows) source .venv/bin/activate (Linux, macOS) pip install ."],
  source: "docs/USER_GUIDE.md",
};

export const INSTALL_START: Quoted = {
  text: "Then start Synapse with the command `synapse`, or, without installing, with `python main.py` from the project folder.",
  quotes: ["Then start Synapse with the command `synapse`, or, without installing, with `python main.py` from the project folder."],
  source: "docs/USER_GUIDE.md",
};

export const INSTALL_REQUIREMENT: Quoted = {
  text: "Requires Python 3.10 or newer; the core needs only the standard library.",
  quotes: ["Python 3.10 or newer", "The analyses themselves use only the Python standard library."],
  source: "docs/USER_GUIDE.md",
};

/** Shown beside the CITATION.cff abstract, which describes only the terminal and Python side. */
export const WEB_APP_SENTENCE: Quoted = {
  text: "Synapse also runs as a web app in the browser, with its analyses running on your own computer.",
  quotes: ["The web version opens in a browser at synapse-gen.com/app.", "Its analyses run in the page, on your own computer"],
  source: "docs/USER_GUIDE.md",
};
