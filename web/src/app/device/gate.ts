// SPDX-License-Identifier: AGPL-3.0-or-later
export interface DeviceEnv {
  width: number;
  height: number;
  anyFinePointer: boolean;
}

/** The analysis workbench needs a large screen and a mouse or trackpad. */
export function isComputer(env: DeviceEnv): boolean {
  return Math.min(env.width, env.height) >= 700 && env.anyFinePointer;
}

/** Read the live environment; only call in the browser. */
export function readDeviceEnv(): DeviceEnv {
  return {
    width: window.innerWidth,
    height: window.innerHeight,
    anyFinePointer: window.matchMedia("(any-pointer: fine)").matches,
  };
}
