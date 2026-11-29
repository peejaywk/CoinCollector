import { describe, expect, it, vi } from "vitest";
import { startup } from "@/startup";

// The server refuses to start in a deployed environment unless Access is set up properly.
describe("server startup", () => {
  function exitsWith() {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const exit = vi.spyOn(process, "exit").mockImplementation((code) => {
      throw new Error(`exit ${code}`);
    });
    try {
      startup();
      return undefined;
    } catch (error) {
      return (error as Error).message;
    } finally {
      exit.mockRestore();
    }
  }

  it("refuses to start in production with the development bypass switched on", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("CF_ACCESS_DEV_BYPASS", "true");
    expect(exitsWith()).toBe("exit 1");
  });

  it("refuses to start in production when Access isn't configured", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("CF_ACCESS_AUD", "");
    expect(exitsWith()).toBe("exit 1");
  });
});
