// SPDX-License-Identifier: AGPL-3.0-or-later
// The two owner data sets the legal pages are tested with, whatever legal.ts holds: the open markers and obviously
// invented filled-in values. They are injected by the tests and never written into legal.ts.
import { OWNER_INPUT } from "../src/site/owner-input";
import type { Owner } from "../src/site/content/legal";

export const MARKER_OWNER: Owner = {
  name: OWNER_INPUT("full name"),
  address: OWNER_INPUT("postal address or place of residence"),
  email: OWNER_INPUT("contact e-mail"),
};

export const INVENTED_OWNER: Owner = {
  name: "Test Person",
  address: "Example Street 1, 0000 Test Town",
  email: "test@example.org",
};
