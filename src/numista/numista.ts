// Which Numista gateway the app uses. By default, the real API with the key from NUMISTA_API_KEY.
// The key is optional: without it the rest of the app works, and Numista calls explain what's missing.
import { numistaApi } from "./api";
import { NumistaNotConfigured, type NumistaGateway } from "./gateway";

let current: NumistaGateway | undefined;

export function getNumista(): NumistaGateway {
  if (!current) {
    const apiKey = process.env.NUMISTA_API_KEY?.trim();
    if (!apiKey) return notConfigured;
    // One adapter for the whole process, so its 10-request limit covers every caller.
    current = numistaApi({ apiKey });
  }
  return current;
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
