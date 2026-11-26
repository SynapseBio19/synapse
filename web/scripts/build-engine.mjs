// SPDX-License-Identifier: AGPL-3.0-or-later
// Assembles the self-hosted engine: the Synapse wheel, Pyodide, the Python
// bridge sources, the example files and manifest.json.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const web = join(dirname(fileURLToPath(import.meta.url)), "..");
const engine = join(web, "public", "app", "engine");
const examples = join(web, "public", "app", "examples");
const python = process.env.PYTHON || "python";

rmSync(engine, { recursive: true, force: true });
rmSync(examples, { recursive: true, force: true });
mkdirSync(engine, { recursive: true });
mkdirSync(examples, { recursive: true });

// 1. The Synapse wheel (no dependencies; the engine is standard-library only).
execFileSync(python, ["-m", "pip", "wheel", "..", "--no-deps", "-w", "public/app/engine"], {
  cwd: web,
  stdio: "inherit",
});
const wheels = readdirSync(engine).filter((f) => /^synapse_gen-.*\.whl$/.test(f));
if (wheels.length !== 1) throw new Error(`expected exactly one synapse_gen wheel, found: ${wheels}`);
const synapseWheel = wheels[0];
const synapseVersion = synapseWheel.split("-")[1];

// 2. Pyodide runtime files, copied from the pinned npm package.
const pyodideSrc = join(web, "node_modules", "pyodide");
const pyodideDst = join(engine, "pyodide");
mkdirSync(pyodideDst, { recursive: true });
for (const f of ["pyodide.mjs", "pyodide.asm.mjs", "pyodide.asm.wasm", "python_stdlib.zip", "pyodide-lock.json"]) {
  cpSync(join(pyodideSrc, f), join(pyodideDst, f));
}
const pyodideVersion = JSON.parse(readFileSync(join(pyodideSrc, "package.json"), "utf8")).version;

// 3. The Python bridge (may not exist yet).
const bridgeSrc = join(web, "engine", "synapse_bridge");
const bridgeFiles = [];
if (existsSync(bridgeSrc)) {
  const bridgeDst = join(engine, "synapse_bridge");
  mkdirSync(bridgeDst, { recursive: true });
  for (const f of readdirSync(bridgeSrc).filter((n) => n.endsWith(".py")).sort()) {
    cpSync(join(bridgeSrc, f), join(bridgeDst, f));
    bridgeFiles.push(`synapse_bridge/${f}`);
  }
}

// 4. Example files.
const examplesSrc = join(web, "..", "data", "examples");
for (const f of readdirSync(examplesSrc).filter((n) => n.endsWith(".fasta"))) {
  cpSync(join(examplesSrc, f), join(examples, f));
}

// 5. Manifest.
const manifest = { synapseWheel, synapseVersion, pyodideVersion, bridgeFiles };
writeFileSync(join(engine, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log("engine manifest:", manifest);
