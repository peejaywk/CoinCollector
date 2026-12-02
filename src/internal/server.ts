import { createServer, type Server } from "node:http";
import { ignoreServer } from "@/observability/http";
import { log } from "@/observability/log";
import { handleInternal } from "./handler";

/** The default internal port. The app itself listens on PORT (3000). */
export const DEFAULT_INTERNAL_PORT = 3001;

/** Starts the internal HTTP server for health and metrics next to the Next.js server. */
export function startInternalServer(port = Number(process.env.INTERNAL_PORT ?? DEFAULT_INTERNAL_PORT)): Server {
  const server = createServer(async (req, res) => {
    try {
      const response = await handleInternal(
        new Request(new URL(req.url ?? "/", "http://internal"), { method: req.method }),
      );
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(req.method === "HEAD" ? undefined : Buffer.from(await response.arrayBuffer()));
    } catch (error) {
      log.error("Internal server error", { path: req.url, error });
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  });
  // Probes and scrapes arrive every few seconds; they'd drown out real traffic in the HTTP metrics and logs.
  ignoreServer(server);
  server.listen(port, () => log.info("internal server listening", { port }));
  return server;
}
