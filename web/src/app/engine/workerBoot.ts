// SPDX-License-Identifier: AGPL-3.0-or-later
// The boot both workers share: Pyodide, the Synapse wheel and the bridge from /app/engine/, then the network transport.
import { networkEndpoints } from "./endpoints";

const ENGINE_BASE = "/app/engine/";

// Minimal view of the Pyodide API used here.
export interface PyodideLike {
  FS: {
    mkdirTree(path: string): void;
    writeFile(path: string, data: Uint8Array): void;
  };
  globals: { set(name: string, value: unknown): void };
  runPythonAsync(code: string): Promise<unknown>;
  runPython(code: string): unknown;
}

async function fetchBytes(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url} (${response.status})`);
  return new Uint8Array(await response.arrayBuffer());
}

export async function bootPyodide(): Promise<PyodideLike> {
  const manifest = await (await fetch(`${ENGINE_BASE}manifest.json`)).json();
  const mod = await import(/* @vite-ignore */ `${ENGINE_BASE}pyodide/pyodide.mjs`);
  const py: PyodideLike = await mod.loadPyodide({ indexURL: `${ENGINE_BASE}pyodide/` });
  py.FS.mkdirTree("/bridge/synapse_bridge");
  py.FS.writeFile("/tmp/synapse.whl", await fetchBytes(`${ENGINE_BASE}${manifest.synapseWheel}`));
  for (const file of manifest.bridgeFiles as string[]) {
    py.FS.writeFile(`/bridge/${file}`, await fetchBytes(`${ENGINE_BASE}${file}`));
  }
  py.globals.set("_endpoints_json", JSON.stringify(networkEndpoints()));
  await py.runPythonAsync(`
import json, site, sys, zipfile
zipfile.ZipFile("/tmp/synapse.whl").extractall(site.getsitepackages()[0])
sys.path.insert(0, "/bridge")
import synapse_bridge
from synapse_bridge.dispatch import handle_text as _call
from synapse_bridge import net_transport
net_transport.install_transport(net_transport.pyodide_open_request, json.loads(_endpoints_json))
`);
  return py;
}
