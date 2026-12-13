import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { THEME_INIT_SCRIPT, THEME_INIT_SCRIPT_HASH, THEME_STORAGE_KEY } from "./theme";

describe("theme init script", () => {
  it("matches the CSP hash the session routes allow", () => {
    const hash = `sha256-${createHash("sha256").update(THEME_INIT_SCRIPT).digest("base64")}`;
    expect(THEME_INIT_SCRIPT_HASH).toBe(hash);
  });

  function run(stored: string | null, systemLight: boolean) {
    const root = { dataset: {} as Record<string, string> };
    const listeners: (() => void)[] = [];
    const media = { matches: systemLight, addEventListener: (_: string, fn: () => void) => listeners.push(fn) };
    const storage = { getItem: (k: string) => (k === THEME_STORAGE_KEY ? stored : null) };
    new Function("document", "window", "localStorage", THEME_INIT_SCRIPT)({ documentElement: root }, { matchMedia: () => media }, storage);
    return { root, media, listeners };
  }

  it("defaults to dark, follows the system until the user picks, then keeps the pick", () => {
    expect(run(null, false).root.dataset.theme).toBe("dark");
    expect(run(null, true).root.dataset.theme).toBe("light");
    expect(run("dark", true).root.dataset.theme).toBe("dark");
    expect(run("light", false).root.dataset.theme).toBe("light");
    expect(run("bogus", false).root.dataset.theme).toBe("dark");

    const live = run(null, false);
    live.media.matches = true;
    live.listeners.forEach((fn) => fn());
    expect(live.root.dataset.theme).toBe("light");
  });
});
