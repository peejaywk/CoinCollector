import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from "jose";
import { z } from "zod";

// The Access module (ADR 0005). Cloudflare Access sits in front of the app and adds a signed
// identity token to every request it lets through. The app trusts only that token, so anything
// that reaches the pod without going through Cloudflare (or as anyone but the collector) is
// rejected. There is no app login of its own.

/** The header Cloudflare Access puts its signed identity token in. */
export const ACCESS_TOKEN_HEADER = "cf-access-jwt-assertion";

const configSchema = z.object({
  // e.g. https://my-team.cloudflareaccess.com. It's the tokens' issuer and serves the signing keys.
  teamDomain: z
    .url({ protocol: /^https$/, error: "CF_ACCESS_TEAM_DOMAIN must be an https:// URL" })
    .transform((url) => new URL(url).origin),
  // The Access application's Application Audience (AUD) tag.
  audience: z.string({ error: "CF_ACCESS_AUD must be set" }).trim().min(1, "CF_ACCESS_AUD must be set"),
  collectorEmail: z.email({ error: "COLLECTOR_EMAIL must be an email address" }).transform((e) => e.toLowerCase()),
});

export type AccessConfig = z.infer<typeof configSchema>;

/**
 * The Access settings, from the environment. `devBypass` is true only when local development has
 * asked to run without Cloudflare (see README). It throws when the settings are missing or invalid,
 * or when the bypass is asked for anywhere but `next dev`.
 */
export function accessSettings(env: NodeJS.ProcessEnv = process.env): { devBypass: true } | (AccessConfig & { devBypass: false }) {
  if (env.CF_ACCESS_DEV_BYPASS) {
    // `next build` inlines NODE_ENV, so in a production build this branch can never allow the bypass.
    if (process.env.NODE_ENV !== "development") {
      throw new AccessMisconfigured(
        "CF_ACCESS_DEV_BYPASS is only allowed in local development (next dev). Unset it.",
      );
    }
    return { devBypass: true };
  }
  const result = configSchema.safeParse({
    teamDomain: env.CF_ACCESS_TEAM_DOMAIN,
    audience: env.CF_ACCESS_AUD,
    collectorEmail: env.COLLECTOR_EMAIL,
  });
  if (!result.success) throw new AccessMisconfigured(result.error.issues.map((i) => i.message).join("; "));
  return { ...result.data, devBypass: false };
}

export class AccessMisconfigured extends Error {
  constructor(detail: string) {
    super(`Cloudflare Access is misconfigured: ${detail}`);
  }
}

let overrideKeys: JWTVerifyGetKey | undefined;
const remoteKeys = new Map<string, JWTVerifyGetKey>();

/**
 * Cloudflare's published signing keys for the team. jose caches them and refetches when a token
 * names a key it hasn't seen, so Cloudflare's key rotation needs nothing from us.
 */
function signingKeys(teamDomain: string): JWTVerifyGetKey {
  if (overrideKeys) return overrideKeys;
  let keys = remoteKeys.get(teamDomain);
  if (!keys) {
    keys = createRemoteJWKSet(new URL("/cdn-cgi/access/certs", teamDomain));
    remoteKeys.set(teamDomain, keys);
  }
  return keys;
}

/** Replaces Cloudflare's key set. Used by the test harness, which signs tokens with its own key. */
export function setAccessKeys(keys: JWTVerifyGetKey | undefined) {
  overrideKeys = keys;
}

export type AccessResult = { ok: true; email: string } | { ok: false; status: number; reason: string };

/** Checks that a request carries a valid Cloudflare Access token for the configured collector. */
export async function verifyAccess(request: Request): Promise<AccessResult> {
  let settings;
  try {
    settings = accessSettings();
  } catch (error) {
    // Fail closed: a misconfigured app serves nothing.
    console.error(JSON.stringify({ level: "error", msg: (error as Error).message }));
    return { ok: false, status: 500, reason: "Access isn't configured" };
  }
  if (settings.devBypass) return { ok: true, email: "developer@localhost" };

  const token = request.headers.get(ACCESS_TOKEN_HEADER);
  if (!token) return { ok: false, status: 403, reason: "Missing Cloudflare Access token" };

  let payload;
  try {
    ({ payload } = await jwtVerify(token, signingKeys(settings.teamDomain), {
      issuer: settings.teamDomain,
      audience: settings.audience,
      algorithms: ["RS256"],
      requiredClaims: ["exp", "iat"],
    }));
  } catch (error) {
    if (error instanceof errors.JOSEError && !(error instanceof errors.JWKSTimeout)) {
      return { ok: false, status: 403, reason: "Invalid Cloudflare Access token" };
    }
    // The signing keys couldn't be fetched: not the caller's fault, but still no entry.
    console.error(JSON.stringify({ level: "error", msg: "Couldn't verify the Access token", error: String(error) }));
    return { ok: false, status: 503, reason: "Couldn't verify the Cloudflare Access token" };
  }

  // A service token has no email; only the collector's own identity gets in.
  const email = typeof payload.email === "string" ? payload.email.toLowerCase() : undefined;
  if (email !== settings.collectorEmail) return { ok: false, status: 403, reason: "Not the collector" };
  return { ok: true, email };
}
