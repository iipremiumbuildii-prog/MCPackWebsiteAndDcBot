// Globals the Bedrock script runtime provides that are not in lib ES2022 (and nothing more -
// no DOM, no TextEncoder, no fetch, no setTimeout: using those must stay a type error).
declare var console: {
    log(...data: unknown[]): void;
    info(...data: unknown[]): void;
    warn(...data: unknown[]): void;
    error(...data: unknown[]): void;
};
