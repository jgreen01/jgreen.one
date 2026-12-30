# AGENTS.md

Shared guidance for coding agents working on **jgreen.one** (Jon Green's personal website — Astro static site deployed to AWS).

Two working systems: session notes go to `~/.session-notes/`; larger tasks live in `todo/`.

## 🛑🛑🛑 CRITICAL GIT POLICY — READ THIS FIRST 🛑🛑🛑

> # ⛔ NEVER `git commit` OR `git push` UNTIL JON EXPLICITLY SAYS SO. ⛔
>
> **This is an absolute, non-negotiable, no-exceptions rule.** There is no situation
> in which you may commit or push on your own initiative. Not to "finish up," not to
> "save progress," not because the work is obviously done, not because it seems safe,
> not because a previous task ended with a commit. **If in doubt, DO NOT COMMIT.**

**The ONLY trigger** is Jon stating, in the current request, an explicit instruction
to commit or push (e.g. "commit this", "commit and push", "push it"). Anything less —
silence, approval of the work itself, "looks good", "thanks" — is **NOT** permission.

- After completing work: summarize the changes, then **STOP**. Stage nothing. Wait.
- Do **not** run `git commit`, `git push`, `git commit --amend`, or any committing
  command speculatively or "to be helpful."
- Permission is **single-use**: it applies to that one commit/push only. The next
  change requires a fresh, explicit go-ahead.
- When Jon *does* ask: read the full `git diff --cached`, scan for blockers (secrets,
  debug output, conflict markers, files that shouldn't be committed), and draft the
  message from the actual diff — never from `--stat` alone.

🛑 If you are about to type `git commit` or `git push` and Jon did not explicitly ask
in this turn — **STOP. You are violating the policy.** 🛑

### Conventional Commits

Use [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/): `<type>[optional scope]: <description>`.

- `feat` (new feature), `fix` (bug fix); also `docs`, `chore`, `refactor`, `style`. Scope is a codebase area, e.g. `feat(seo):`, `style(EntryCard):`.
- Description follows the colon + space; optional body one blank line later; breaking changes use `!` after type/scope or a `BREAKING CHANGE:` footer.
- Keep commits small and focused.

## Session Notes

Write detailed, permanent session logs to `~/.session-notes/`. Notes must be complete enough that if the user forgot everything, they could read them and immediately resume.

**Location:** Always `~/.session-notes/YYYY-MM-DD-[topic].md`. Never use a project-local `.session-notes/` folder. Use descriptive topic names (prefix project ones with `jgreen-one-`).
**Append-only.** Never edit, overwrite, or delete existing content.
**No secrets.** Never include tokens, passwords, connection strings, or private keys.

### Process
1. **Always run `date "+%Y-%m-%d"` first** — use it for the filename. Never assume the date from conversation context.
2. Determine filename: `~/.session-notes/YYYY-MM-DD-jgreen-one-[topic].md`
3. If the file is new, create it with a header: `# Session: YYYY-MM-DD — [Topic]` (date only).
4. Append entries in the format below.

### What to Capture
- 💻 Exact commands run
- 📤 Output / results seen
- ✅ What worked
- ❌ What failed
- 💡 Decisions made
- 🗂️ System state
- ⚠️ Gotchas
- ➡️ Next steps

## TODO Task Management

Larger tasks are tracked as files in `todo/` (see `todo/README.md`):
- `todo/TODO-INDEX.md` — master index, grouped by HIGH/MEDIUM/LOW.
- `todo/TEMPLATE-task.md` — copy this for new tasks.
- `todo/done/` — completed tasks filed away for reference (see below).
- `todo/boneyard/` — abandoned tasks with reasons.

Task IDs use bare base36 (no padding, no prefix): `1`, `2`… `9`, `A`, `B`… `Z`, `10`… Filename: `<id>-<slug>.md`. Reference tasks as "task 1", "task A", etc. Assign the next sequential ID when creating a task; never reuse a retired ID.

Update each task's **Status** and **Log** as work progresses. When done, mark it `DONE` and move it to "Recently Resolved" in the index — the file stays in `todo/`. If abandoned, move the file to `boneyard/` with a reason.

**Secret check — run this every time.** After adding or updating any task file,
run `npm run check:secrets`. It scans the **whole repository — source code
included** for secret-shaped *values*: AWS keys, GitHub and Anthropic tokens,
PEM blocks, JWTs, credentials in URLs, AWS account IDs. It exits non-zero on a
find and reports every match redacted, never echoing the value into the
terminal or a CI log.

A **pre-commit hook blocks any commit that stages a credential or an
infrastructure identifier.** It is in `.githooks/pre-commit` so it is
version-controlled; enable it once per clone:

```bash
git config core.hooksPath .githooks     # required after a fresh clone
npm run check:secrets                   # whole repo
npm run check:secrets:staged            # just what is about to be committed
```

The hook scans the **staged blob**, not the working tree — a secret can be
staged and then edited out of the file, and the commit would still carry it.
Bypass with `git commit --no-verify` only when you are certain, and say why.

**Suppressing a false positive.** Fixtures sometimes need credential-shaped
values. Mark them, never disable the scanner:

```js
AWS_ACCESS_KEY_ID: "AKIAFAKEFAKEFAKEFAKE", // check-secrets: ignore
```

`check-secrets: ignore` covers that line and the next one only.
`check-secrets: ignore-file` in the first 20 lines exempts a whole file — use
it only where every value is synthetic, as in `tests/unit/secrets.test.ts`.

It detects by shape, not by a stored list, so it catches identifiers it has
never been told about. It enforces the **infrastructure-identifier rule** (see
*Environment & Secrets*) only in part:

- **AWS account IDs, Route 53 hosted zone IDs and CloudFront distribution IDs
  are errors** and block a commit. The report keeps them apart from
  credentials: an ID has nothing to rotate, it only has to stop being written
  down.
- **Other kinds** (certificate, invalidation and WAF IDs, ARNs without an
  account in them) **aren't recognised at all.**

So the hook is a backstop, not the rule. Check anything infrastructure-related
by hand before committing. The hook never sees commit messages, so check those
by hand too.

A test that needs an ID-shaped value uses a synthetic one containing
`EXAMPLE` behind a suppression marker (see `tests/unit/secrets.test.ts`), or a
value that is plainly not ID-shaped (`E-FAKE-DISTRIBUTION`) when the code only
passes it through.

Note the older `scripts/validate_guides.mjs` greps for the *words* "secret" and
"password", so it fires on prose about handling secrets and misses real keys
entirely. `check-secrets` is the one to trust.

**Done folder rule:** Never move a task to `todo/done/` unless Jon explicitly asks (e.g. "move task 1 to done"). Completing a task is not permission to file it. Tasks remain in `todo/` marked DONE until Jon says to file them. See `todo/done/README.md` for the exact steps.

## Commands

```bash
npm install                 # install dependencies
npm run dev                 # dev server at http://localhost:4321
npm run build               # build to ./dist
npm run preview             # preview the production build
./scripts/deploy.sh         # build + sync to S3 + invalidate CloudFront (reads Terraform outputs)
node scripts/validate_guides.mjs   # validate guides / scan for secrets

# Managed media (images, PDFs, video — S3, not git)
npm run media:check         # reconcile public/media/, S3 and media-manifest.json
npm run media:pull          # hydrate public/media/ from S3 (a clean checkout has none)
npm run media:push          # upload and refresh the manifest

# Transcripts (see guides/transcripts.md)
./scripts/vtt-to-transcript.mjs --out src/content/transcripts/<slug>.md   # (re)generate a body

# Infrastructure (Terraform)
cd infra/live && terraform plan     # preview infra changes
cd infra/live && terraform apply    # apply infra changes
```

## Architecture

- **Frontend:** Astro 5 + Tailwind CSS v4 (via `@tailwindcss/vite`) + TypeScript. Integrations: sitemap, mdx, astro-favicons; Markdown uses remark-gfm.
- **Content:** two Astro content collections, both wired in `src/content.config.ts` (Astro 7 ignores the old `src/content/config.ts` path).
  - `entries` — blog posts AND projects live in `src/content/entries/` as `.md`, distinguished by the `kind` field (`blog` | `project`). Drafts (`draft: true`) are filtered out of builds.
  - `transcripts` — talk transcripts in `src/content/transcripts/`. Not posts: each names the `entries` id it belongs to and inherits that entry's draft status. Bodies are **generated** by `scripts/vtt-to-transcript.mjs` from a committed `.vtt` — edit the `.corrections.json` sibling, never the Markdown body. See `guides/transcripts.md`.
- **Layouts/pages:** `Base` → `PageLayout` / `ArticleLayout`. Routes include `/`, `/about`, `/contact`, `/blog`, `/projects`, `/entries`, `/entries/[slug]`, `/tags`, `/tags/[tag]`, `/404`, plus the machine-readable set: `/llms.txt`, `/entries/[slug]/index.md`, and per transcript `/entries/[slug]/transcript`, `/entries/[slug]/transcript.md` and `/entries/[slug]/captions.vtt`.
- **Infra (Terraform in `infra/`):** S3 (private, OAC, encryption, versioning) + CloudFront (PriceClass_100, `function.js` for clean-URL rewrites) + ACM (us-east-1) + Route 53. `bootstrap/` sets up the state backend; `live/` is the production stack.
- **Deploy:** `scripts/deploy.sh` pulls Terraform outputs, runs `npm ci && npm run build`, `aws s3 sync ./dist --delete`, then a CloudFront `/*` invalidation, then an IndexNow submission of the URLs whose sitemap entry changed (`scripts/indexnow.mjs`; key in `public/indexnow-key.txt`, public by design). A failed submission warns and never fails the deploy.

## Repository Layout & Change Scope

- Review the repository structure before assumption-heavy changes.
- Prefer minimal, localized edits within the area relevant to the current task.
- Preserve existing structure, naming, and design tokens unless the task requires otherwise.
- Treat `astro.config.mjs`, `tailwind.config.mjs`, and `infra/` as cross-cutting; change them only when the task requires it.

## Environment & Secrets

- AWS account: not recorded here — run `aws sts get-caller-identity` to confirm
  which account the CLI is pointed at. The CLI/credentials must be working before any `terraform`/`aws`/`deploy.sh` command.
- Never commit secrets or write real secret values into Terraform; use placeholders (e.g. the billing-alert email) and let the user fill them in.
- **Never hardcode infrastructure identifiers; look them up fresh each time**
  (decided 2026-09-22). That means the IDs a provider assigns: AWS account IDs,
  Route 53 hosted zone IDs, CloudFront distribution and invalidation IDs,
  certificate IDs, ARNs, and resource IDs generally. Their source of truth is
  Terraform state and the AWS API, not a copy in a file. IDs change when a
  resource is recreated (a rebuilt CloudFront distribution or hosted zone gets a
  new one), so a copy written down goes stale, and whatever uses it breaks or
  points at the wrong resource. Looking them up also keeps the config working
  unchanged in another account. That holds for a private repo too; this one
  being public is a second reason, not the main one. The rule covers **every
  committed file and every commit message**. Instead:
  - **Terraform:** reference them, e.g. `aws_route53_zone.primary.zone_id`,
    `aws_cloudfront_distribution.cdn.id`,
    `data.aws_caller_identity.current.account_id`.
  - **Shell commands:** look them up with
    `terraform -chdir=infra/live output -raw <name>` (`hosted_zone_id`,
    `cloudfront_id`, `cloudfront_domain`, `site_bucket`), or the AWS CLI, e.g.
    `aws sts get-caller-identity`,
    `aws route53 list-hosted-zones-by-name --dns-name jgreen.one`.
  - **Tests:** discover them at runtime or read an environment variable. A
    fixture that needs an ID-*shaped* value uses a synthetic one, never the real
    one (`123456789012` for an account).
  - **Docs, task files, commit messages:** a placeholder (`<zone-id>`,
    `<distribution-id>`), or name the resource instead.

  **Not covered:** the DNS records Terraform has to manage (verification tokens
  and SPF, which are public by design); AWS-published constants; names you
  define yourself in Terraform, such as the bucket name (though
  `terraform output -raw site_bucket` still beats repeating it); and session
  notes in `~/.session-notes/`, which live outside the repo and may keep IDs for
  resuming work.

  The working tree was cleaned of zone and distribution IDs on 2026-09-22; git
  history was deliberately not rewritten, so older commits still contain them.
  **Don't copy an ID out of history into anything new.**
- `*.tfstate`, `.terraform/`, and `.env*` are gitignored — keep it that way.
- Redact any secret that must appear in notes or output: `sk_live_…` → `sk_live_****last4`.
- If a secret leaks into git, rotate it immediately and purge it from history.

## Guides

How-tos, runbooks, and reference docs live in `guides/` (template: `guides/TEMPLATE.md`).

- **Naming:** `descriptive-name.md`. Put the date in the front-matter. Optional front-matter: `owner`, `status` (draft|published), `created`, `last_reviewed`, `summary`.
- **Keep doc types separate:** tutorials (learning paths), how-to guides (task recipes), reference (complete API/CLI/config description), explanation (rationale/trade-offs).
- **Each doc:** scope/non-scope up top, prerequisites, copy-paste steps, verification checks, troubleshooting, links. Second person, present tense, active voice; code-first examples; one purpose per doc.
- **Validate before committing:** `node scripts/validate_guides.mjs` (fails on secret-like tokens; extensible for link/front-matter linting). Optionally wire it into `.githooks/pre-commit`.

## Testing & TDD

This project should be developed test-first. The rules below are adapted from a more mature testing setup and apply to any non-trivial logic (content utilities, the `entries` collection helpers, tag aggregation, SVG/Avatar parsing, build/deploy wrappers, and future `/_llm/*` endpoints).

**TDD cycle — always in this order:**
1. Write a failing test that defines the expected behavior (RED).
2. Write the minimum code to make it pass (GREEN).
3. Refactor without breaking tests (REFACTOR).

Never write implementation first. If you find yourself writing code before a test exists, stop and write the test.

**Tests must be hermetic — no live external calls.**
- Never hit the network, AWS (S3/CloudFront/Route 53), or run `scripts/deploy.sh` / `terraform apply` from a test.
- Never read or write real `dist/`, `public/`, or live `src/content/entries/` data. Use fixtures and temp dirs so tests are deterministic and order-independent.
- For content-collection logic, feed in fixture markdown/frontmatter — don't depend on whatever happens to be in `src/content/` today.

**Mock external commands; assert exact args; assert invariants.**
- When testing anything that shells out (the deploy/build wrapper, AWS CLI calls), mock the call, assert the exact arguments, and assert safety invariants — e.g. no secret, env value, or credential ever appears in a command or in built output.

**Recorded fixtures, never arbitrary mocks.** If a test needs external data (an API/build response), capture a real response once into `tests/fixtures/<area>_<case>.json` and inject it through a thin shim. Don't return arbitrary hand-written strings from a mock — arbitrary values hide real bugs.

**Keep slow tests out of the default run.** Fast unit tests run by default; gate slow integration tests (a full `astro build`, anything touching the filesystem heavily) behind a separate script or test tag so the inner loop stays quick.

**Verify, don't trust.** Don't take a reported "tests pass" at face value:
1. Run the tests yourself and confirm the count and pass rate.
2. Read at least one implementation file and spot-check it actually does what the test asserts (no hardcoded hacks matching the assertion).
3. For complex logic, read the whole implementation — that's where a plausible-looking version is subtly wrong in ways the test shares the same wrong assumption about.

**Manual smoke test after changes.** Tests pass in isolation; real bugs surface when the full stack runs. After any meaningful change, run `npm run build` + `astro check`, then load `npm run dev` (or `npm run preview`) and eyeball the affected page — correct render, no console errors, links work.

**The stack is installed** (task 4). Four suites, only the first runs by default:

```bash
npm test           # Vitest unit tests — the inner loop, ~2s
npm run test:watch # same, in watch mode
npm run test:cover # with a coverage report
npm run test:build # build integration: astro build + assertions on dist/ (~13s)
npm run test:e2e   # Playwright: chromium and mobile (CI adds firefox and webkit)
npm run test:e2e:ui     # Playwright UI mode — time-travel debugger, pick selectors
npm run test:e2e:headed # watch the tests drive a real browser
npm run test:e2e:debug  # inspector, pauses on each step
npm run smoke      # walk the pages in 2 viewports × 2 themes, screenshot each,
                   # fail on console errors or a sub-resource 4xx (needs a
                   # running `npm run dev` or `npm run preview`)
pytest tests/infra # live AWS resource validation — read-only, needs credentials
```

Layout: `tests/unit/*.test.ts`, `tests/integration/`, `tests/e2e/`, `tests/infra/`,
fixtures in `tests/fixtures/`. Use `astro check` for type-level coverage.

**`.astro` files cannot be unit-tested.** Vitest has no Astro component renderer, and
`astro:content` is a virtual module that only exists during a build. So non-trivial
component logic is extracted to plain modules under `src/utils/` (plus
`src/content/schema.ts` for the Zod schema, importing `astro/zod` rather than
`astro:content`). Components stay thin wrappers. **Extend the helper and its tests
rather than reintroducing logic into a `.astro` frontmatter block** — anything that
lives there is untestable by everything except Playwright.

**Reading the coverage report:** Vitest's `text` reporter omits rows for files at 100%
on every metric, so a short table is good news. A missing row means either "perfect" or
"never loaded" — check the `html` or `json` report to tell them apart.

**Firefox and WebKit run in CI.** Locally, `npm run test:e2e` runs chromium and a
Chromium-driven iPhone 13 project. `E2E_FIREFOX=1 npm run test:e2e` adds Firefox;
run it when a change could behave differently across engines. WebKit needs system
libraries that `npx playwright install` alone does not provide; without them its
network process dies on every HTTP navigation. Run `npx playwright install-deps
webkit` (needs sudo), then `E2E_WEBKIT=1 npm run test:e2e`. CI installs the deps
and runs all of them.

**Local browser runs are limited** to one to three workers, depending on load and
free memory, at low priority (`tests/e2e/workers.ts`). Run one full suite at a
time. Browser temp files go to `~/.cache/jgreen-pw-tmp`, not `/tmp`.

## Validation

- After editing site code, run `npm run build` (and `astro check`) to confirm it compiles and type-checks.
- After editing Terraform, run `terraform plan` in `infra/live` and show the plan before applying.
- Run `npm test` and follow the **Verify, don't trust** rule above. Run `npm run test:build` and `npm run test:e2e` too when the change touches routing, content, layouts or components.
- After editing Terraform **and applying**, run `pytest tests/infra` to confirm the deployed resources match intent.
- If something can't be validated locally, say so clearly before asking to continue.
