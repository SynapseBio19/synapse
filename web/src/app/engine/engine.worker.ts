// SPDX-License-Identifier: AGPL-3.0-or-later
// Module worker: boots Pyodide, installs the Synapse wheel and the bridge,
// then answers {id, fn, args} through synapse_bridge.dispatch.handle.
import type { WorkerRequest, WorkerResponse } from "./protocol";
import { bootPyodide, type PyodideLike } from "./workerBoot";

const post = (message: WorkerResponse) => self.postMessage(message);

let pyodide: PyodideLike | undefined;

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
