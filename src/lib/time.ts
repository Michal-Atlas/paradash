const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });

/** “edited just now”, “edited 5 minutes ago”, “edited yesterday”; a week or more ago: the date */
export function lastEdited(when: number, now = Date.now()): string {
  const s = (now - when) / 1000;
  if (s < 45) return 'edited just now';
  if (s < 3600) return 'edited ' + rtf.format(-Math.max(1, Math.round(s / 60)), 'minute');
  if (s < 86400) return 'edited ' + rtf.format(-Math.round(s / 3600), 'hour');
  if (s < 7 * 86400) return 'edited ' + rtf.format(-Math.round(s / 86400), 'day');
  return 'edited ' + new Date(when).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}
