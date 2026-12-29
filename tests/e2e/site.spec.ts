import { test, expect, type Page } from "@playwright/test";
import {
  CORE_PAGES,
  transcriptPath,
  ENTRY_WITH_HERO,
  entryWithoutHero,
  collectPageErrors,
  mediaAvailable,
  expectVisibleWithSize,
  gotoClean,
} from "./helpers";
import { INITIAL_VISIBLE } from "../../src/utils/infiniteList";

test.describe("home", () => {
  test("renders the hero, avatar and featured entries without errors", async ({ page }) => {
    await gotoClean(page, "/");

    await expect(page).toHaveTitle(/Jon Green/);
    await expect(page.locator("h1")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Latest Entries" })).toBeVisible();
  });

  test("draws the avatar SVG at a non-zero size", async ({ page }) => {
    await page.goto("/");
    const box = await expectVisibleWithSize(page, "svg.avatar");
    // The component forces this viewBox because the source asset has none;
    // without it the artwork collapses.
    await expect(page.locator("svg.avatar")).toHaveAttribute("viewBox", "0 0 1000 1000");
    expect(box.width).toBeGreaterThan(50);
  });

  test("lists at least one entry card", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("li").filter({ has: page.locator("a[href^='/entries/']") }).first())
      .toBeVisible();
  });

  test.describe("progressive reveal", () => {
    const items = (page: Page) => page.locator("#entry-list > li");

    test("renders every entry into the page, so nothing depends on JavaScript", async ({
      page,
    }) => {
      await gotoClean(page, "/");
      // The full list is in the document; only its visibility is scripted.
      expect(await items(page).count()).toBeGreaterThan(INITIAL_VISIBLE);
    });

    test("shows only the first batch before the reader scrolls", async ({ page }) => {
      await gotoClean(page, "/");
      await expect(items(page).locator("visible=true")).toHaveCount(INITIAL_VISIBLE);
    });

    test("reveals the rest as the reader reaches the bottom", async ({ page }) => {
      await gotoClean(page, "/");
      const total = await items(page).count();
      await expect(items(page).locator("visible=true")).toHaveCount(INITIAL_VISIBLE);

      // Walk to the bottom repeatedly: one pass reveals one batch, and a long
      // list needs several before everything is out.
      await expect(async () => {
        await page.mouse.wheel(0, 4000);
        await expect(items(page).locator("visible=true")).toHaveCount(total);
      }).toPass({ timeout: 15000 });
    });

    test("announces the count for a screen reader", async ({ page }) => {
      await gotoClean(page, "/");
      await expect(page.locator("#entry-list-status")).toContainText(
        new RegExp(`Showing ${INITIAL_VISIBLE} of \\d+ entries`),
      );
    });
  });

  test("the featured-entry links reach real entry pages", async ({ page }) => {
    await page.goto("/");
    const first = page.locator("a[href^='/entries/']").first();
    const href = await first.getAttribute("href");
    await first.click();
    await expect(page).toHaveURL(new RegExp(`${href}$`));
    await expect(page.locator("article h1")).toBeVisible();
  });

  test("'Browse Projects' and 'Read the Blog' resolve", async ({ page }) => {
    // Both links sit under the entry list, which grows as they are scrolled to.
    // Clicking before it has finished can miss the link as it moves away.
    const follow = async (name: string) => {
      await page.goto("/");
      const link = page.getByRole("link", { name });
      await expect(async () => {
        await link.scrollIntoViewIfNeeded();
        await expect(page.locator("#entry-sentinel")).toBeHidden({ timeout: 500 });
      }).toPass();
      await link.click();
    };

    await follow("Browse Projects");
    await expect(page).toHaveURL(/\/projects\/$/);
    await expect(page.getByRole("heading", { name: "Projects", level: 1 })).toBeVisible();

    await follow("Read the Blog");
    await expect(page).toHaveURL(/\/blog\/$/);
    await expect(page.getByRole("heading", { name: "Blog", level: 1 })).toBeVisible();
  });
});

