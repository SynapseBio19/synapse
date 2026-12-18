// SPDX-License-Identifier: AGPL-3.0-or-later
export interface DeviceEnv {
  width: number;
  height: number;
  anyFinePointer: boolean;
}

/**
 * The analysis workbench needs a large screen and a mouse or trackpad: width >= 700 px, height >= 480 px and a fine
 * pointer. The height floor is low on purpose: a 1366x768 laptop screen leaves only about 650 px of inner height once the
 * browser's own bars are subtracted, and a phone in landscape (844x390) must still count as a phone. The public site's
 * CSS uses the matching rule: `@media (max-width: 699px), (max-height: 479px), not (any-pointer: fine)`.
 */
export function isComputer(env: DeviceEnv): boolean {
  return env.width >= 700 && env.height >= 480 && env.anyFinePointer;
}

/** Read the live environment; only call in the browser. */
export function readDeviceEnv(): DeviceEnv {
  return {
    width: window.innerWidth,
    height: window.innerHeight,
    anyFinePointer: window.matchMedia("(any-pointer: fine)").matches,
  };
}
