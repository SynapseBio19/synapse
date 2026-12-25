# Release checklist for version 0.3.0

This list is for the project owner. It needs no programming.

**State on 2026-12-24:** the website and the browser app are built and tested
on the branch `web/05-website`. They are **not** published. The BLAST relay is
not deployed. The publishing workflow has never run on GitHub. The version
is still 0.2.0.dev0.

How to use it: do one box, compare with the expected result, then tick it.
Text in quotation marks after "Expected (guide)" is copied from
`docs/USER_GUIDE.md`; the section is named. All other expected results come
from the website or the app itself. If a box fails, see the last section.

## 1. Before going live

The three details below are shown to everyone. They are entered once, in
`web/src/site/content/legal.ts`. This needs a developer or assistant: you give
them the three details. Use the project e-mail address, never a private one.

- [ ] Give your full name for the Impressum and the privacy policy. Expected: the text `[OWNER INPUT: full name]` is gone from both pages.
- [ ] Give your postal address or place of residence. Expected: the text `[OWNER INPUT: postal address or place of residence]` is gone from both pages.
- [ ] Give a contact e-mail that you want to be public. Expected: the text `[OWNER INPUT: contact e-mail]` is gone from both pages.

### Questions for your legal advisor

Your advisor reads both pages before anything is public. Ask a developer or
assistant for a PDF of the Impressum and of the privacy policy, with your
details filled in (it needs a build of the website on their computer). Send
your advisor the two PDF files and these questions. This list is not legal
advice.

- [ ] Ask: may both pages be published as they are? Expected: a written yes, or the changes the advisor wants. After changes, the advisor gets a new PDF.
- [ ] Ask: are the named legal bases right (legitimate interests for hosting and the relay limits)? And is "at your request after confirmation" acceptable wording for BLAST and literature searches? Expected: an answer in writing.
- [ ] Ask: who is the controller for GitHub's logs, and for what NCBI and the literature providers process? Expected: an answer.
- [ ] Ask: GitHub, Cloudflare and NCBI are in the United States. Must the page name an adequacy decision or another safeguard? Expected: an answer.
- [ ] Ask: is the short hash of a visitor's IP address, kept about a minute by the relay, personal data? Expected: an answer.
- [ ] Ask: are the contact address that NCBI receives and the sequence headers personal data of the visitor? Expected: an answer.
- [ ] Ask: Cloudflare may process technical data itself, and the relay's logging settings have not been checked by a deploy. Does the page need more? Expected: an answer.
- [ ] Ask: is the list of visitors' rights complete? Data portability was left out on purpose. Expected: an answer.
- [ ] Ask: which Austrian rules apply to the Impressum (for example ECG, MedienG)? None is cited now. Expected: an answer.
- [ ] Ask: is it enough that the page points to GitHub's documentation for how long GitHub keeps logs? Expected: an answer.
- [ ] Ask: is it enough that the legal pages are in English only? Expected: an answer.
- [ ] Ask: are saved BLAST query names, query fingerprints and recent project names personal data? They stay on the visitor's computer. Expected: an answer.
- [ ] Ask: is the short sentence on how e-mails are used enough? Expected: an answer.

### Technical steps still open

- [ ] Before you switch publishing on: the advisor has approved both pages (the first question above). Expected: the written approval is in your hands. Do not set `SITE_DEPLOY_ENABLED` before that.
- [ ] Allow the merge of `web/05-website` into `main` and the push. Expected: the "CI" run on GitHub (tab Actions) is green.
- [ ] Get one green Lighthouse run: either the first CI run, or `npm run test:lighthouse` on your computer with the ad blocker paused (a developer or assistant runs this command). Expected: no page fails. (With the ad blocker on, your computer shows a Best Practices score below 95 and the run fails.)
- [ ] Create the access token, save it as `SITE_DEPLOY_TOKEN` and set the variable `SITE_DEPLOY_ENABLED` to `true` (`docs/DEPLOYMENT.md`, steps 1 to 3). Switching the variable on starts no run by itself. Expected: the variable is listed with the value `true`.
- [ ] Publish: open the tab Actions and check that the newest "CI" run on `main` is green. Then choose "Deploy site", press "Run workflow", keep the branch `main` and press "Run workflow" again. Expected: a "Deploy site" run with two green steps.
- [ ] Deploy the BLAST relay (`web/relay/README.md`, "Deploy (owner)") and add the variable `BLAST_RELAY_URL` (`docs/DEPLOYMENT.md`, step 4). Deploying the relay uses the command line: ask a developer or assistant to do it with you. The contact address it sends to NCBI is the project e-mail address, never a private one. Then start a run by hand as in the box "Publish" above. Expected: after that run, the BLAST module no longer says that no relay is configured.