test.describe("listing pages", () => {
  // The zero-entry branch of these pages cannot be reached against the real
  // content set. Its logic is covered by the `filterByKind` / `filterDrafts`
  // unit tests in tests/unit/entries.test.ts, which assert the empty result.
  for (const [path, heading] of [
    ["/blog/", "Blog"],
    ["/projects/", "Projects"],
    ["/entries/", "All Entries"],
  ] as const) {
    test(`${path} lists entries and each card links to an entry`, async ({ page }) => {
      await gotoClean(page, path);
      await expect(page.getByRole("heading", { name: heading, level: 1 })).toBeVisible();

      const links = page.locator("a[href^='/entries/']");
      await expect(links.first()).toBeVisible();

      // EntryCard emits `/entries/<slug>` with no trailing slash, while the nav
      // links use one. Both resolve — Astro's default trailingSlash is 'ignore'
      // and the CloudFront function appends /index.html.
      for (const href of await links.evaluateAll((as) =>
        as.map((a) => a.getAttribute("href")),
      )) {
        expect(href).toMatch(/^\/entries\/[^/]+\/?$/);
      }
    });

    test(`${path} navigates to an entry when a card is clicked`, async ({ page }) => {
      await page.goto(path);
      const first = page.locator("a[href^='/entries/']").first();
      const href = await first.getAttribute("href");
      await first.click();
      await expect(page).toHaveURL(new RegExp(`${href}$`));
    });
  }

  test("a card's hero image links to its entry", async ({ page }) => {
    await gotoClean(page, "/entries/");

    const linkedHero = page.locator("a .hero-image-container img, .hero-image-container a img").first();
    await expect(linkedHero).toHaveCount(1);

    const href = await linkedHero
      .evaluate((img) => img.closest("a")?.getAttribute("href"));
    expect(href).toMatch(/^\/entries\/[^/]+\/?$/);
  });

  test("the hero link is hidden from assistive tech, so the entry is announced once", async ({
    page,
  }) => {
    // The title link immediately after points at the same place. Two adjacent
    // links to one destination is a well-known screen-reader annoyance, so the
    // image link is a mouse affordance only.
    await gotoClean(page, "/entries/");

    const heroLink = page.locator(".hero-image-container a").first();
    await expect(heroLink).toHaveAttribute("aria-hidden", "true");
    await expect(heroLink).toHaveAttribute("tabindex", "-1");
  });

  test("clicking a card's hero image opens that entry", async ({ page }) => {
    await page.goto("/entries/");
    const heroLink = page.locator(".hero-image-container a").first();
    const href = await heroLink.getAttribute("href");
    await heroLink.click();
    await expect(page).toHaveURL(new RegExp(`${href}$`));
    await expect(page.locator("article h1")).toBeVisible();
  });

  test("/entries/ is a superset of the blog and project listings", async ({ page }) => {
    const hrefsOn = async (path: string) => {
      await page.goto(path);
      return page.locator("a[href^='/entries/']").evaluateAll((as) =>
        as.map((a) => a.getAttribute("href")!),
      );
    };

    const blog = await hrefsOn("/blog/");
    const projects = await hrefsOn("/projects/");
    const all = await hrefsOn("/entries/");

    expect(blog.length, "no blog entries to compare").toBeGreaterThan(0);
    expect(projects.length, "no project entries to compare").toBeGreaterThan(0);
    for (const href of [...blog, ...projects]) expect(all).toContain(href);
  });
});

