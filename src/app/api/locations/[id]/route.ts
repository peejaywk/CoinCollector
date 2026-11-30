import { z } from "zod";
import { json, parseBody, problem } from "@/lib/http";
import {
  deleteLocation,
  getLocation,
  LocationHoldsItems,
  locationNameSchema,
  LocationNameTaken,
  LocationNotFound,
  renameLocation,
} from "@/locations/locations";

type Context = { params: Promise<{ id: string }> };

const renameSchema = z.object({ name: locationNameSchema });

function locationProblem(error: unknown): Response {
  if (error instanceof LocationNotFound) return problem(404, error.message);
  if (error instanceof LocationNameTaken) return problem(409, error.message);
  if (error instanceof LocationHoldsItems) return problem(409, error.message);
  throw error;
}

/** A Location with the Items it holds. */
export async function GET(_request: Request, { params }: Context) {
  const { id } = await params;
  try {
    return json(await getLocation(id));
  } catch (error) {
    return locationProblem(error);
  }
}

export async function PATCH(request: Request, { params }: Context) {
  const { id } = await params;
  const body = await parseBody(request, renameSchema);
  if (body instanceof Response) return body;
  try {
    return json({ location: await renameLocation(id, body.name) });
  } catch (error) {
    return locationProblem(error);
  }
}

/** Deletes a Location. Refused while it holds Items: move them first. */
export async function DELETE(_request: Request, { params }: Context) {
  const { id } = await params;
  try {
    await deleteLocation(id);
    return new Response(null, { status: 204 });
  } catch (error) {
    return locationProblem(error);
  }
}
