// SPDX-License-Identifier: AGPL-3.0-or-later
import type { NoticeItem } from "./modules";

/** Append a notice unless an identical one (same level and text) is already shown. */
export function addNotice(list: NoticeItem[], notice: NoticeItem): NoticeItem[] {
  if (list.some((n) => n.level === notice.level && n.text === notice.text)) return list;
  return [...list, notice];
}

export function dismissNotice(list: NoticeItem[], notice: NoticeItem): NoticeItem[] {
  return list.filter((n) => n !== notice && !(n.level === notice.level && n.text === notice.text));
}

/** Run a cancel; a failure (for example a failed restore) becomes an ERROR notice. */
export async function cancelWithNotice(
  client: { cancel(): Promise<unknown> } | null,
  list: NoticeItem[],
): Promise<NoticeItem[]> {
  try {
    await client?.cancel();
    return list;
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    return addNotice(list, { level: "error", text });
  }
}
