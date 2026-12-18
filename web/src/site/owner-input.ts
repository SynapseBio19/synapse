// SPDX-License-Identifier: AGPL-3.0-or-later
// Text that only the owner can supply is written as a marker until they do. The release-ready check (Task 10) refuses
// a build that still contains one, or a stub page.

/** Placeholder for something the owner has to decide or provide. */
export function OWNER_INPUT(what: string): string {
  return `[OWNER INPUT: ${what}]`;
}

export const OWNER_INPUT_PATTERN = /\[OWNER INPUT: [^\]]+\]/;

/** The one line of a page that has not been written yet. */
export const PAGE_STUB = "This page is being written.";