### Right after going live

The sentence "This website sets no cookies and uses no analytics." was checked
on the built site only, not on GitHub Pages.

- [ ] Open https://synapse-gen.com, press F12, choose Application, then Cookies. Expected: no cookie is listed.
- [ ] In F12, choose Network, reload the page and click the first line. Write down the response headers, or send a picture of them. Expected: no `set-cookie` header. Anything that sets a cookie must be added to the privacy policy.
- [ ] In the repository `synapse-website`, open the file `CNAME`. Expected: it still says `synapse-gen.com`.

## 2. Website pages

Open each address on a computer, then on a phone.

### On a computer

- [ ] Open https://synapse-gen.com. Expected: the heading "SYNAPSE", "Analyze. Trace. Go further.", the logo and the button "Open the app".
- [ ] Open https://synapse-gen.com/features/. Expected: the heading "Features"; CRISPR is marked "Limited" and the AI Experiment Planner "Coming soon".
- [ ] Open https://synapse-gen.com/validation/. Expected: the heading "Validation"; each result shows a limit and a source link.
- [ ] Open https://synapse-gen.com/docs/. Expected: the user guide with a list of contents.
- [ ] Open https://synapse-gen.com/download/. Expected: the heading "Download" with the install commands.
- [ ] Open https://synapse-gen.com/about/. Expected: the heading "About" and "Cite Synapse".
- [ ] Open https://synapse-gen.com/impressum/. Expected: your name, address and e-mail.
- [ ] Open https://synapse-gen.com/privacy/. Expected: the heading "Privacy policy".
- [ ] Open https://synapse-gen.com/nothing-here. Expected: "Page not found".

### On a phone

On every page below, expected: the text is readable, you cannot scroll
sideways, the button "Menu" opens the links, and there is no "Open the app"
button and no "Download" link in the menu.

- [ ] Open https://synapse-gen.com. Expected also: "The app runs in a browser on a computer."
- [ ] Open https://synapse-gen.com/features/. Expected: as above.
- [ ] Open https://synapse-gen.com/validation/. Expected: as above.
- [ ] Open https://synapse-gen.com/docs/. Expected: as above.
- [ ] Open https://synapse-gen.com/download/. Expected: as above.
- [ ] Open https://synapse-gen.com/about/. Expected: as above.
- [ ] Open https://synapse-gen.com/impressum/. Expected: as above.
- [ ] Open https://synapse-gen.com/privacy/. Expected: as above.
- [ ] Open https://synapse-gen.com/nothing-here. Expected: as above, with "Page not found".
- [ ] Open https://synapse-gen.com/app. Expected (guide, §3): "it shows a note and a link back to the website, and does not load the engine."

## 3. The app: the pUC19 tutorial (guide, §5)

Use Edge or Chrome on a computer. Open https://synapse-gen.com/app.

