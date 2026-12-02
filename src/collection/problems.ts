import { IssueNotFound } from "@/catalogue/catalogue";
import { problem } from "@/lib/http";
import { PhotoStoreError } from "@/photos/store";
import { InvalidItem, ItemNotFound } from "./items";
import { InvalidPhoto, PhotoNotFound, PhotoTooLarge, UnsupportedPhotoType } from "./photos";

/** Turns a collection error into its HTTP response. Anything else is rethrown. */
export function collectionProblem(error: unknown): Response {
  if (error instanceof ItemNotFound || error instanceof IssueNotFound || error instanceof PhotoNotFound) {
    return problem(404, error.message);
  }
  if (error instanceof InvalidItem || error instanceof InvalidPhoto) return problem(400, error.message);
  if (error instanceof PhotoTooLarge) return problem(413, error.message);
  if (error instanceof UnsupportedPhotoType) return problem(415, error.message);
  if (error instanceof PhotoStoreError) {
    if (error.cause) console.error("Photo storage error", error.cause);
    return problem(503, error.message);
  }
  throw error;
}
