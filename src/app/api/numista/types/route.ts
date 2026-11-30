import { z } from "zod";
import { numistaProblem } from "@/catalogue/problems";
import { searchNumista } from "@/catalogue/numista-import";
import { json, problem } from "@/lib/http";

const page = z.coerce.number().int().min(1).max(1000).catch(1);

/**
 * Searches Numista's catalogue for Types: by text (`?q=halfpenny elizabeth`), or by catalogue
 * reference (`?catalogue=KM&number=896`). `?page=2` for the next page. Each result says whether
 * that N# is already in the catalogue (`typeId`).
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const text = params.get("q")?.trim() ?? "";
  const catalogue = params.get("catalogue")?.trim() ?? "";
  const number = params.get("number")?.trim() ?? "";
  const pageNumber = page.parse(params.get("page") ?? undefined);

  let search;
  if (catalogue || number) {
    if (!catalogue || !number) return problem(400, "A reference search needs both a catalogue (e.g. KM) and a number");
    search = { catalogue, number, page: pageNumber };
  } else if (text) {
    search = { text, page: pageNumber };
  } else {
    return problem(400, "Enter something to search for");
  }
  try {
    return json(await searchNumista(search));
  } catch (error) {
    return numistaProblem(error);
  }
}
