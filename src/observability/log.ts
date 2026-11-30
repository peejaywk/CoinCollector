// Structured logs: one JSON object per line on stdout, which the cluster's log collector reads.
//
// Every line carries the request id of the HTTP request it was written for, when there is one
// (see ./http.ts), so all the lines for one request can be found together.
//
// Secrets never reach a log line: fields whose names suggest a credential (token, secret,
// password, API key, cookie, authorization, ...) are replaced with "[redacted]", however deep
// they sit, and a password inside a connection string is masked wherever it appears.
import { AsyncLocalStorage } from "node:async_hooks";

export type LogLevel = "debug" | "info" | "warn" | "error" | "fatal";
export type LogFields = Record<string, unknown>;

type RequestContext = { requestId: string };

// Kept on globalThis: Next.js bundles instrumentation, the proxy and the routes separately, and
// each would otherwise get its own copy, so the request id set in one would be invisible in another.
const contextKey = Symbol.for("coincollector.requestContext");
const global = globalThis as { [contextKey]?: AsyncLocalStorage<RequestContext> };
const requestContext = (global[contextKey] ??= new AsyncLocalStorage<RequestContext>());

/** Makes `requestId` the request id for the rest of this request's work (see ./http.ts). */
export function enterRequest(requestId: string) {
  requestContext.enterWith({ requestId });
}

/** The id of the HTTP request being served, if any. */
export function currentRequestId(): string | undefined {
  return requestContext.getStore()?.requestId;
}

export const REDACTED = "[redacted]";
const SECRET_KEY = /authorization|cookie|token|secret|passw(or)?d|api[-_]?key|jwt|assertion|credential|private[-_]?key/i;
// postgres://user:password@host → postgres://user:[redacted]@host
const URL_PASSWORD = /(\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@]+:)[^\s@/]+@/gi;

/** A copy of `value` that's safe to log: secrets redacted, errors turned into plain objects. */
export function redact(value: unknown, depth = 0): unknown {
  if (typeof value === "string") return value.replace(URL_PASSWORD, `$1${REDACTED}@`);
  if (value === null || typeof value !== "object") return value;
  if (depth > 8) return "[too deep]";
  if (value instanceof Error) {
    const error: LogFields = { name: value.name, message: value.message };
    if (value.stack) error.stack = value.stack;
    const code = (value as { code?: unknown }).code;
    if (code !== undefined) error.code = code;
    if (value.cause !== undefined) error.cause = value.cause;
    return redact(error, depth + 1);
  }
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  const out: LogFields = {};
  for (const [key, v] of Object.entries(value)) {
    out[key] = SECRET_KEY.test(key) ? REDACTED : redact(v, depth + 1);
  }
  return out;
}

function write(level: LogLevel, msg: string, fields: LogFields = {}) {
  const requestId = currentRequestId();
  const line = {
    time: new Date().toISOString(),
    level,
    msg: redact(msg),
    ...(requestId ? { requestId } : {}),
    ...(redact(fields) as LogFields),
  };
  console.log(JSON.stringify(line));
}

export const log = {
  debug: (msg: string, fields?: LogFields) => write("debug", msg, fields),
  info: (msg: string, fields?: LogFields) => write("info", msg, fields),
  warn: (msg: string, fields?: LogFields) => write("warn", msg, fields),
  error: (msg: string, fields?: LogFields) => write("error", msg, fields),
  fatal: (msg: string, fields?: LogFields) => write("fatal", msg, fields),
};
