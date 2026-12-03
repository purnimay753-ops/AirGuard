/** Tiny app-wide signal so the sidebar's unread badge refreshes after alerts change. */
const ALERTS_CHANGED = 'airguard:alerts-changed';

export const notifyAlertsChanged = () => window.dispatchEvent(new Event(ALERTS_CHANGED));

export function onAlertsChanged(handler: () => void) {
  window.addEventListener(ALERTS_CHANGED, handler);
  return () => window.removeEventListener(ALERTS_CHANGED, handler);
}

/** Download rows as a CSV file (values are quoted so commas/quotes are safe). */
export function downloadCsv(filename: string, header: string[], rows: (string | number | null)[][]) {
  const escape = (v: string | number | null) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [header, ...rows].map((r) => r.map(escape).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
