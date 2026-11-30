import { IssueNotFound } from "@/catalogue/catalogue";
import { problem } from "@/lib/http";
import { InvalidItem, ItemNotFound } from "./items";

/** Turns a collection error into its HTTP response. Anything else is rethrown. */
export function collectionProblem(error: unknown): Response {
  if (error instanceof ItemNotFound || error instanceof IssueNotFound) return problem(404, error.message);
  if (error instanceof InvalidItem) return problem(400, error.message);
  throw error;
}