test.describe("entry detail", () => {
  test("renders the title, publish date and body", async ({ page }) => {
    await gotoClean(page, ENTRY_WITH_HERO);

    await expect(page.locator("article h1")).toHaveText(
      "How This Site Was Built: A Look Under the Hood",
    );
    await expect(page.getByText(/Published on/)).toBeVisible();

    const bodyText = await page.locator("article").innerText();
    expect(bodyText.trim().length).toBeGreaterThan(200);
  });

  test("emits the hero image from a managed absolute path", async ({ page }) => {
    // Markup-only, so it runs even without the image bytes. This is the
    // regression guard that matters: a page-relative src resolves against
    // /entries/<slug>/ and 404s while still "rendering" as a broken image.
    await page.goto(ENTRY_WITH_HERO);

    const src = await page.locator("article img").first().getAttribute("src");
    expect(src).toMatch(/^\/media\//);
  });

  test.describe("with the media assets present", () => {
    // These need the actual bytes, which a checkout that has not run
    // `npm run media:pull` does not have. See tests/e2e/helpers.ts.
    test.skip(
      !mediaAvailable,
      "public/media/ is empty — run `npm run media:pull` to include the pixel checks",
    );

    test("shows the hero image at a non-zero size", async ({ page }) => {
      await page.goto(ENTRY_WITH_HERO);
      const box = await expectVisibleWithSize(page, "article img");
      expect(box.width).toBeGreaterThan(100);
    });

    test("the hero image actually loads, with no failed image request", async ({
      page,
    }) => {
      const responses: number[] = [];
      page.on("response", (response) => {
        if (/\.(png|jpe?g|webp|avif|gif)$/i.test(response.url()))
          responses.push(response.status());
      });

      await page.goto(ENTRY_WITH_HERO);

      const naturalWidth = await page
        .locator("article img")
        .first()
        .evaluate((img: HTMLImageElement) => img.naturalWidth);
      expect(naturalWidth, "hero image failed to load").toBeGreaterThan(0);
      expect(responses.every((status) => status < 400)).toBe(true);
    });
  });

  test("an entry without a hero image renders no broken <img>", async ({ page }) => {
    test.skip(!entryWithoutHero, "every published entry currently has a hero image");
    await gotoClean(page, entryWithoutHero!);
    await expect(page.locator("article img")).toHaveCount(0);
  });

  test("a failing hero image hides its container via the inline onerror handler", async ({
    page,
  }) => {
    // Force the card image to fail so the inline onerror on EntryCard runs.
    // Matched on the managed-media path rather than a file extension: heroes
    // were .png when this was written and the newest are .webp, which silently
    // turned the abort into a no-op and the assertion into a check that a
    // working image is hidden.
    await page.route("**/media/**", (route) => route.abort());
    await page.goto("/entries/");

    const container = page.locator(".hero-image-container").first();
    await expect(container).toHaveCount(1);
    await expect(container).toBeHidden();
  });
});

test.describe("tags", () => {
  test("the tags index links to tag pages", async ({ page }) => {
    await gotoClean(page, "/tags/");
    const links = page.locator("a[href^='/tags/']");
    await expect(links.first()).toBeVisible();
    expect(await links.count()).toBeGreaterThan(0);
  });

  test("clicking a tag opens that tag's page with matching entries", async ({ page }) => {
    await page.goto("/tags/");
    const first = page.locator("a[href^='/tags/']").first();
    const tag = (await first.textContent())?.trim();
    await first.click();

    await expect(page).toHaveURL(/\/tags\/[^/]+\/$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(`Tag: ${tag}`);
    // Tag routes are only generated for tags that have entries, so a tag page
    // always has at least one card. The zero-match branch is covered by the
    // `filterByTag` unit tests.
    await expect(page.locator("a[href^='/entries/']").first()).toBeVisible();
  });

  // Tags were <span> for a long time: 22 tag pages existed that nothing linked
  // to. These cover the journey that was impossible before.
  test("a card's tag pill opens that tag's page", async ({ page }) => {
    await gotoClean(page, "/entries/");
    const pill = page.locator("a[href^='/tags/']").first();
    await expect(pill).toBeVisible();
    const label = (await pill.textContent())?.trim().replace(/^#/, "");
    await pill.click();
    await expect(page).toHaveURL(new RegExp(`/tags/${encodeURIComponent(label!)}/$`));
    await expect(page.getByRole("heading", { level: 1 })).toContainText(`Tag: ${label}`);
  });

  test("an entry page links its own tags", async ({ page }) => {
    await gotoClean(page, ENTRY_WITH_HERO);
    const pills = page.locator("a[href^='/tags/']");
    expect(await pills.count()).toBeGreaterThan(0);
    await expect(pills.first()).toBeVisible();
  });

  // The round trip. An article page used to be a dead end; the reader most
  // wants more on a subject at the moment they finish reading about it.
  test("a tag on an entry page reaches a listing containing that entry", async ({ page }) => {
    await page.goto(ENTRY_WITH_HERO);
    const title = (await page.getByRole("heading", { level: 1 }).textContent())?.trim();
    await page.locator("a[href^='/tags/']").first().click();
    await expect(page).toHaveURL(/\/tags\/[^/]+\/$/);
    await expect(page.getByRole("link", { name: title! })).toBeVisible();
  });

  test("a tag page shows its own tag as text, not as a link back to itself", async ({ page }) => {
    await gotoClean(page, "/tags/astro/");
    expect(await page.locator("a[href='/tags/astro/']").count()).toBe(0);
    await expect(page.getByText("#astro").first()).toBeVisible();
  });
});

// The trail exists so the BreadcrumbList markup has something visible to
// describe — markup may only claim what the reader can see.
test.describe("breadcrumbs", () => {
  test("an entry page shows a trail that reaches the entries index", async ({ page }) => {
    await gotoClean(page, ENTRY_WITH_HERO);
    const nav = page.getByRole("navigation", { name: "Breadcrumb" });
    await expect(nav).toBeVisible();
    await nav.getByRole("link", { name: "Entries" }).click();
    await expect(page).toHaveURL(/\/entries\/$/);
  });

  test("the current page is marked and is not a link", async ({ page }) => {
    await gotoClean(page, ENTRY_WITH_HERO);
    const nav = page.getByRole("navigation", { name: "Breadcrumb" });
    const current = nav.locator('[aria-current="page"]');
    await expect(current).toBeVisible();
    expect(await current.evaluate((el) => el.tagName)).not.toBe("A");
  });

  test("a tag page shows a trail back to the tags index", async ({ page }) => {
    await gotoClean(page, "/tags/astro/");
    const nav = page.getByRole("navigation", { name: "Breadcrumb" });
    await expect(nav).toBeVisible();
    await nav.getByRole("link", { name: "Tags" }).click();
    await expect(page).toHaveURL(/\/tags\/$/);
  });
});

/**
 * The Markdown twin, handed to a reader.
 *
 * Progressive enhancement is the point: the anchor has to work before any
 * script runs, because that is both the no-JS path and what makes the twin
 * visible to a crawler and a screen reader.
 */
test.describe("copy as Markdown", () => {
  test("renders a real link to the twin, before any JavaScript", async ({ browser }) => {
    // JS disabled entirely — if the control only exists after hydration, this
    // is where that shows up.
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(ENTRY_WITH_HERO);
    const link = page.locator("[data-copy-markdown]");
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", /\/index\.md$/);
    await context.close();
  });

  test("the link it points at actually serves Markdown", async ({ page, request }) => {
    await gotoClean(page, ENTRY_WITH_HERO);
    const href = await page.locator("[data-copy-markdown]").getAttribute("href");
    const response = await request.get(href!);
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("text/markdown");
  });

  // Clipboard permissions are only reliable in Chromium. Rather than let this
  // quietly not run elsewhere, it is skipped by name.
  test("copies the twin's content and confirms", async ({ page, context, browserName }) => {
    test.skip(browserName !== "chromium", "clipboard permissions are Chromium-only");
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await gotoClean(page, ENTRY_WITH_HERO);

    const link = page.locator("[data-copy-markdown]");
    await link.click();
    await expect(page.locator("[data-copy-label]")).toContainText("Copied");

    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipboard.length).toBeGreaterThan(200);
    expect(clipboard).toContain("# ");
  });

  test("returns to its resting label", async ({ page, context, browserName }) => {
    test.skip(browserName !== "chromium", "clipboard permissions are Chromium-only");
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await gotoClean(page, ENTRY_WITH_HERO);
    await page.locator("[data-copy-markdown]").click();
    await expect(page.locator("[data-copy-label]")).toContainText("Copied");
    await expect(page.locator("[data-copy-label]")).toContainText("Copy as Markdown", {
      timeout: 5000,
    });
  });

  // The failure this pattern is known for: the clipboard rejects and the button
  // silently does nothing. It must say something instead.
  test("says so when the clipboard refuses, rather than failing silently", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: { writeText: () => Promise.reject(new Error("denied")) },
      });
      // Remove the legacy fallback too, so the failure path is genuinely taken.
      // Bracket access: naming it directly trips the deprecation warning, and a
      // new warning for a deliberate removal is noise.
      (document as unknown as Record<string, unknown>)["execCommand"] = undefined;
    });
    await page.goto(ENTRY_WITH_HERO);
    await page.locator("[data-copy-markdown]").click();
    await expect(page.locator("[data-copy-label]")).toContainText("Couldn’t copy");
  });

  test("announces the outcome to assistive technology", async ({ page }) => {
    await gotoClean(page, ENTRY_WITH_HERO);
    const status = page.locator("[data-copy-status]");
    await expect(status).toHaveAttribute("aria-live", "polite");
    await expect(status).toHaveAttribute("role", "status");
  });
});

