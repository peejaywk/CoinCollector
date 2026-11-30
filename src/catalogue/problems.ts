import { problem } from "@/lib/http";
import { HasItems, InvalidCatalogueEntry, IssueNotFound, TypeNotFound } from "./catalogue";

/** Turns a catalogue error into its HTTP response. Anything else is rethrown. */
export function catalogueProblem(error: unknown): Response {
  if (error instanceof TypeNotFound || error instanceof IssueNotFound) return problem(404, error.message);
  if (error instanceof InvalidCatalogueEntry) return problem(400, error.message);
  if (error instanceof HasItems) return problem(409, error.message);
  throw error;
}
