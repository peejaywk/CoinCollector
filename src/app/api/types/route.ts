import { createType, listTypes } from "@/catalogue/catalogue";
import { catalogueProblem } from "@/catalogue/problems";
import { typeInputSchema } from "@/catalogue/validation";
import { json, parseBody } from "@/lib/http";

/** Lists Types, optionally only one issuer's (`?issuer=United Kingdom`). */
export async function GET(request: Request) {
  const issuer = new URL(request.url).searchParams.get("issuer") ?? undefined;
  return json({ types: await listTypes({ issuer }) });
}

/** Creates a hand-entered Type. */
export async function POST(request: Request) {
  const body = await parseBody(request, typeInputSchema);
  if (body instanceof Response) return body;
  try {
    return json({ type: await createType(body) }, 201);
  } catch (error) {
    return catalogueProblem(error);
  }
}
