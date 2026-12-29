/**
 * Runs the real `media-check` command against a throwaway project, because what
 * it reads and what it deletes are the parts that can damage a deploy.
 */
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const REPO = fileURLToPath(new URL("../..", import.meta.url));

let root: string;

const write = (path: string, text = "x") => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};
const entry = (name: string, body: string, draft = "false") =>
  write(`src/content/entries/${name}.md`, `---\ndraft: ${draft}\n---\n${body}\n`);
const manifest = (...paths: string[]) =>
  write(
    "media-manifest.json",
    JSON.stringify({ assets: paths.map((path) => ({ path, referencedBy: ["x"] })) }),
  );
const run = (...args: string[]) => {
  const result = spawnSync("node", ["scripts/media-check.mjs", "--offline", ...args], {
    cwd: root,
    encoding: "utf-8",
  });
  return { status: result.status, output: result.stdout + result.stderr };
};
const inDist = (path: string) => existsSync(join(root, "dist/media", path));

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "media-check-"));
  cpSync(join(REPO, "scripts/media-check.mjs"), join(root, "scripts/media-check.mjs"));
  cpSync(join(REPO, "scripts/lib/media.mjs"), join(root, "scripts/lib/media.mjs"));
  symlinkSync(join(REPO, "node_modules"), join(root, "node_modules"));
  manifest();
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("media-check --prune-dist", () => {
  it("never removes a managed asset, however a draft spells its path", () => {
    manifest("nested/live.webp");
    entry("live", "![a](/media/nested/live.webp)");
    entry("wip", "![a](/media/nested/./live.webp)", "true");
    write("dist/media/nested/live.webp");

    run("--prune-dist");

    expect(inDist("nested/live.webp")).toBe(true);
  });

  it("removes unpushed media the built site does not use", () => {
    write("dist/media/nested/wip shot.webp");
    write("dist/index.html", "<p>published</p>");

    expect(run("--prune-dist").status).toBe(0);
    expect(inDist("nested/wip shot.webp")).toBe(false);
  });

  it("fails, and removes nothing, when the built site uses unpushed media", () => {
    write("dist/media/wip shot.webp");
    write("dist/about/index.html", '<img src="/media/wip%20shot.webp">');

    const { status, output } = run("--prune-dist");

    expect(status).not.toBe(0);
    expect(output).toContain("wip shot.webp");
    expect(inDist("wip shot.webp")).toBe(true);
  });
});

describe("media-check and drafts", () => {
  const unpushed = "![a](/media/wip.png)";

  it("passes when only a draft uses an unpushed asset", () => {
    entry("wip", unpushed, "true");
    expect(run("--strict").status).toBe(0);
  });

  it("reads YAML's other spellings of a true boolean", () => {
    entry("wip", unpushed, "True");
    expect(run("--strict").status).toBe(0);
  });

  it("matches a percent-encoded reference to its file", () => {
    write("public/media/wip shot.png");
    entry("wip", "![a](/media/wip%20shot.png)", "true");
    expect(run("--strict").status).toBe(0);
  });

  it("still fails when a published page uses it too", () => {
    entry("wip", unpushed, "true");
    write("src/content/pages/about.md", unpushed);
    expect(run().status).not.toBe(0);
  });

  it("gives a transcript the draft status of its article", () => {
    entry("talk", "published");
    write("src/content/transcripts/talk.md", `---\nentry: "talk"\n---\n${unpushed}\n`);
    expect(run().status).not.toBe(0);

    entry("talk", "not yet", "true");
    expect(run("--strict").status).toBe(0);
  });
});
