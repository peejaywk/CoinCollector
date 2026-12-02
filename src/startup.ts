import { accessSettings } from "@/access/access";
import { startInternalServer } from "@/internal/server";
import { instrumentHttp } from "@/observability/http";
import { log } from "@/observability/log";

const started = Symbol.for("coincollector.started");

/**
 * Runs when the server starts: checks the Access settings, starts measuring HTTP requests,
 * then starts the internal server.
 * Outside `next dev` it refuses to start (exits) when the settings are missing or invalid, or
 * when the development bypass is switched on.
 */
export function startup() {
  const global = globalThis as { [started]?: boolean };
  if (global[started]) return; // dev reloads can call register() again

  try {
    const settings = accessSettings();
    if (settings.devBypass) {
      log.warn("CF_ACCESS_DEV_BYPASS is on: every request is treated as the collector");
    }
  } catch (error) {
    log.fatal((error as Error).message);
    if (process.env.NODE_ENV !== "development") process.exit(1);
  }

  global[started] = true;
  instrumentHttp();
  startInternalServer();
}
