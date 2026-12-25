# Publishing the website (deployment)

This page is for the project owner. It needs no programming. Nothing here happens by itself: the
publishing workflow stays asleep until you do steps 1 to 3 below.

## What the workflow does

When a change reaches the `main` branch of the repository `synapse` and the automatic tests (the
workflow "CI") pass, the workflow `Deploy site` can build the website and copy it into the repository
`SynapseBio19/synapse-website`. That repository is what GitHub Pages shows at **synapse-gen.com**.

- It **replaces** all files of `synapse-website` with the new build. Only two things are kept: the file
  `CNAME` (it tells GitHub Pages that the address is synapse-gen.com; it is never changed or removed) and
  the repository's history. It adds an empty file `.nojekyll`, which GitHub Pages needs.
- It never copies source code (`.ts`, `.svelte`, `.astro`, `.map` files) to `synapse-website`. The
  only Python files that are published are the 17 files of the browser engine in
  `app/engine/synapse_bridge/`, which the app needs at run time.
- It publishes only the newest state of `main`. If an old test run is repeated, it does nothing.
- It never runs for a pull request from someone else's copy (fork) of the repository.

## One-time setup (you do this, nobody else)

### 1. Create the access token (a key that may write to `synapse-website` only)

1. Sign in to GitHub with the account that owns `synapse-website`.
2. Click your picture (top right), then **Settings**, then at the bottom left **Developer settings**.
3. Click **Personal access tokens**, then **Fine-grained tokens**, then **Generate new token**.
4. Name: `synapse-site-deploy`. **Expiration:** choose a date (for example 90 days). A token without an
   end date is not safe. Write the date in your calendar: after it, publishing stops until you repeat this step.
5. **Repository access:** choose **Only select repositories**, then pick **synapse-website** and nothing else.
6. **Permissions:** open **Repository permissions**, find **Contents**, and set it to **Read and write**.
   Leave everything else on "No access".
7. Click **Generate token**. GitHub shows the token once. Keep this page open for the next step.

**The token is a password.** Only you create it. It belongs to one repository only and it has an
expiry date. Never paste it into a chat (not even with an assistant), an e-mail, or a file in the project.
If it ever appears somewhere by mistake, delete it at once (same page, **Delete**) and make a new one.

### 2. Save the token as a secret in the repository `synapse`

1. Open the repository `synapse` on GitHub, then **Settings**.
2. Left side: **Secrets and variables**, then **Actions**.
3. On the tab **Secrets** click **New repository secret**.
4. Name: `SITE_DEPLOY_TOKEN` (exactly this). Secret: paste the token. Click **Add secret**.
   You should now see `SITE_DEPLOY_TOKEN` in the list. GitHub never shows its value again.

### 3. Switch publishing on

1. Same place (**Secrets and variables**, then **Actions**), open the tab **Variables**.
2. Click **New repository variable**. Name: `SITE_DEPLOY_ENABLED`, Value: `true`. Click **Add variable**.

### 4. Later: the BLAST relay address

When the BLAST relay exists, add a second variable on the same tab: Name `BLAST_RELAY_URL`, Value: the
address of the relay. Without it the site is built without a relay address, and the BLAST tool of the
app cannot send searches to NCBI. Publishing still works.

### Starting a deploy by hand

You can start "Deploy site" yourself (**Actions**, **Deploy site**, **Run workflow**, branch `main`). It
then publishes the newest state of `main` without waiting for the tests. **First open the Actions tab and check
that the newest "CI" run on `main` is green.** If it is red or still running, wait.

## What you should see

- **Actions** tab of `synapse`: after a green "CI" run on `main`, a run called "Deploy site" with two
  steps ("Build the production site" and "Replace the files of synapse-website"), both green.
- In `synapse-website`: a new commit "Deploy synapse `abc1234`" by `github-actions[bot]`. A minute or two
  later the change is live at synapse-gen.com.
- If nothing changed since the last deploy, the second step says "The published site is already up to date"
  and no commit is made.
- Without step 3, the run shows "Skipped". That is correct, not an error.
- A tab that was open during a deploy may need a reload.

## What happens while something is still unfinished

Before anything is copied, the workflow runs a check. It **refuses** to publish (the run turns red and
`synapse-website` is not touched) while the build still contains:

- a placeholder for your own data (the text `[OWNER INPUT: ...]`, for example in the Impressum or the
  privacy policy), or
- a page that says "This page is being written.", or
- a test marker (a build made for testing), or
- no start page or no `404.html`.

The red run lists each problem and the page it is on. Fix the text, push again, and the next run goes through.

Your own data is in one place: the three `OWNER` lines (name, address, contact e-mail) near the top of
`web/src/site/content/legal.ts`. Replace each `OWNER_INPUT("...")` by your text in quotation marks. Use the
project's e-mail address, never a private one, because the page is public. A developer or assistant can do
this for you. The automatic tests accept the filled-in values, so filling them in does not turn anything red.
You can run the same check on your own computer: in the folder `web`, run `npm run build`, then `npm run deploy:check`.

## How to stop publishing

Open **Settings**, **Secrets and variables**, **Actions**, **Variables**, and change `SITE_DEPLOY_ENABLED`
to anything other than `true` (for example `false`), or delete it. The next runs are skipped. To stop for
good, also delete the secret `SITE_DEPLOY_TOKEN` and the token on the GitHub token page.

## How to go back to the previous version

First switch publishing off (see above), so that no further run changes the live site. The site stays as
it is at that moment. You cannot put the old version back with a button: the commits in `synapse-website`
are plain commits, and GitHub documents its **Revert** button for merged pull requests only. Also, repeating
an old "Deploy site" run does nothing, because only the newest state of `main` is published. So choose one of
these two ways; both need a developer or assistant for at least one step.

- **Put the previous website back.** Ask a developer or assistant to run `git revert` on the commit
  "Deploy synapse ..." that broke the site, in `synapse-website`, and to push it. `CNAME` is not affected.
  GitHub Pages shows the old version again after a minute or two. Leave publishing off until the problem in
  `synapse` is fixed, or the next run publishes the broken state again.
- **Publish a fixed version.** Ask a developer or assistant to fix or undo the faulty change on `main` of
  `synapse`. (If that change came in through a pull request, you can press **Revert** on the merged pull
  request yourself; GitHub then makes a new pull request, which you merge.) When the "CI" run on `main` is
  green, switch publishing on again (step 3) and start a run by hand (see "Starting a deploy by hand").

## Tests and checks in the repository

- `web/tests/unit/stageSite.test.ts` and `web/tests/unit/deployWorkflow.test.ts` check the copy script, the
  release check and the safety rules of the workflow file.
- `npm run test:lighthouse` (in `web`) checks speed, accessibility, best practice and search-engine basics of
  every content page with Lighthouse. Results stay on the computer that ran them.
