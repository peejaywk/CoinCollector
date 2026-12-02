import { linkToNumista } from "@/catalogue/numista-import";
import { catalogueProblem } from "@/catalogue/problems";
import { linkInputSchema } from "@/catalogue/validation";
import { json, parseBody } from "@/lib/http";

/**
 * Links a hand-entered Type to Numista N# `numistaId`, with what happened to its Issues and the
 * ones left for the collector to resolve. Refused with 409 when the Type is already from Numista,
 * or with 409 and the existing `typeId` when that N# is already in the catalogue.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await parseBody(request, linkInputSchema);
  if (body instanceof Response) return body;
  try {
    return json(await linkToNumista(id, body.numistaId));
  } catch (error) {
    return catalogueProblem(error);
  }
}
