import type { ZodType } from "zod";

export function json(body: unknown, status = 200) {
  return Response.json(body, { status });
}

export function problem(status: number, message: string) {
  return json({ error: message }, status);
}

/** Parses a JSON request body, or returns a 400 response describing what's wrong. */
export async function parseBody<T>(request: Request, schema: ZodType<T>): Promise<T | Response> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return problem(400, "The request body must be JSON");
  }
  const result = schema.safeParse(raw);
  if (!result.success) return problem(400, result.error.issues[0]?.message ?? "Invalid request");
  return result.data;
}
