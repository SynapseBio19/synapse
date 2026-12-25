// SPDX-License-Identifier: AGPL-3.0-or-later
// Task 10: the deploy workflow runs with the repository's secrets, so its safety conditions are pinned by text checks (no YAML library
// is installed). A change that removes one of them fails here.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (relative: string): string => readFileSync(new URL(`../../../${relative}`, import.meta.url), "utf-8");
const workflow = read(".github/workflows/deploy-site.yml");
// Comments are not code: strip them before looking for forbidden things.
const code = workflow.split("\n").filter((line) => !/^\s*#/.test(line)).join("\n");

/** The text of one job: from "  <name>:" to the next job (two-space key) or the end. */
function job(name: string): string {
  const lines = code.split("\n");
  const start = lines.findIndex((line) => line === `  ${name}:`);
  expect(start, `job ${name}`).toBeGreaterThan(-1);
  const end = lines.findIndex((line, i) => i > start && /^ {2}[a-z][a-z-]*:\s*$/.test(line));
  return lines.slice(start, end === -1 ? undefined : end).join("\n");
}

/** The `if:` expression of a job, folded onto one line. */
function condition(name: string): string {
  const text = job(name);
  const match = /\n {4}if: >-\n((?: {6}.*\n?)+)/.exec(text);
  expect(match, `if of ${name}`).not.toBeNull();
  return (match?.[1] ?? "").split("\n").map((line) => line.trim()).join(" ").replace(/\s+/g, " ");
}

describe("deploy-site.yml: when it may run", () => {
  it("starts after the workflow CI finished on main, or by hand", () => {
    expect(code).toMatch(/workflow_run:\n\s+workflows: \["CI"\]\n\s+types: \[completed\]\n\s+branches: \[main\]/);
    expect(code).toMatch(/\n {2}workflow_dispatch:/);
  });

  it.each(["build", "deploy"])("the %s job needs a green push-to-main CI run of this very repository, or a dispatch on main, and the switch", (name) => {
    const text = condition(name);
    for (const part of [
      "vars.SITE_DEPLOY_ENABLED == 'true'",
      "github.event.workflow_run.conclusion == 'success'",
      "github.event.workflow_run.event == 'push'",
      "github.event.workflow_run.head_branch == 'main'",
      "github.event.workflow_run.head_repository.full_name == github.repository",
      "github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main'",
    ]) {
      expect(text, part).toContain(part);
    }
    // The switch is ANDed with everything else, not ORed: it comes first, before the first "||".
    expect(text.indexOf("vars.SITE_DEPLOY_ENABLED == 'true' &&")).toBeGreaterThan(-1);
    expect(text.indexOf("vars.SITE_DEPLOY_ENABLED")).toBeLessThan(text.indexOf("||"));
  });

  it("the deploy job also waits for the build job's verdict that this is the head of main", () => {
    expect(condition("deploy")).toContain("needs.build.outputs.proceed == 'true'");
    expect(job("deploy")).toMatch(/needs: build/);
  });

  it("builds only the head of main and refuses an older CI run's commit with a notice", () => {
    const build = job("build");
    expect(build).toContain("ref: refs/heads/main");
    expect(build).toContain("git rev-parse HEAD");
    expect(build).toMatch(/\[ "\$CI_RUN_SHA" != "\$head_sha" \]/);
    expect(build).toContain("::notice::");
    expect(build).toContain("proceed=false");
  });

  it("never runs two deploys at once and never cancels a running one; the group sits on the deploy job, not on the workflow", () => {
    expect(code).not.toMatch(/\nconcurrency:/);
    expect(job("deploy")).toMatch(/\n {4}concurrency:\n {6}group: deploy-site\n {6}cancel-in-progress: false/);
    expect(job("build")).not.toContain("concurrency:");
  });

  it("re-checks before anything is written that the built commit is still the head of main, and fails when it cannot tell", () => {
    const deploy = job("deploy");
    const start = deploy.indexOf("id: current");
    expect(start).toBeGreaterThan(-1);
    // The question comes first in the job, before any checkout, and uses the workflow's own token through env: (no anonymous ls-remote).
    expect(deploy.indexOf("steps:")).toBeLessThan(start);
    expect(deploy.slice(deploy.indexOf("steps:"), start)).not.toContain("uses:");
    expect(deploy).toContain("GH_TOKEN: ${{ github.token }}");
    expect(deploy).toContain('gh api "repos/$REPO/commits/main" --jq .sha');
    expect(deploy).toContain("[0-9a-f]{40}");
    expect(deploy).toMatch(/Could not read the head of main\."\n\s+exit 1/);
    expect(deploy).toContain('[ "$main_sha" = "$BUILT_SHA" ]');
    expect(deploy).toContain("current=false");
    expect(deploy).not.toContain("ls-remote");
    // Every later step runs only when current. Steps are the "- " items after the question.
    const later = deploy.slice(start).split(/\n {6}- /).slice(1);
    expect(later.length).toBeGreaterThanOrEqual(6);
    for (const step of later) expect(step, step.split("\n")[0]).toContain("if: steps.current.outputs.current == 'true'");
  });

  it("the deploy job's actions are pinned to full commit SHAs with the version in a comment; the build job keeps its tags", () => {
    const deploy = job("deploy");
    const uses = [...deploy.matchAll(/uses: (\S+)(?: # (v\d+))?/g)];
    expect(uses.length).toBeGreaterThanOrEqual(3);
    for (const [, action, tag] of uses) expect(`${action} # ${tag}`, action).toMatch(/^actions\/[a-z-]+@[0-9a-f]{40} # v\d+$/);
    expect(job("build")).not.toMatch(/uses: \S+@[0-9a-f]{40}/);
  });

  it("lets a re-run of the build job replace its artifact", () => {
    expect(job("build")).toMatch(/uses: actions\/upload-artifact@v7[\s\S]*overwrite: true/);
  });
});

describe("deploy-site.yml: what it may touch", () => {
  it("has read-only repository permissions and no job widens them", () => {
    expect(code).toMatch(/\npermissions:\n\s+contents: read\n/);
    expect(code.match(/permissions:/g)).toHaveLength(1);
  });

  it("names the token in the deploy job only, and in one step only", () => {
    expect(job("build")).not.toMatch(/secrets\./);
    expect(code.match(/secrets\./g)).toEqual(["secrets."]);
    expect(code.match(/secrets\.SITE_DEPLOY_TOKEN/g)).toHaveLength(1);
    expect(job("deploy")).toContain("token: ${{ secrets.SITE_DEPLOY_TOKEN }}");
    expect(code).not.toMatch(/secrets\.GITHUB_TOKEN|secrets: inherit/);
  });

  it("installs no npm package in the deploy job and uses no third-party action", () => {
    const deploy = job("deploy");
    expect(deploy).not.toMatch(/npm (ci|install)|npx |pnpm|yarn/);
    const actions = [...code.matchAll(/uses: ([^\s]+)/g)].map((m) => m[1]);
    expect(actions.length).toBeGreaterThan(3);
    for (const action of actions) expect(action, action).toMatch(/^actions\/[a-z-]+@(v\d+|[0-9a-f]{40})$/);
  });

  it("checks out the source without keeping credentials", () => {
    const checkouts = code.split(/uses: actions\/checkout@/).slice(1);
    const sources = checkouts.filter((block) => !block.split("\n").slice(0, 8).join("\n").includes("repository:"));
    expect(checkouts.length).toBeGreaterThanOrEqual(3);
    expect(sources).toHaveLength(2);
    for (const block of sources) expect(block.split("\n").slice(0, 6).join("\n")).toContain("persist-credentials: false");
  });

  it("puts no ${{ expression }} into a run: script (event text goes through env:)", () => {
    const lines = code.split("\n");
    const scripts: string[] = [];
    lines.forEach((line, i) => {
      const match = /^(\s*)(?:- )?run: (.*)$/.exec(line);
      if (!match) return;
      const indent = (match[1] ?? "").length;
      const body = [match[2] ?? ""];
      for (let j = i + 1; j < lines.length; j++) {
        const next = lines[j] ?? "";
        if (next.trim() !== "" && next.length - next.trimStart().length <= indent + 1) break;
        body.push(next);
      }
      scripts.push(body.join("\n"));
    });
    expect(scripts.length).toBeGreaterThan(5);
    for (const script of scripts) expect(script).not.toContain("${{");
    expect(code).toContain("CI_RUN_SHA: ${{ github.event.workflow_run.head_sha }}");
    expect(code).toContain("SOURCE_SHA: ${{ needs.build.outputs.sha }}");
  });


  it("builds with the relay URL variable only and no test variable", () => {
    expect(code).toContain("PUBLIC_BLAST_RELAY_URL: ${{ vars.BLAST_RELAY_URL }}");
    expect(code).not.toContain("PUBLIC_SYNAPSE_TEST");
  });

  it("checks the build before the hand-over and the handed-over files again before staging", () => {
    expect(job("build")).toContain("npm run deploy:check");
    const deploy = job("deploy");
    expect(deploy.indexOf("check-release-ready.mjs")).toBeGreaterThan(-1);
    expect(deploy.indexOf("check-release-ready.mjs")).toBeLessThan(deploy.indexOf("stage-site.mjs"));
    expect(deploy.indexOf("stage-site.mjs")).toBeLessThan(deploy.indexOf("git push"));
  });

  it("gives both release checks the relay URL, so that their note about it is true", () => {
    const steps = code.split(/\n(?=\s+- )/).filter((step) => /run: .*(deploy:check|check-release-ready\.mjs)/.test(step));
    expect(steps).toHaveLength(2);
    for (const step of steps) expect(step).toContain("PUBLIC_BLAST_RELAY_URL: ${{ vars.BLAST_RELAY_URL }}");
  });

  it("hands the site over with hidden files, and fails when there is nothing", () => {
    const build = job("build");
    expect(build).toContain("include-hidden-files: true");
    expect(build).toContain("if-no-files-found: error");
  });

  it("commits as github-actions[bot] with the message 'Deploy synapse <short sha>', only when something changed, and pushes plainly", () => {
    const deploy = job("deploy");
    expect(deploy).toContain('git config user.name "github-actions[bot]"');
    expect(deploy).toContain('--message "Deploy synapse ${SOURCE_SHA:0:7}"');
    expect(deploy).toContain("git diff --cached --quiet");
    expect(deploy).not.toMatch(/--force|\s-f\s|--no-verify|--amend/);
    expect(deploy).toMatch(/\n\s+git push\n/);
  });

  it("only ever writes to the one repository SynapseBio19/synapse-website", () => {
    expect(code.match(/repository: /g)).toHaveLength(1);
    expect(code).toContain("repository: SynapseBio19/synapse-website");
  });

  it("uses action versions that exist and match the ones ci.yml uses", () => {
    const ci = read(".github/workflows/ci.yml");
    for (const action of ["actions/checkout", "actions/setup-python", "actions/setup-node"]) {
      const inCi = new RegExp(`${action}@(v\\d+)`).exec(ci)?.[1];
      expect(inCi, action).toBeTruthy();
      expect(job("build") + job("deploy"), action).toMatch(new RegExp(`${action}@(${inCi}|[0-9a-f]{40} # ${inCi})`));
    }
  });
});

describe("ci.yml", () => {
  it("runs the Lighthouse gate in the web job after the end-to-end tests", () => {
    const ci = read(".github/workflows/ci.yml");
    expect(ci.indexOf("npm run test:e2e")).toBeGreaterThan(-1);
    expect(ci.indexOf("npm run test:lighthouse")).toBeGreaterThan(ci.indexOf("npm run test:e2e"));
  });
});

describe("package.json", () => {
  it("has the three scripts and the one new dev dependency", () => {
    const pkg = JSON.parse(read("web/package.json")) as { scripts: Record<string, string>; devDependencies: Record<string, string> };
    expect(pkg.scripts["test:lighthouse"]).toBeTruthy();
    expect(pkg.scripts["deploy:stage"]).toContain("stage-site.mjs");
    expect(pkg.scripts["deploy:check"]).toContain("check-release-ready.mjs");
    expect(pkg.devDependencies["@lhci/cli"]).toBeTruthy();
  });
});

describe("lighthouserc.json", () => {
  const rc = JSON.parse(read("web/lighthouserc.json")) as {
    ci: {
      collect: { url: string[]; startServerCommand: string; settings: { preset: string } };
      assert: { assertMatrix: { matchingUrlPattern: string; assertions: Record<string, [string, { minScore: number }]> }[] };
      upload: { target: string };
    };
  };

  it("the runner keeps the reports of both stages and words the foreign-host warning so it cannot hide a real fault", () => {
    const runner = read("web/scripts/lighthouse.mjs");
    expect(runner).toContain('".lighthouse", "reports", name');
    expect(runner).toContain("the page or a program on this computer (for example an ad blocker) requested");
    expect(runner).toContain("check which one it was");
    expect(runner).not.toMatch(/so a program on this computer/);
  });

  it("keeps results local, uses the desktop preset and a port that is not 4321 or 4330", () => {
    expect(rc.ci.upload.target).toBe("filesystem");
    expect(rc.ci.collect.settings.preset).toBe("desktop");
    expect(rc.ci.collect.startServerCommand).toMatch(/--port 4341\b/);
    for (const url of rc.ci.collect.url) expect(url).toMatch(/^http:\/\/127\.0\.0\.1:4341\//);
  });

  it("holds the thresholds: 0.95 everywhere, performance 0.90 on the landing page only; never /app", () => {
    const [all, landing] = rc.ci.assert.assertMatrix;
    expect(all.assertions["categories:accessibility"][1].minScore).toBe(0.95);
    expect(all.assertions["categories:best-practices"][1].minScore).toBe(0.95);
    expect(all.assertions["categories:seo"][1].minScore).toBe(0.95);
    expect(all.assertions["categories:performance"]).toBeUndefined();
    expect(landing.assertions["categories:performance"][1].minScore).toBe(0.9);
    expect(new RegExp(landing.matchingUrlPattern).test("http://127.0.0.1:4341/")).toBe(true);
    expect(new RegExp(landing.matchingUrlPattern).test("http://127.0.0.1:4341/features/")).toBe(false);
    expect(rc.ci.collect.url.some((url) => url.includes("/app"))).toBe(false);
  });

  it("covers every content page under src/pages (the landing page is added by the runner; /app and 404 are not content pages)", () => {
    const routes = (dir: string, prefix: string): string[] =>
      readdirSync(new URL(`../../src/pages/${dir}`, import.meta.url), { withFileTypes: true }).flatMap((entry) =>
        entry.isDirectory() ? routes(`${dir}${entry.name}/`, `${prefix}${entry.name}/`)
          : entry.name.endsWith(".astro") ? [entry.name === "index.astro" ? prefix : `${prefix}${entry.name.replace(/\.astro$/, "")}/`] : []);
    const pages = routes("", "/").filter((route) => !["/app/", "/404/"].includes(route)).sort();
    expect(pages).toContain("/");
    const runner = read("web/scripts/lighthouse.mjs");
    expect(runner).toContain("`--collect.url=${ORIGIN}/`");
    const covered = ["/", ...rc.ci.collect.url.map((url) => url.replace("http://127.0.0.1:4341", ""))].sort();
    expect(covered).toEqual(pages);
  });

});
