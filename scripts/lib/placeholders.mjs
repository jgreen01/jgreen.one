/**
 * Stand-ins for managed images, for CI.
 *
 * `public/media/` is git-ignored and CI has no AWS credentials, so without
 * these every hero image fails to load and hides itself, and the end-to-end
 * tests that click or measure it fail.
 */
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import sharp from "sharp";

/**
 * Writes a flat grey image for each raster asset that is missing from
 * `mediaDir`. Existing files are left alone.
 *
 * @param {Array<{ path: string, width?: number|null, height?: number|null }>} manifest
 * @param {string} mediaDir
 * @returns {Promise<string[]>} the paths written
 */
export async function writePlaceholders(manifest, mediaDir) {
  const written = [];
  for (const { path, width, height } of manifest) {
    const destination = join(mediaDir, path);
    if (!width || !height || existsSync(destination)) continue;
    mkdirSync(dirname(destination), { recursive: true });
    await sharp({ create: { width, height, channels: 3, background: "#808080" } }).toFile(
      destination,
    );
    written.push(path);
  }
  return written;
}
