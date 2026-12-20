// SPDX-License-Identifier: AGPL-3.0-or-later
// Makes tests/fixtures/media/test-film.webm: a 2-second, 640x360, silent test film for the hero film slot (tests/e2e/hero.spec.ts).
// The owner's real film does not exist yet. How it is made: the installed Edge (PW_CHANNEL, default msedge) draws a canvas animation
// and the page's own MediaRecorder records the canvas stream as VP8 WebM. Playwright's `recordVideo` is not used because it needs an
// ffmpeg build that is not installed (and nothing is downloaded for this). MediaRecorder writes a WebM without a duration, so this
// script adds the Duration element to the file's Info block (the only change to the bytes), which makes the file report its length
// and seek like a normal film. Run: `node tests/fixtures/media/make-test-film.mjs` from web/. The result is committed (< 200 kB);
// The renderer needs --disable-gpu, otherwise the canvas stream delivers no frames. The film is test data only and is never part of the production build (it lives outside public/).
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const SECONDS = 2;
const OUT = fileURLToPath(new URL("./test-film.webm", import.meta.url));

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || "msedge", args: ["--disable-gpu"] });
try {
  const page = await browser.newPage();
  const base64 = await page.evaluate(async (seconds) => {
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 360;
    document.body.append(canvas);
    const ctx = canvas.getContext("2d");
    const start = performance.now();
    const stream = canvas.captureStream(30);
    const track = stream.getVideoTracks()[0];
    const draw = () => {
      const t = Math.min((performance.now() - start) / (seconds * 1000), 1);
      const gradient = ctx.createLinearGradient(0, 0, 640, 360);
      gradient.addColorStop(0, "#0b1220");
      gradient.addColorStop(1, `hsl(${190 + 40 * t} 70% ${14 + 10 * t}%)`);
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 640, 360);
      ctx.fillStyle = "#22d3ee";
      ctx.beginPath();
      ctx.arc(60 + 520 * t, 180 + 90 * Math.sin(t * Math.PI * 4), 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#e6edf7";
      ctx.font = "32px sans-serif";
      ctx.fillText(`test film ${(t * seconds).toFixed(1)} s`, 24, 48);
      track.requestFrame?.();
    };
    // A timer, not requestAnimationFrame: a page nobody sees may not get animation frames.
    const timer = setInterval(draw, 33);
    draw();
    const recorder = new MediaRecorder(stream, { mimeType: "video/webm;codecs=vp8", videoBitsPerSecond: 150_000 });
    const chunks = [];
    recorder.ondataavailable = (event) => chunks.push(event.data);
    const stopped = new Promise((resolve) => { recorder.onstop = resolve; });
    recorder.start(200);
    await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
    recorder.stop();
    clearInterval(timer);
    await stopped;
    const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer());
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(binary);
  }, SECONDS);
  writeFileSync(OUT, withDuration(Buffer.from(base64, "base64"), SECONDS * 1000));
} finally {
  await browser.close();
}

/** Reads an EBML variable-length integer at `at`: {value, length}; `unknown` for the all-ones "unknown size" value. */
function vint(buf, at, keepMarker = false) {
  let length = 1;
  while (length <= 8 && !(buf[at] & (0x80 >> (length - 1)))) length++;
  let value = keepMarker ? buf[at] : buf[at] & (0xff >> length);
  let ones = (buf[at] & (0xff >> length)) === (0xff >> length);
  for (let i = 1; i < length; i++) { value = value * 256 + buf[at + i]; ones &&= buf[at + i] === 0xff; }
  return { value, length, unknown: !keepMarker && ones };
}

/** Adds <Duration> (milliseconds, TimecodeScale 1 ms) to the Info block of a MediaRecorder WebM if it has none. */
function withDuration(buf, millis) {
  const id = (at) => vint(buf, at, true).value;
  let at = 0;
  // EBML header, then the Segment; inside the Segment, find Info (0x1549A966).
  const header = vint(buf, 0, true);
  at += header.length;
  const headerSize = vint(buf, at);
  at += headerSize.length + headerSize.value;
  const segment = vint(buf, at, true);
  const segmentSize = vint(buf, at + segment.length);
  const segmentDataStart = at + segment.length + segmentSize.length;
  at = segmentDataStart;
  while (at < buf.length) {
    const elementId = id(at);
    const idLength = vint(buf, at, true).length;
    const size = vint(buf, at + idLength);
    const dataStart = at + idLength + size.length;
    if (elementId === 0x1549a966) {
      const info = buf.subarray(dataStart, dataStart + size.value);
      if (info.includes(Buffer.from([0x44, 0x89]))) return buf; // already has a Duration
      const duration = Buffer.alloc(11);
      duration.writeUInt8(0x44, 0);
      duration.writeUInt8(0x89, 1);
      duration.writeUInt8(0x88, 2); // size 8
      duration.writeDoubleBE(millis, 3);
      const newSize = size.value + duration.length;
      if (newSize >= 0x3fff) throw new Error("Info block unexpectedly large");
      const sizeBytes = Buffer.from([0x40 | (newSize >> 8), newSize & 0xff]); // two-byte size, keeps the field the same width or wider
      const before = buf.subarray(0, at + idLength);
      let grow = sizeBytes.length - size.length;
      const result = Buffer.concat([before, sizeBytes, buf.subarray(dataStart, dataStart + size.value), duration, buf.subarray(dataStart + size.value)]);
      if (!segmentSize.unknown) {
        // Fix the Segment's size field (keep its width).
        const total = segmentSize.value + duration.length + grow;
        for (let i = segmentSize.length - 1, v = total; i >= 0; i--, v = Math.floor(v / 256)) result[segmentDataStart - segmentSize.length + i] = i === 0 ? (v & (0xff >> segmentSize.length)) | (0x80 >> (segmentSize.length - 1)) : v & 0xff;
      }
      return result;
    }
    if (size.unknown) throw new Error("Unknown-size element before Info");
    at = dataStart + size.value;
  }
  throw new Error("No Info block found");
}
