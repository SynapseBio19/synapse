// SPDX-License-Identifier: AGPL-3.0-or-later
// Module worker for network work: the engine worker's boot and protocol, with no session to restore. Its requests
// go out through the transport (a synchronous XMLHttpRequest, valid in a worker) installed at boot.
import type { WorkerRequest, WorkerResponse } from "./protocol";
import { bootPyodide, type PyodideLike } from "./workerBoot";

const post = (message: WorkerResponse) => self.postMessage(message);

let pyodide: PyodideLike | undefined;

/**
 * Test builds only: runs `pyodide_open_request` for a request and reports the reply, or the kind of error the
 * transport raised, so the browser behaviour of the transport can be checked against a local server.
 */
function openRequestProbe(py: PyodideLike, args: unknown): string {
  py.globals.set("_probe_args", JSON.stringify(args));
  return py.runPython(`
import base64, json
from synapse_bridge.net_transport import _make_urlopen, pyodide_open_request
import urllib.error
_a = json.loads(_probe_args)
_open = _make_urlopen(pyodide_open_request, {})
try:
    with _open(_a["url"], timeout=_a.get("timeout", 5)) as _r:
        _out = {"status": _r.status, "headers": dict(_r.headers.items()), "body": base64.b64encode(_r.read()).decode()}
except urllib.error.HTTPError as _e:
    _out = {"error": "HTTPError", "status": _e.code, "headers": dict(_e.headers.items()), "body": base64.b64encode(_e.read()).decode()}
except urllib.error.URLError as _e:
    _out = {"error": "URLError", "reason": str(_e.reason)}
except TimeoutError as _e:
    _out = {"error": "TimeoutError"}
json.dumps(_out)
`) as string;
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;
  try {
    if (request.kind === "boot") {
      const t0 = performance.now();
      pyodide = await bootPyodide();
      post({ id: request.id, kind: "booted", ready_s: (performance.now() - t0) / 1000 });
      return;
    }
    if (!pyodide) throw new Error("The engine is not booted.");
    // A static `import.meta.env` access: a production build replaces it by a constant and drops this branch and the probe.
    if (import.meta.env.PUBLIC_SYNAPSE_TEST_BUILD === "1" && request.fn === "__open_request") {
      post({ id: request.id, kind: "result", json: JSON.stringify({ id: request.id, ok: JSON.parse(openRequestProbe(pyodide, JSON.parse(request.args))) }) });
      return;
    }
    pyodide.globals.set(
      "_request_text",
      JSON.stringify({ id: request.id, fn: request.fn, args: JSON.parse(request.args) }),
    );
    const json = pyodide.runPython("_call(_request_text)") as string;
    post({ id: request.id, kind: "result", json });
  } catch (error) {
    post({ id: request.id, kind: "fatal", message: error instanceof Error ? error.message : String(error) });
  }
};
