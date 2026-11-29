import { accessSettings } from "@/access/access";
import { startInternalServer } from "@/internal/server";

const started = Symbol.for("coincollector.started");

/**
 * Runs when the server starts: checks the Access settings, then starts the internal server.
 * Outside `next dev` it refuses to start (exits) when the settings are missing or invalid, or
 * when the development bypass is switched on.
 */
export function startup() {
  const global = globalThis as { [started]?: boolean };
  if (global[started]) return; // dev reloads can call register() again

  try {
    const settings = accessSettings();
    if (settings.devBypass) {
      console.warn(
        JSON.stringify({ level: "warn", msg: "CF_ACCESS_DEV_BYPASS is on: every request is treated as the collector" }),
      );
    }
  } catch (error) {
    console.error(JSON.stringify({ level: "fatal", msg: (error as Error).message }));
    if (process.env.NODE_ENV !== "development") process.exit(1);
  }

  global[started] = true;
  startInternalServer();
}
