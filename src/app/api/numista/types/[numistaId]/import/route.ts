import { catalogueProblem } from "@/catalogue/problems";
import { importFromNumista } from "@/catalogue/numista-import";
import { json, problem } from "@/lib/http";

/**
 * Imports Numista Type N# `numistaId` with all its Issues. Refused with 409 and the existing
 * `typeId` when that N# is already in the catalogue.
 */
export async function POST(_request: Request, { params }: { params: Promise<{ numistaId: string }> }) {
  const { numistaId } = await params;
  const id = /^[1-9]\d{0,9}$/.test(numistaId) ? Number(numistaId) : NaN;
  if (!Number.isSafeInteger(id) || id > 2_147_483_647) return problem(404, `There's no Numista Type N# ${numistaId}`);
  try {
    return json(await importFromNumista(id), 201);
  } catch (error) {
    return catalogueProblem(error);
  }
}
