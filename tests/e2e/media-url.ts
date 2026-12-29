/**
 * Whether a console error is the expected 404 for a managed asset that this
 * checkout simply lacks.
 *
 * `public/media/` is git-ignored, so CI has none of the real files. Every other
 * failure still counts: another status, another host, or a path the manifest
 * does not list.
 */
export function isUnpulledMedia(
  url: string,
  message: string,
  managed: ReadonlySet<string>,
  onDisk: (path: string) => boolean,
): boolean {
  if (!/\b404\b/.test(message) || !URL.canParse(url)) return false;
  const { hostname, pathname } = new URL(url);
  if (!["localhost", "127.0.0.1"].includes(hostname) || !pathname.startsWith("/media/")) {
    return false;
  }
  const path = decodeURIComponent(pathname.slice("/media/".length));
  return managed.has(path) && !onDisk(path);
}
