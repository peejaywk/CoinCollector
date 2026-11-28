import { z } from "zod";
import { json, parseBody, problem } from "@/lib/http";
import { locationNameSchema, LocationNameTaken, LocationNotFound, renameLocation } from "@/locations/locations";

const renameSchema = z.object({ name: locationNameSchema });

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await parseBody(request, renameSchema);
  if (body instanceof Response) return body;
  try {
    return json({ location: await renameLocation(id, body.name) });
  } catch (error) {
    if (error instanceof LocationNotFound) return problem(404, error.message);
    if (error instanceof LocationNameTaken) return problem(409, error.message);
    throw error;
  }
}
