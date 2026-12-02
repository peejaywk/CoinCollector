// Runs the production build for the browser tests behind a stand-in for Cloudflare Access, so the
// app runs with its real Access check, just as it does behind the Cloudflare Tunnel:
//
//   browser ──► stand-in (localhost:3000) ──► app (the standalone server, 127.0.0.1:3100)
//
// Like Cloudflare Access, the stand-in lets through only requests that carry the CF_Authorization
// cookie, and adds a signed identity token to each one in the Cf-Access-Jwt-Assertion header.
// A request without the cookie is redirected to a login page on another origin, as Access does.
// The app checks the token against signing keys the stand-in publishes over HTTPS (the app only
// accepts an https:// team domain), with a self-signed certificate made for this run.
//
// Run with `node e2e/support/stand-in.ts` (Playwright starts it; see playwright.config.ts). It
// needs `pnpm build` first, and TEST_DATABASE_URL, from which it makes a fresh database.
import { spawn, execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync } from "node:fs";
import { createServer, request as forward } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { runMigrations } from "../../src/db/migrate.ts";
import { databaseUrl, withAdmin } from "../../tests/support/databases.ts";
import { ACCESS, PORTS } from "./settings.ts";

const DATABASE = "coincollector_e2e";
const teamDomain = `https://localhost:${PORTS.keys}`;

// A fresh, migrated database for this run.
await withAdmin(async (sql) => {
  await sql.unsafe(`DROP DATABASE IF EXISTS ${DATABASE} WITH (FORCE)`);
  await sql.unsafe(`CREATE DATABASE ${DATABASE}`);
});
await runMigrations(databaseUrl(DATABASE));

// The signing keys, published at Cloudflare's path on the made-up team domain.
const dir = mkdtempSync(join(tmpdir(), "coincollector-e2e-"));
execFileSync("openssl", [
  "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", "/CN=localhost",
  "-addext", "subjectAltName=DNS:localhost", "-keyout", join(dir, "key.pem"), "-out", join(dir, "cert.pem"),
], { stdio: "ignore" });
const keys = await generateKeyPair("RS256");
const jwks = { keys: [{ ...(await exportJWK(keys.publicKey)), kid: "stand-in", alg: "RS256" }] };
createHttpsServer({ key: readFileSync(join(dir, "key.pem")), cert: readFileSync(join(dir, "cert.pem")) }, (req, res) => {
  if (req.url !== "/cdn-cgi/access/certs") return void res.writeHead(404).end();
  res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(jwks));
}).listen(PORTS.keys, "127.0.0.1");

// The app: the production build's standalone server, laid out as the Dockerfile lays it out, with
// the real Access check pointed at the stand-in.
cpSync(".next/static", ".next/standalone/.next/static", { recursive: true });
cpSync("public", ".next/standalone/public", { recursive: true });
const app = spawn("node", ["server.js"], {
  cwd: ".next/standalone",
  stdio: "inherit",
  env: {
    ...process.env,
    PORT: String(PORTS.app),
    HOSTNAME: "127.0.0.1",
    NODE_ENV: "production",
    DATABASE_URL: databaseUrl(DATABASE),
    CF_ACCESS_TEAM_DOMAIN: teamDomain,
    CF_ACCESS_AUD: ACCESS.audience,
    COLLECTOR_EMAIL: ACCESS.email,
    CF_ACCESS_DEV_BYPASS: "",
    INTERNAL_PORT: String(PORTS.internal),
    // Trusts the stand-in's self-signed certificate, for fetching the signing keys.
    NODE_EXTRA_CA_CERTS: join(dir, "cert.pem"),
    NUMISTA_API_KEY: "",
    PHOTOS_BUCKET: "",
  },
});
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    app.kill("SIGTERM");
    process.exit(0);
  });
}
app.on("exit", (code) => process.exit(code ?? 1));

function token() {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ email: ACCESS.email, type: "app" })
    .setProtectedHeader({ alg: "RS256", kid: "stand-in" })
    .setIssuer(teamDomain)
    .setAudience([ACCESS.audience])
    .setIssuedAt(now - 5)
    .setExpirationTime(now + 300)
    .sign(keys.privateKey);
}

const hasAccessCookie = (cookie: string | undefined) =>
  (cookie ?? "").split(";").some((part) => part.trim().startsWith(`${ACCESS.cookie}=`));

// The stand-in for Cloudflare's edge.
createServer(async (req, res) => {
  if (req.url === "/__stand-in/ready") {
    // Ready once the app answers (with anything: here, a 403 for the missing token).
    const probe = forward({ host: "127.0.0.1", port: PORTS.app, path: "/items" }, (answer) => {
      answer.resume();
      res.writeHead(200).end("ready");
    });
    probe.on("error", () => res.writeHead(503).end());
    return void probe.end();
  }
  if (!hasAccessCookie(req.headers.cookie)) {
    // Cloudflare Access sends anyone without a session to its login page, on another origin.
    const login = `http://127.0.0.1:${PORTS.standIn}/cdn-cgi/access/login`;
    if (req.headers.host?.startsWith("127.0.0.1")) return void res.writeHead(200).end("Sign in (stand-in)");
    return void res.writeHead(302, { location: login }).end();
  }
  const headers = { ...req.headers, "cf-access-jwt-assertion": await token() };
  const upstream = forward(
    { host: "127.0.0.1", port: PORTS.app, path: req.url, method: req.method, headers },
    (answer) => {
      res.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.pipe(res);
    },
  );
  upstream.on("error", () => {
    if (!res.headersSent) res.writeHead(502);
    res.end();
  });
  req.pipe(upstream);
}).listen(PORTS.standIn);
