// SPDX-License-Identifier: AGPL-3.0-or-later
// Runs the characterization scenarios of the unchanged Synapse wheel inside
// Pyodide (under Node) and compares each result with the committed snapshots.
// Exit 0 only if every scenario is identical except those listed in
// expected_differences.json. `--self-check` mutates a copy of one snapshot
// inside the Pyodide file system and must therefore fail.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadPyodide } from "pyodide";

const here = dirname(fileURLToPath(import.meta.url));
const web = join(here, "..", "..");
const repo = join(web, "..");
const engine = join(web, "public", "app", "engine");
const selfCheck = process.argv.includes("--self-check");
const expectedDiffs = JSON.parse(readFileSync(join(here, "expected_differences.json"), "utf8"));

const manifest = JSON.parse(readFileSync(join(engine, "manifest.json"), "utf8"));
const wheel = readFileSync(join(engine, manifest.synapseWheel));

const py = await loadPyodide();
py.FS.mkdirTree("/repo");
py.FS.mount(py.FS.filesystems.NODEFS, { root: repo }, "/repo");
py.FS.writeFile("/tmp/synapse.whl", wheel);

const script = `
import sys, zipfile, site, json, platform
sys.dont_write_bytecode = True  # never write __pycache__ into the mounted repository
sp = site.getsitepackages()[0]
zipfile.ZipFile("/tmp/synapse.whl").extractall(sp)
sys.path.append("/repo")
import analyses, core
assert "site-packages" in analyses.__file__, analyses.__file__
from pathlib import Path
from tests import characterization as C
from tests.test_characterization import _first_difference

SELF_CHECK = ${selfCheck ? "True" : "False"}

def mutate(value):
    """Change the first leaf found; returns (new_value, changed)."""
    if isinstance(value, dict):
        for k in value:
            new, ok = mutate(value[k])
            if ok:
                value[k] = new
                return value, True
    elif isinstance(value, list):
        for i, item in enumerate(value):
            new, ok = mutate(item)
            if ok:
                value[i] = new
                return value, True
    elif isinstance(value, bool):
        return (not value), True
    elif isinstance(value, (int, float)):
        return value + 1, True
    elif isinstance(value, str):
        return value + "X", True
    return value, False

mutated = {}
report = {"python": platform.python_version(), "sections": {}}
for name, fn in [(n, f) for secs in C.SECTIONS.values() for n, f in secs.items()]:
    try:
        actual = json.loads(json.dumps(fn(), sort_keys=True))
    except Exception as exc:
        report["sections"][name] = {"error": repr(exc)[-300:]}
        continue
    expected = json.loads(C.snapshot_for(name).read_text(encoding="utf-8"))[name]
    if SELF_CHECK and not mutated and name != "blast":
        # Mutate a copy of the snapshot in the Pyodide file system only.
        first = sorted(expected)[0]
        expected[first], _ = mutate(expected[first])
        copy = Path("/tmp/selfcheck_" + name + ".json")
        copy.write_text(json.dumps({name: expected}), encoding="utf-8")
        expected = json.loads(copy.read_text(encoding="utf-8"))[name]
        mutated[name] = first
    diffs = []
    notes = []
    if sorted(actual) != sorted(expected):
        notes.append("scenario keys differ: missing=%s extra=%s" % (sorted(set(expected) - set(actual))[:5], sorted(set(actual) - set(expected))[:5]))
    missing = 0
    for key in sorted(expected):
        if key not in actual:
            missing += 1
            continue
        d = _first_difference(actual[key], expected[key], key)
        if d:
            diffs.append([key, d])
    report["sections"][name] = {"scenarios": len(expected), "differences": diffs, "missing": missing, "notes": notes}
json.dumps(report)
`;

let report;
try {
  report = JSON.parse(await py.runPythonAsync(script));
} catch (e) {
  console.error("Pyodide run failed:\n" + String(e.message).split("\n").slice(-12).join("\n"));
  process.exit(1);
}

let total = 0;
let identical = 0;
const unexpected = [];
const listedSeen = [];
const notes = [];
for (const [section, r] of Object.entries(report.sections)) {
  if (r.error) {
    console.log(`${section}: ERROR ${r.error}`);
    unexpected.push(`${section}: ${r.error}`);
    continue;
  }
  const listed = expectedDiffs[section] || {};
  const differing = new Set(r.differences.map(([k]) => k));
  const same = r.scenarios - r.differences.length - r.missing;
  console.log(`${section}: ${r.scenarios} scenarios, ${same} identical`);
  total += r.scenarios;
  identical += same;
  for (const n of r.notes) unexpected.push(`${section}: ${n}`);
  for (const [key, d] of r.differences) {
    if (key in listed) listedSeen.push(`${section}/${key}: ${d}`);
    else unexpected.push(`${section}/${key}: ${d}`);
  }
  for (const key of Object.keys(listed)) {
    if (!differing.has(key)) notes.push(`NOTE: ${section}/${key} is listed as an expected difference but is now identical`);
  }
}
console.log(`\nTotal: ${total} scenarios, ${identical} identical, ${listedSeen.length} listed differences, ${unexpected.length} unexpected`.replace("\n", "\n"));
for (const l of listedSeen) console.log(`  expected difference: ${l}`);
for (const n of notes) console.log(n);
if (unexpected.length) {
  console.log("\nUNEXPECTED DIFFERENCES:");
  for (const u of unexpected) console.log(`  ${u}`);
  process.exit(1);
}
