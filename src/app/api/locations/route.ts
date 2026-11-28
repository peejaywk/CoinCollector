import { z } from "zod";
import { json, parseBody, problem } from "@/lib/http";
import { createLocation, listLocations, locationNameSchema, LocationNameTaken } from "@/locations/locations";

const createSchema = z.object({ name: locationNameSchema });

export async function GET() {
  return json({ locations: await listLocations() });
}

export async function POST(request: Request) {
  const body = await parseBody(request, createSchema);
  if (body instanceof Response) return body;
  try {
    return json({ location: await createLocation(body.name) }, 201);
  } catch (error) {
    if (error instanceof LocationNameTaken) return problem(409, error.message);
    throw error;
  }
}
