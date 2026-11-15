// Tiny levelled logger. Every line is scrubbed of known secrets and anything shaped like a Discord token,
// so a stray `log.info(config)` or an error message containing a header can never leak them.
const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
const TOKEN_RE = /[A-Za-z0-9_-]{23,28}\.[A-Za-z0-9_-]{6,7}\.[A-Za-z0-9_-]{27,}/g;
const MAX_LINE = 4000;

function stringify(value) {
  if (value instanceof Error) return value.stack || `${value.name}: ${value.message}`;
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

/**
 * createLogger({ level, secrets, scope, sink }) -> { debug, info, warn, error, child(scope) }
 * sink(levelNumber, line) defaults to stdout (debug/info) and stderr (warn/error).
 */
export function createLogger({ level = 'info', secrets = [], scope = '', sink } = {}) {
  const min = LEVELS[level] ?? LEVELS.info;
  const secretList = secrets.filter((s) => typeof s === 'string' && s.length >= 8);
  const out =
    sink ?? ((lvl, line) => (lvl >= LEVELS.warn ? process.stderr : process.stdout).write(`${line}\n`));

  const redact = (text) => {
    let t = text;
    for (const s of secretList) t = t.split(s).join('[redacted]');
    return t.replace(TOKEN_RE, '[redacted-token]');
  };

  const write = (name, args) => {
    if (LEVELS[name] < min) return;
    let body = redact(args.map(stringify).join(' '));
    if (body.length > MAX_LINE) body = `${body.slice(0, MAX_LINE)}...`;
    out(LEVELS[name], `${new Date().toISOString()} ${name.toUpperCase().padEnd(5)} ${scope ? `[${scope}] ` : ''}${body}`);
  };

  return {
    level,
    debug: (...a) => write('debug', a),
    info: (...a) => write('info', a),
    warn: (...a) => write('warn', a),
    error: (...a) => write('error', a),
    child: (sub) => createLogger({ level, secrets: secretList, scope: scope ? `${scope}:${sub}` : sub, sink }),
  };
}

/** A logger that drops everything (tests). Pass a sink to capture lines instead. */
export const silentLogger = createLogger({ sink: () => {} });
