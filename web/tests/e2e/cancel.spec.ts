// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "@playwright/test";

test("cancel stops a long run, restores the session and the engine keeps working", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/app?test=1");
  await expect(page.locator('[data-testid="engine-status"]')).toHaveText("ready", { timeout: 30_000 });
  const puc = await (await page.request.get("/app/examples/pUC19.fasta")).text();

  const result = await page.evaluate(async (pucText) => {
    const engine = (window as any).__engine;
    // Seeded generator (mulberry32) for a reproducible 2-Mb sequence.
    let seed = 12345;
    const rand = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const parts: string[] = [];
    for (let i = 0; i < 2_000_000; i += 1) parts.push("ACGT"[Math.floor(rand() * 4)]);
    const big = ">random\n" + parts.join("") + "\n";

    await engine.call("load_text", { filename: "pUC19.fasta", text: pucText });
    await engine.call("load_text", { filename: "random.fasta", text: big });
    await engine.call("select_record", { index: 1 });
    // The session store arrives in a later task: hand the state over explicitly.
    engine.setRestoreState(await engine.call("session_state"));
    const before = (await engine.call("session_state")).records.length;

    const long = engine.call("run_overview").then(() => "finished", (e: any) => e.kind);
    const statuses: string[] = [engine.status];
    engine.onStatus((s: string) => statuses.push(s));
    await new Promise((r) => setTimeout(r, 300));
    const cancelling = engine.cancel();
    const outcome = await long;
    await cancelling;

    const after = (await engine.call("session_state")).records.length;
    await engine.call("select_record", { index: 0 });
    const view = await engine.call("run_orfs", { genetic_code: 11 });
    return { outcome, before, after, orf: view.data.orfs[0].length, statuses };
  }, puc);

  expect(result.outcome).toBe("cancelled");
  expect(result.statuses).toContain("restarting");
  await expect.poll(() => page.evaluate(() => (window as any).__engine.status)).toBe("ready");
  expect(result.before).toBe(2);
  expect(result.after).toBe(result.before);
  expect(result.orf).toBe(861);
});
