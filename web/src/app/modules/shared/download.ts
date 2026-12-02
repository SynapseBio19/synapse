// SPDX-License-Identifier: AGPL-3.0-or-later
// Downloads are made in the page from text the engine produced: nothing leaves the browser.

/**
 * Saves `text` as a file called `filename` through a Blob URL (the browser's own download). The URL is created and
 * revoked once per call, right after the click has started the download.
 */
export function downloadText(filename: string, text: string | string[], mime: string): void {
  // Parts: a report of several hundred MB is never joined into one JavaScript string (V8 refuses beyond ~512M characters).
  const url = URL.createObjectURL(new Blob(Array.isArray(text) ? text : [text], { type: mime }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    // The download has been started by the click; the URL is not needed any more.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}
