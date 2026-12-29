#!/usr/bin/env node
/**
 * Fills the gaps in public/media/ with placeholder images, for CI only.
 *
 * Refuses to run elsewhere: a placeholder left in a working copy would not
 * match the manifest, and `media-check` would then block a deploy.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { writePlaceholders } from "./lib/placeholders.mjs";

if (!process.env.CI) {
  console.error("media-placeholders: CI only. Run `npm run media:pull` for the real files.");
  process.exit(1);
}

const root = new URL("..", import.meta.url);
const { assets } = JSON.parse(readFileSync(new URL("media-manifest.json", root), "utf-8"));
const written = await writePlaceholders(assets, fileURLToPath(new URL("public/media", root)));
console.log(`media-placeholders: wrote ${written.length} image(s)`);
