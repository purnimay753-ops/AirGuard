/** Shared scheduler status (separate module to avoid an import cycle). */
export const schedulerState = {
  started: false,
  running: false,
  lastRunStartedAt: null as Date | null,
  lastRunFinishedAt: null as Date | null,
  nextRunAt: null as Date | null,
};
