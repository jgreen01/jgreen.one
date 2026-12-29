import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { imageSize } from "image-size";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { writePlaceholders } from "../../scripts/lib/placeholders.mjs";

describe("writePlaceholders", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "placeholders-"));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("writes an image of the manifest's size and format", async () => {
    const written = await writePlaceholders(
      [{ path: "nested/hero.webp", width: 32, height: 18 }],
      dir,
    );
    expect(written).toEqual(["nested/hero.webp"]);
    expect(imageSize(readFileSync(join(dir, "nested/hero.webp")))).toMatchObject({
      type: "webp",
      width: 32,
      height: 18,
    });
  });

  it("never overwrites a file that is already there", async () => {
    writeFileSync(join(dir, "real.png"), "real bytes");
    expect(await writePlaceholders([{ path: "real.png", width: 4, height: 4 }], dir)).toEqual([]);
    expect(readFileSync(join(dir, "real.png"), "utf-8")).toBe("real bytes");
  });

  it("skips assets that are not raster images", async () => {
    const manifest = [{ path: "talk.mp4", width: null, height: null }];
    expect(await writePlaceholders(manifest, dir)).toEqual([]);
  });
});
