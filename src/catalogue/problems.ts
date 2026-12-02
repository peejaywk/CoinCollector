import { json, problem } from "@/lib/http";
import { NumistaError, NumistaNotConfigured, NumistaRateLimited, NumistaTypeNotFound, NumistaUnknownCatalogue } from "@/numista/gateway";
import { HasItems, ImportedReadOnly, InvalidCatalogueEntry, IssueNotFound, TypeNotFound } from "./catalogue";
import { NotFromNumista, NumistaTypeUnusable, TypeAlreadyImported } from "./numista-import";

/** Turns a catalogue error into its HTTP response. Anything else is rethrown. */
export function catalogueProblem(error: unknown): Response {
  if (error instanceof TypeNotFound || error instanceof IssueNotFound) return problem(404, error.message);
  if (error instanceof InvalidCatalogueEntry) return problem(400, error.message);
  if (error instanceof HasItems) return problem(409, error.message);
  if (error instanceof ImportedReadOnly) return problem(409, error.message);
  if (error instanceof TypeAlreadyImported) return json({ error: error.message, typeId: error.typeId }, 409);
  if (error instanceof NumistaTypeUnusable) return problem(422, error.message);
  if (error instanceof NotFromNumista) return problem(409, error.message);
  return numistaProblem(error);
}

/** Turns a Numista gateway error into its HTTP response. Anything else is rethrown. */
export function numistaProblem(error: unknown): Response {
  if (!(error instanceof NumistaError)) throw error;
  if (error instanceof NumistaTypeNotFound) return problem(404, error.message);
  if (error instanceof NumistaUnknownCatalogue) return problem(400, error.message);
  if (error instanceof NumistaRateLimited) return problem(429, error.message);
  if (error instanceof NumistaNotConfigured) return problem(503, error.message);
  // An outage: Numista, not this app, is the server that failed.
  return problem(502, error.message);
}
