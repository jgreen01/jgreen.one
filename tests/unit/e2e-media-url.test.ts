import { describe, expect, it } from "vitest";
import { isUnpulledMedia } from "../e2e/media-url";

const managed = new Set(["talk.mp4", "nested/hero.webp"]);
const onDisk = (path: string) => path === "nested/hero.webp";
const NOT_FOUND = "Failed to load resource: the server responded with a status of 404 (Not Found)";
const check = (url: string, text = NOT_FOUND) => isUnpulledMedia(url, text, managed, onDisk);

describe("isUnpulledMedia", () => {
  it("is true for a managed asset this checkout does not have", () => {
    expect(check("http://localhost:4321/media/talk.mp4")).toBe(true);
    expect(check("http://localhost:4321/media/talk.mp4?v=1#t=30")).toBe(true);
  });

  it("is false for an asset on disk, so its failure still counts", () => {
    expect(check("http://localhost:4321/media/nested/hero.webp")).toBe(false);
  });

  it("is false for a path nothing manages, such as a typo", () => {
    expect(check("http://localhost:4321/media/tlak.mp4")).toBe(false);
  });

  it("is false for any failure but a 404", () => {
    const text = "Failed to load resource: the server responded with a status of 500 (Error)";
    expect(check("http://localhost:4321/media/talk.mp4", text)).toBe(false);
  });

  it("is false for another host, or a media folder further down", () => {
    expect(check("https://example.com/media/talk.mp4")).toBe(false);
    expect(check("http://localhost:4321/elsewhere/media/talk.mp4")).toBe(false);
  });

  it("is false outside /media/", () => {
    expect(check("http://localhost:4321/talk.mp4")).toBe(false);
    expect(check("")).toBe(false);
  });
});