test.describe("static pages", () => {
  test("/about renders cleanly", async ({ page }) => {
    await gotoClean(page, "/about");
    await expect(page).toHaveTitle(/About|Jon Green/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });

  test("/contact renders cleanly", async ({ page }) => {
    await gotoClean(page, "/contact");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    // Scoped to the main content: the same address is in the footer of every
    // page now, so an unscoped lookup matches twice and trips strict mode.
    await expect(
      page.getByRole("main").getByRole("link", { name: /hello@jgreen\.one/ }),
    ).toBeVisible();
  });
});

test.describe("404", () => {
  test("an unknown path serves the custom 404 page", async ({ page }) => {
    const response = await page.goto("/this-page-does-not-exist");

    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("404");
    const text = await page.locator("body").innerText();
    expect(text.trim().length).toBeGreaterThan(0);
  });

  test("the 404 page still offers navigation back into the site", async ({ page }) => {
    await page.goto("/this-page-does-not-exist");

    await expect(page.locator("nav.site-nav").first()).toBeAttached();
    await page.getByRole("link", { name: "homepage" }).click();
    await expect(page).toHaveURL(/\/$/);
  });
});

test.describe("navigation", () => {
  const NAV_LINKS = [
    ["Home", /\/$/],
    ["Projects", /\/projects\/$/],
    ["Blog", /\/blog\/$/],
    ["About", /\/about\/?$/],
    ["Contact", /\/contact\/?$/],
  ] as const;

  test("every desktop nav link points at a page that loads", async ({ page }) => {
    await page.goto("/");
    const hrefs = await page
      .locator("nav.site-nav")
      .first()
      .locator("a")
      .evaluateAll((as) => as.map((a) => a.getAttribute("href")!));

    expect(hrefs.length).toBe(NAV_LINKS.length);

    for (const href of hrefs) {
      const response = await page.goto(href);
      // 304 is a legitimate cached response from the preview server.
      expect(response?.status(), `${href} returned ${response?.status()}`).toBeLessThan(400);
    }
  });

  test("clicking each desktop nav link navigates to the right page", async ({ page }) => {
    for (const [name, pattern] of NAV_LINKS) {
      await page.goto("/");
      await page.locator("nav.site-nav").first().getByRole("link", { name, exact: true }).click();
      await page.waitForURL(pattern);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    }
  });

  test("the footer shows a well-formed copyright year", async ({ page }) => {
    await page.goto("/");

    const footer = page.locator("footer");
    await expect(footer).toContainText(String(new Date().getFullYear()));
    // Single year or an en-dash range — never a hyphen, never a bare "©".
    await expect(footer).toHaveText(/©\s*\d{4}(–\d{4})?\s/);
  });

  test("the copyright span carries the start year for the client script", async ({
    page,
  }) => {
    await page.goto("/");

    const span = page.locator("#copyright-years");
    await expect(span).toHaveAttribute("data-start-year", "2025");
    await expect(span).toHaveText(/^2025(–\d{4})?$/);
  });

  test("the client script bumps the year when the visitor's clock is ahead", async ({
    page,
  }) => {
    // The build-time year alone would still read 2025–<current>. Moving the
    // browser clock forward is the only way to prove the inline script runs —
    // which is the entire point of doing this client-side.
    await page.addInitScript(() => {
      const RealDate = Date;
      class FakeDate extends RealDate {
        getFullYear() {
          return 2099;
        }
      }
      // @ts-expect-error - deliberate test double
      window.Date = FakeDate;
    });

    await page.goto("/");
    await expect(page.locator("#copyright-years")).toHaveText("2025–2099");
  });

  test("the client script leaves the year alone when the clock is behind", async ({
    page,
  }) => {
    // A visitor with a badly-set clock must never roll the year backwards.
    await page.addInitScript(() => {
      const RealDate = Date;
      class FakeDate extends RealDate {
        getFullYear() {
          return 2000;
        }
      }
      // @ts-expect-error - deliberate test double
      window.Date = FakeDate;
    });

    await page.goto("/");
    await expect(page.locator("#copyright-years")).toHaveText(
      String(new Date().getFullYear() > 2025 ? `2025–${new Date().getFullYear()}` : "2025"),
    );
  });
});

test.describe("SEO metadata", () => {
  for (const path of [...CORE_PAGES, ENTRY_WITH_HERO]) {
    test(`${path} exposes complete metadata`, async ({ page }) => {
      await page.goto(path);

      await expect(page).toHaveTitle(/.+/);

      const description = page.locator('meta[name="description"]');
      await expect(description).toHaveCount(1);
      expect((await description.getAttribute("content"))?.length).toBeGreaterThan(0);

      const canonical = page.locator('link[rel="canonical"]');
      await expect(canonical).toHaveCount(1);
      expect(await canonical.getAttribute("href")).toMatch(/^https:\/\/jgreen\.one/);

      for (const property of ["og:title", "og:image", "og:url", "og:type"]) {
        const tag = page.locator(`meta[property="${property}"]`);
        await expect(tag, `${property} missing on ${path}`).toHaveCount(1);
        expect((await tag.getAttribute("content"))?.length).toBeGreaterThan(0);
      }

      expect(await page.locator('meta[property="og:image"]').getAttribute("content")).toMatch(
        /^https:\/\//,
      );
    });
  }

  test("an article page is typed as an article, not a website", async ({ page }) => {
    await page.goto(ENTRY_WITH_HERO);
    await expect(page.locator('meta[property="og:type"]')).toHaveAttribute("content", "article");
  });

  test("a listing page is typed as a website", async ({ page }) => {
    await page.goto("/blog/");
    await expect(page.locator('meta[property="og:type"]')).toHaveAttribute("content", "website");
  });
});

test.describe("colour scheme", () => {
  const bodyBackground = (page: import("@playwright/test").Page) =>
    page.locator("body").evaluate((el) => getComputedStyle(el).backgroundColor);

  test.describe("light", () => {
    test.use({ colorScheme: "light" });

    test("uses the light background token", async ({ page }) => {
      await page.goto("/");
      expect(await bodyBackground(page)).toBe("rgb(249, 247, 199)"); // #f9f7c7
    });
  });

  test.describe("dark", () => {
    test.use({ colorScheme: "dark" });

    test("uses the dark background token", async ({ page }) => {
      await page.goto("/");
      expect(await bodyBackground(page)).toBe("rgb(31, 36, 41)"); // #1f2429
    });

    test("keeps the same accent colour as light mode", async ({ page }) => {
      // `--accent-color` is deliberately commented out of the dark block in
      // global.scss, so the brand orange carries over unchanged. If that ever
      // becomes a real override, this test is the reminder to update it.
      await page.goto("/");
      const accent = await page
        .locator("body")
        .evaluate((el) => getComputedStyle(el).getPropertyValue("--accent-color").trim());
      expect(accent).toBe("#f6780a");
    });

    test("renders the site without errors in dark mode", async ({ page }) => {
      const errors = collectPageErrors(page);
      await page.goto("/");
      expect(errors).toEqual([]);
    });
  });
});

/**
 * Transcript pages.
 *
 * Skipped wholesale when the build produced none — transcripts inherit their
 * article's draft status, so an unpublished talk write-up legitimately has no
 * page. The build-integration suite covers the markup unconditionally by
 * building its own fixture pair; this is the "does it work in a browser" pass.
 */
test.describe("transcript page", () => {
  test.skip(!transcriptPath, "no transcript published in this build");

  test("renders without console errors and links back to its article", async ({ page }) => {
    const errors = collectPageErrors(page);
    await gotoClean(page, transcriptPath!);

    await expect(page.locator("h1")).toBeVisible();
    const back = page.locator('a[href^="/entries/"]').first();
    await expect(back).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("every timestamp deep-links into the recording at a whole second", async ({ page }) => {
    await gotoClean(page, transcriptPath!);
    const stamps = page.locator('a[href*="youtube.com/watch"][href*="&t="]');
    expect(await stamps.count()).toBeGreaterThan(0);

    for (const href of await stamps.evaluateAll((as) => as.map((a) => a.getAttribute("href")))) {
      expect(href).toMatch(/[?&]t=\d+s$/);
    }
  });

  test("offers the markdown twin, and it is served as markdown", async ({ page, request }) => {
    await gotoClean(page, transcriptPath!);
    const link = page.locator(`a[href="${transcriptPath}.md"]`);
    await expect(link).toBeVisible();

    const response = await request.get(`${transcriptPath}.md`);
    expect(response.status()).toBe(200);
    expect(await response.text()).toContain("— transcript");
  });
});

/**
 * The footer nazar.
 *
 * Asserting the class alone would pass even if the keyframes were deleted, so
 * these check the computed transform — proof the animation actually runs.
 */
test.describe("footer nazar", () => {
  type Probe = Window & { midBlinkScale: (el: Element) => number; squash: Promise<number> };

  // Holds a running blink at its midpoint and returns the eye's height scale,
  // or 1 if nothing is blinking. Called in the same task as the click, so the
  // 220ms animation cannot be missed.
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      (window as unknown as Probe).midBlinkScale = (el) => {
        const blink = el
          .getAnimations()
          .find((a) => a instanceof CSSAnimation && a.animationName === "nazar-blink");
        if (!blink?.effect) return 1;

        blink.pause();
        blink.currentTime = Number(blink.effect.getComputedTiming().duration) / 2;
        const { transform } = getComputedStyle(el);
        blink.play();
        return transform === "none" ? 1 : new DOMMatrixReadOnly(transform).d;
      };
    });
  });

  test("is present and squashes on click", async ({ page }) => {
    // The page observes the eye to blink it on scrolling into view and to run
    // the idle blink. Skip that one element, so only the click can blink it.
    // The API stays in place: without it the script starts the idle timer.
    await page.addInitScript(() => {
      window.IntersectionObserver = class extends IntersectionObserver {
        override observe(target: Element) {
          if (!target.matches(".nazar")) super.observe(target);
        }
      };
    });
    await gotoClean(page, "/");
    const eye = page.locator(".nazar");
    await eye.scrollIntoViewIfNeeded();
    await expect(eye).toBeVisible();

    // A bare event rather than `eye.click()`, which would move the pointer onto
    // the eye, and hovering blinks it too.
    const scaleY = await eye.evaluate((el) => {
      el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      return (window as unknown as Probe).midBlinkScale(el);
    });

    expect(scaleY, "the eye did not squash at mid-blink").toBeLessThan(0.5);
  });

  test("clears its own class so it can blink again", async ({ page }) => {
    await gotoClean(page, "/");
    const eye = page.locator(".nazar");
    await eye.scrollIntoViewIfNeeded();

    await eye.click();
    await expect(eye).toHaveClass(/is-blinking/);
    // animationend removes it; a stuck class would mean one blink per page load.
    await expect(eye).not.toHaveClass(/is-blinking/, { timeout: 3000 });
  });

  // The sequence a person actually performs: move onto it, let the hover
  // animation finish, then click. Clicking mid-hover happens to work, which is
  // why the first version of these tests passed while the feature was broken.
  test("still blinks when clicked after the hover animation has settled", async ({ page }) => {
    await gotoClean(page, "/");
    const eye = page.locator(".nazar");
    await eye.scrollIntoViewIfNeeded();

    await eye.hover();
    await page.waitForTimeout(400); // let the hover blink run to completion

    // Added after the page's own click listener, so it runs after the blink has
    // been started.
    await eye.evaluate((el) => {
      const probe = window as unknown as Probe;
      probe.squash = new Promise((resolve) => {
        el.addEventListener("click", () => resolve(probe.midBlinkScale(el)), { once: true });
      });
    });
    await eye.click();
    const squashed = await page.evaluate(() => (window as unknown as Probe).squash);

    expect(squashed, "clicking after hover did not blink").toBeLessThan(0.5);
  });

  test("does not wedge itself: the class always clears, so it can blink again", async ({
    page,
  }) => {
    await gotoClean(page, "/");
    const eye = page.locator(".nazar");
    await eye.scrollIntoViewIfNeeded();

    await eye.hover();
    await page.waitForTimeout(400);
    await eye.click();
    await page.waitForTimeout(600);

    await expect(eye, "the blink class stuck, killing every later blink").not.toHaveClass(
      /is-blinking/,
    );

    // And a second blink genuinely starts, rather than being swallowed.
    const running = await eye.evaluate(async (el) => {
      el.dispatchEvent(new Event("click"));
      await new Promise((r) => requestAnimationFrame(r));
      return el.getAnimations().length;
    });
    expect(running, "a later blink never started").toBeGreaterThan(0);
  });

  test("does not animate when reduced motion is requested", async ({ browser }) => {
    // An explicit context rather than test.use(): the fixture-level option was
    // silently not applying here, which left the assertion below checking
    // nothing at all. Proven active by the guard before it is relied on.
    const context = await browser.newContext({ reducedMotion: "reduce" });
    const page = await context.newPage();

    try {
      await page.goto("/");
      expect(
        await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches),
        "reduced-motion emulation is not active",
      ).toBe(true);

      const eye = page.locator(".nazar");
      await eye.scrollIntoViewIfNeeded();
      await eye.click();

      const minScaleY = await eye.evaluate(async (el) => {
        let smallest = 1;
        for (let i = 0; i < 12; i += 1) {
          const m = new DOMMatrixReadOnly(getComputedStyle(el).transform);
          if (m.d < smallest) smallest = m.d;
          await new Promise((r) => requestAnimationFrame(r));
        }
        return smallest;
      });

      expect(minScaleY, "the eye animated despite reduced motion").toBe(1);
    } finally {
      await context.close();
    }
  });
});

