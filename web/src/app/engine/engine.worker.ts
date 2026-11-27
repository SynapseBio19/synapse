// SPDX-License-Identifier: AGPL-3.0-or-later
// Module worker: boots Pyodide, installs the Synapse wheel and the bridge,
// then answers {id, fn, args} through synapse_bridge.dispatch.handle.
import type { WorkerRequest, WorkerResponse } from "./protocol";

const ENGINE_BASE = "/app/engine/";

// Minimal view of the Pyodide API used here.
interface PyodideLike {
  FS: {
    mkdirTree(path: string): void;
    writeFile(path: string, data: Uint8Array): void;
  };
  globals: { set(name: string, value: unknown): void };
  runPythonAsync(code: string): Promise<unknown>;
  runPython(code: string): unknown;
}

const post = (message: WorkerResponse) => self.postMessage(message);

let pyodide: PyodideLike | undefined;

async function fetchBytes(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url} (${response.status})`);
  return new Uint8Array(await response.arrayBuffer());
}

async function boot(): Promise<void> {
  const manifest = await (await fetch(`${ENGINE_BASE}manifest.json`)).json();
  const mod = await import(/* @vite-ignore */ `${ENGINE_BASE}pyodide/pyodide.mjs`);
  const py: PyodideLike = await mod.loadPyodide({ indexURL: `${ENGINE_BASE}pyodide/` });
  py.FS.mkdirTree("/bridge/synapse_bridge");
  py.FS.writeFile("/tmp/synapse.whl", await fetchBytes(`${ENGINE_BASE}${manifest.synapseWheel}`));
  for (const file of manifest.bridgeFiles as string[]) {
    py.FS.writeFile(`/bridge/${file}`, await fetchBytes(`${ENGINE_BASE}${file}`));
  }
  await py.runPythonAsync(`
import json, site, sys, zipfile
zipfile.ZipFile("/tmp/synapse.whl").extractall(site.getsitepackages()[0])
sys.path.insert(0, "/bridge")
import synapse_bridge
from synapse_bridge.dispatch import handle as _handle

def _call(text):
    return json.dumps(_handle(json.loads(text)))
`);
  pyodide = py;
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;
  try {
    if (request.kind === "boot") {
      const t0 = performance.now();
      await boot();
      post({ id: request.id, kind: "booted", ready_s: (performance.now() - t0) / 1000 });
      return;
    }
    if (!pyodide) throw new Error("The engine is not booted.");
    pyodide.globals.set(
      "_request_text",
      JSON.stringify({ id: request.id, fn: request.fn, args: JSON.parse(request.args) }),
    );
    const json = pyodide.runPython("_call(_request_text)") as string;
    post({ id: request.id, kind: "result", json });
  } catch (error) {
    // handle() never raises for a Python error, so this is Pyodide itself failing: the page restarts the worker.
    post({ id: request.id, kind: "fatal", message: error instanceof Error ? error.message : String(error) });
  }
};
