import { addIssue } from "@/catalogue/catalogue";
import { catalogueProblem } from "@/catalogue/problems";
import { issueInputSchema } from "@/catalogue/validation";
import { json, parseBody } from "@/lib/http";

/** Adds a hand-entered Issue to a Type. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await parseBody(request, issueInputSchema);
  if (body instanceof Response) return body;
  try {
    return json({ issue: await addIssue(id, body) }, 201);
  } catch (error) {
    return catalogueProblem(error);
  }
}
