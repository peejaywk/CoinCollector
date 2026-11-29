import { createServer, type Server } from "node:http";
import { handleInternal } from "./handler";

/** The default internal port. The app itself listens on PORT (3000). */
export const DEFAULT_INTERNAL_PORT = 3001;

/** Starts the internal HTTP server for health (and later metrics) next to the Next.js server. */
export function startInternalServer(port = Number(process.env.INTERNAL_PORT ?? DEFAULT_INTERNAL_PORT)): Server {
  const server = createServer(async (req, res) => {
    try {
      const response = await handleInternal(
        new Request(new URL(req.url ?? "/", "http://internal"), { method: req.method }),
      );
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(req.method === "HEAD" ? undefined : Buffer.from(await response.arrayBuffer()));
    } catch (error) {
      console.error(JSON.stringify({ level: "error", msg: "Internal server error", error: String(error) }));
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  });
  server.listen(port, () => {
    console.log(JSON.stringify({ level: "info", msg: "internal server listening", port }));
  });
  return server;
}
