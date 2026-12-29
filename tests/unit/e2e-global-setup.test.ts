import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("node:child_process", () => ({ execFileSync: vi.fn(), execSync: vi.fn() }));

import { execFileSync } from "node:child_process";
import globalSetup from "../e2e/global-setup";

describe("e2e global setup", () => {
  afterEach(() => vi.unstubAllGlobals());

  // `astro preview` only backgrounds itself when it detects an AI agent. In CI
  // it stays in the foreground, so a synchronous call without the flag never
  // returns and the job runs until GitHub kills it.
  it("starts the preview server in the background explicitly", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true }));
    await globalSetup();
    expect(execFileSync).toHaveBeenCalledWith(
      "npx",
      ["astro", "preview", "--background"],
      { stdio: "inherit" },
    );
  });
});
