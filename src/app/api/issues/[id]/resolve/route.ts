import { keepIssue, mergeIssue } from "@/catalogue/catalogue";
import { catalogueProblem } from "@/catalogue/problems";
import { resolveInputSchema } from "@/catalogue/validation";
import { json, parseBody } from "@/lib/http";

/**
 * Resolves a hand-added Issue that Linking couldn't match: `{ "action": "keep" }` keeps it as it
 * is, and `{ "action": "merge", "into": "<Issue id>" }` moves its Items to one of the Type's
 * Numista Issues and deletes it.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await parseBody(request, resolveInputSchema);
  if (body instanceof Response) return body;
  try {
    if (body.action === "keep") return json({ issue: await keepIssue(id) });
    return json(await mergeIssue(id, body.into));
  } catch (error) {
    return catalogueProblem(error);
  }
}
