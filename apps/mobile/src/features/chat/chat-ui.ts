/** Display helpers for chat. Only formatting: the server sends the facts. */

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

/** "14:05" today, "Yesterday", "Mon", or "3 Dec" in the chat list. */
export function listTime(iso: string, now = new Date()) {
  const d = new Date(iso);
  if (sameDay(d, now)) return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (sameDay(d, y)) return 'Yesterday';
  if (now.getTime() - d.getTime() < 6 * 86_400_000) {
    return d.toLocaleDateString('en-GB', { weekday: 'short' });
  }
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

/** A day separator in a chat: "Today", "Yesterday" or "Mon 3 Dec". */
export function dayLabel(iso: string, now = new Date()) {
  const d = new Date(iso);
  if (sameDay(d, now)) return 'Today';
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (sameDay(d, y)) return 'Yesterday';
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}

export const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

/** Unsend is offered within this window; the server still decides (UNSEND_WINDOW_PASSED). */
export function withinUnsendWindow(iso: string, minutes: number, now = Date.now()) {
  return now - Date.parse(iso) < minutes * 60_000;
}