- [ ] Step 1: press the button for the pUC19 example. Expected (guide, §5 Step 1): "2,686 bp, a GC content of 50.63 %".
- [ ] Step 2: open "ORFs", choose genetic code 11 and press "Find ORFs". Expected (guide, §5 Step 2): the longest ORF lies on "the minus strand from 1,626 to 2,486 (861 nt, 286 amino acids)".
- [ ] Step 2: press "Select" on that 861-nt ORF. Expected: a bar "Selected ORF" appears.
- [ ] Step 3: open "RNA" and press "Run analysis". Expected: the page says "Analyzed: Selected ORF" (guide, §5 Step 3: "Because an ORF is selected, the RNA module analyses its transcript").
- [ ] Step 4: open "Protein". Expected: the page says "Analyzed: Selected ORF", the protein length is "286 aa", and the sequence under "Protein" begins with `MSIQ` (M is methionine; guide, §5 Step 4: "the first codon is read as methionine").
- [ ] Step 5: open "Restriction & cloning", tab "Digest & Gel Analysis", type `EcoRI,HindIII`, choose "Circular" and press "Run digest". Expected (guide, §5 Step 5): "two fragments of 51 and 2,635 bp".
- [ ] Step 5: open the tab "Cloning Analysis". Expected: you can choose a vector and an insert. (A run needs two records; see the last box of this section.)
- [ ] Step 6: open "Primer design", tab "Design Primers", type the target region `350-500` (the guide's example) and press "Design primers". Expected: a list of ranked primer pairs; the first has a product size of 107 bp, amplicon 360–466.
- [ ] Step 6: read the conditions in the same result. Expected (guide, §5 Step 6): "50 mM Na⁺, 1.5 mM Mg²⁺, 0.2 mM dNTP and 250 nM primer".
- [ ] Step 7: open "Reports & export", tab "Export Report", and press "Download JSON (complete)". Expected (guide, §5 Step 7): the report records "the input's SHA-256 checksum, every parameter, the genetic code and the Synapse version".
- [ ] Step 7: press "Download Markdown (summary)". Expected: a second file is downloaded.
- [ ] Cloning with two records: press "Load sequence", then "Test gene with variants (example)" (its 14 records are added to pUC19). Open "Restriction & cloning", tab "Cloning Analysis", choose `TEST_8_REFERENCE` under "Vector" and `TEST_8_SNP_SYNONYMOUS` under "Insert" and press "Find best strategy". Expected: "VALID STRATEGY FOUND", "Valid strategies: 1" and the best strategy "Vector AluI + DpnI · Insert AluI + DpnI" with "75/100 Very Good". Afterwards choose `L09137.2` in the list "Record" at the top, so that pUC19 is shown again.

## 4. Every module (guide, §6)

Keep the pUC19 example loaded unless a box says otherwise.

- [ ] Sequence overview: open the tab "Sequence", type `GAATTC` under "Pattern" and press "Find motif". Expected (guide, §6): "a sequence viewer and an IUPAC motif search".
- [ ] ORF Analysis: open the list "Genetic code" in "ORFs". Expected (guide, §6): "any of the 27 NCBI genetic codes".
- [ ] RNA Analysis: open the tab "Complete RNA Report". Expected (guide, §6): "Kozak context, hairpin screen".
- [ ] RNA Analysis: open the tab "Secondary Structure (ViennaRNA)". Expected (guide, §6): "the energy-based folding is available in the desktop/terminal version".
- [ ] Protein Analysis: look through the tabs of "Protein". Expected (guide, §6): "mass, pI, GRAVY, instability index, extinction coefficient".
- [ ] Restriction & Cloning: open the tab "Digest & Gel Analysis" and look at the enzyme list with its groups "Type II" and "Type IIS". Expected (guide, §6): "22 Type II enzymes and 4 Type IIS enzymes".
- [ ] Primer Design: open the list "Tm model". Expected (guide, §6): "Three Tm models can be chosen (nearest-neighbor, Wallace, salt-adjusted)."
- [ ] Primer Design: open the tab "Single Primer Analysis", type `AGCGGATAACAATTTCACACAGGA` and press "Analyze primer". Expected: length, GC content and Tm are shown.
- [ ] Mutation Analysis: the test gene and its variants are loaded since the last box of section 3 (if not, press "Load sequence", then "Test gene with variants (example)"). Open "Mutation & variants", choose `TEST_8_REFERENCE` under "Reference" and `TEST_8_SNP_MISSENSE` under "Variant" and press "Compare sequences". Expected (guide, §6): it "lists every substitution, insertion and deletion, and predicts coding consequences in the HGVS notation".
- [ ] Variant Analysis: choose "Variant Analysis", tab "Add Variant Manually", type chromosome `1`, position `1`, reference `A`, alternative `G`, press "Add variant", then open "Export VCF" and press the button. Expected (guide, §6): it "exports VCF or TSV".
- [ ] CRISPR: look at the menu entry and the banner. Expected (guide, §3): the word "Limited" and "no CFD score and no genome-wide off-target search".
- [ ] CRISPR: with pUC19 loaded, press "Run target discovery". Expected (guide, §6): "Guide candidates for SpCas9, SpCas9-NG, SaCas9 and Cas12a" (for the system you chose). Do not judge the guides; they need experiments.
- [ ] BLAST Search, before the relay exists: open "BLAST (NCBI)". Expected (guide, §3): "NCBI BLAST is not available in this web app yet: no relay is configured". Skip this box if the relay is already deployed.
- [ ] Literature Search: type `pUC19 cloning vector` and press "Search literature", then cancel the dialog. Expected: the dialog closes and no list of articles appears (guide, §3: "Opening them, typing and cancelling the dialog send nothing.").
- [ ] AI Experiment Planner: look at the menu. Expected (guide, §3): it is greyed out and marked "Coming soon".
- [ ] Help: open "Help". Expected: the user guide.

## 5. A second browser (Firefox or Safari)

Every automated test ran in Edge or Chromium only. Use Firefox or Safari here.

- [ ] Open https://synapse-gen.com. Expected: the page looks as in Edge.
- [ ] Open https://synapse-gen.com/app and load the pUC19 example. Expected (guide, §5 Step 1): "2,686 bp, a GC content of 50.63 %".
- [ ] Find ORFs with genetic code 11. Expected (guide, §5 Step 2): "861 nt, 286 amino acids".
- [ ] Run the digest with `EcoRI,HindIII`, circular. Expected (guide, §5 Step 5): "two fragments of 51 and 2,635 bp".
- [ ] Download the JSON report. Expected: a file is downloaded.
- [ ] Reload the page. Expected (guide, §3): "After a reload the session is back."

## 6. BLAST and literature (live services)

Use only public sequences, such as pUC19.

- [ ] In "Literature", search `pUC19 cloning vector` and confirm the dialog "Send the query?". Expected: a list of articles.
- [ ] Open one article. Expected: its details are shown.
- [ ] Export the result list as BibTeX. Expected (guide, §6): the module "exports JSON, CSV, text, RIS or BibTeX".
- [ ] After the relay is deployed: in "BLAST (NCBI)", press "Review and send". Expected (guide, §3): the dialog asks "Send this query to NCBI?" and shows the query name.
- [ ] Confirm the dialog. Write down the request ID (RID) and the time. Expected: a job with that request ID.
- [ ] Wait until the search is ready (NCBI can take several minutes). Write down the time and the number of hits. Expected (guide, §6): "Results show identity, query coverage, E-value and an evidence label."
- [ ] Send these three notes (request ID, time until ready, number of hits). Expected: they are recorded in `docs/PHASE11_CONTINUATION.md`. This is the first real run of the relay.

## 7. Save and open

- [ ] With pUC19 loaded, press "Save project". Expected (guide, §3): a file "ending in `.synapse.json`".
- [ ] Press "Clear all data" on the loading page and confirm. Expected (guide, §3): it "deletes the session saved in this browser".
- [ ] Press "Open project" and choose the file. Expected: the pUC19 sequence is back.
- [ ] Reload the page. Expected (guide, §3): "After a reload the session is back."

## 8. Legal texts

- [ ] Compare the Impressum on the live site with the PDF your advisor approved. Expected: the same text.
- [ ] Compare the privacy policy on the live site with its approved PDF. Expected: the same text.
- [ ] You read both pages yourself. Expected: no text `[OWNER INPUT` anywhere and every statement is true for you.

## 9. If a box fails

- [ ] Do not tick it. Write down the address, what you did, what you expected and what you saw. Take a picture. Expected: a note that someone else can repeat.
- [ ] If the live site is broken: switch publishing off and go back to the previous version (`docs/DEPLOYMENT.md`, "How to stop publishing" and "How to go back to the previous version"). Expected: the old site is back after a few minutes.
- [ ] Do not tag version 0.3.0 while a box is open. Expected: all boxes above are ticked before the tag `v0.3.0` (`docs/RELEASE_NOTES.md`, "Before the first release").
