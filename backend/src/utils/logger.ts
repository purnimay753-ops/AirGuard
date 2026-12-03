type Level = 'debug' | 'info' | 'warn' | 'error';

function log(level: Level, message: string, extra?: unknown) {
  const line = `${new Date().toISOString()} [${level.toUpperCase()}] ${message}`;
  const out = level === 'error' || level === 'warn' ? console.error : console.log;
  if (extra === undefined) out(line);
  else if (extra instanceof Error) out(line, '\n', extra.stack ?? extra.message);
  else out(line, extra);
}

/** Minimal structured logger. Swap for pino/winston in production if needed. */
export const logger = {
  debug: (msg: string, extra?: unknown) => {
    if (process.env.NODE_ENV === 'development') log('debug', msg, extra);
  },
  info: (msg: string, extra?: unknown) => log('info', msg, extra),
  warn: (msg: string, extra?: unknown) => log('warn', msg, extra),
  error: (msg: string, extra?: unknown) => log('error', msg, extra),
};