/**
 * Contact details in the footer.
 *
 * Every page carries them so a reader who lands deep in the site, or an agent
 * reading one Markdown twin, always has a route back to the author.
 */
test.describe("footer contact details", () => {
  for (const path of ["/", "/entries/", "/about"] as const) {
    test(`${path} carries email, GitHub and LinkedIn in the footer`, async ({ page }) => {
      await gotoClean(page, path);
      const footer = page.getByRole("contentinfo");

      await expect(footer.getByRole("link", { name: /hello@jgreen\.one/ })).toBeVisible();
      await expect(footer.getByRole("link", { name: /github\.com\/jgreen01/ })).toBeVisible();
      await expect(footer.getByRole("link", { name: /linkedin\.com\/in\/jgreen01/ })).toBeVisible();
    });
  }

  test("the email is a mailto link and the profiles are absolute", async ({ page }) => {
    await gotoClean(page, "/");
    const footer = page.getByRole("contentinfo");

    await expect(footer.getByRole("link", { name: /hello@jgreen\.one/ })).toHaveAttribute(
      "href",
      "mailto:hello@jgreen.one",
    );
    for (const name of [/github/, /linkedin/]) {
      const href = await footer.getByRole("link", { name }).getAttribute("href");
      expect(href).toMatch(/^https:\/\//);
    }
  });
});
