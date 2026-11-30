// Which Numista gateway the app uses. By default, the real API with the key from NUMISTA_API_KEY.
// The key is optional: without it the rest of the app works, and Numista calls explain what's missing.
import { log } from "@/observability/log";
import { metrics } from "@/observability/metrics";
import { numistaApi, type NumistaCall } from "./api";
import { NumistaNotConfigured, type NumistaGateway } from "./gateway";
import { recordNumistaRequest } from "./usage";

let current: NumistaGateway | undefined;

export function getNumista(): NumistaGateway {
  if (!current) {
    const apiKey = process.env.NUMISTA_API_KEY?.trim();
    if (!apiKey) return notConfigured;
    // One adapter for the whole process, so its 10-request limit covers every caller.
    current = numistaApi({ apiKey, observe: observeCall });
  }
  return current;
}

/** Counts a finished call in the metrics, and against this month's quota unless it never reached Numista. */
export function observeCall(call: NumistaCall) {
  const m = metrics();
  m.numistaRequests.inc({ operation: call.operation, outcome: call.outcome });
  m.numistaRequestDuration.observe({ operation: call.operation }, call.seconds);
  if (call.outcome === "unreachable") return;
  recordNumistaRequest().catch((error) => log.warn("Couldn't count a Numista request against the quota", { error }));
}

/** Swaps the gateway, e.g. for an in-memory fake in tests. `undefined` goes back to the default. */
export function setNumista(gateway: NumistaGateway | undefined) {
  current = gateway;
}

function missingKey(): never {
  throw new NumistaNotConfigured("Numista isn't set up: the NUMISTA_API_KEY setting is missing.");
}

const notConfigured: NumistaGateway = {
  searchTypes: async () => missingKey(),
  getType: async () => missingKey(),
  getIssues: async () => missingKey(),
};
