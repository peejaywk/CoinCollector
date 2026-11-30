import { refreshFromNumista } from "@/catalogue/numista-import";
import { catalogueProblem } from "@/catalogue/problems";
import { json } from "@/lib/http";

/**
 * Re-pulls an imported Type from Numista, with what changed in its Issues. Refused with 409 for a
 * hand-entered Type. Numista's errors (not found, rate limited, down) leave the Type as it was.
 */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    return json(await refreshFromNumista(id));
  } catch (error) {
    return catalogueProblem(error);
  }
}
