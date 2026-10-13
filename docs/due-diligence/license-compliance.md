# License & Compliance Audit — ShopNex API

**Audit date:** 2026-09-01
**Auditor:** license-compliance-auditor (assessment-only pass)
**Repo:** `shopnex-api` @ `1.0.0`, branch `main`, HEAD `3eb0c71`
**Scope:** project license consistency, dependency license inventory (prod + dev), copied/third-party code, PII in seed/fixtures, contributor identities.

> This pass made **no source changes**. No `LICENSE` file was created and `package.json` was not edited. Every required change is recorded below for the owner to action.

---

## Verdict: `FIXABLE`

**Reason.** There are no deal-killers. The production dependency tree is **100% permissive** (MIT / ISC / BSD / Apache-2.0 / BlueOak-1.0.0 / 0BSD / MIT-0 / Python-2.0) — **no GPL, AGPL, LGPL, SSPL, BUSL, Elastic, CC-BY-SA, or non-commercial license anywhere in the production tree**. Seed data is synthetic. There is no vendored or copy-pasted third-party code. Git history contains only **2 distinct contributor identities**.

What blocks a sale *today* is the project's **own license, which is unstated and self-contradictory across four locations**: the README advertises MIT and links to a `LICENSE` file that does not exist; `package.json` has no `license` field; the OpenAPI specs declare a "Commercial Marketplace License"; and an email template asserts proprietary "All rights reserved." These are mechanical to fix **once the owner decides which license actually applies** and supplies the copyright-holder name. Until then the repo cannot be represented as MIT (or anything) with a straight face.

Also outstanding (not blocking, but a buyer's lawyer will ask):
- The bulk of commits (27 of 35) are authored by `front-devs <freelancaccoun@gmail.com>`, an apparent freelancer account. The owner needs a signed work-for-hire / IP-assignment covering those contributions.
- Tracked planning files (`task.md`, `implementation_plan.md`) openly describe the repo as built "to sell on marketplaces (CodeCanyon, MicroAcquire, Acquire.com)" and still contain unresolved "User Review Required" prompts.

---

## 1. License inconsistencies

| # | Claim location | What it says | Actual state | Required fix |
|---|----------------|--------------|--------------|--------------|
| 1 | `README.md:11` | `[![License: MIT]](LICENSE)` badge + link | **No `LICENSE` file exists** at repo root (confirmed: `git ls-files` shows none tracked; none on disk) | Add a real `LICENSE` file at repo root. Blocking. |
| 2 | `package.json` | *(no `"license"` field at all)* | Absent. `license-checker` reports the project as `MIT*` (guessed from README, not declared) | Add `"license": "MIT"` (or the SPDX id the owner chooses). |
| 3 | `docs/openapi.yaml:9-11`, `docs/api/openapi.yaml:9-11`, `docs/api/openapi.json:11-13` | `license.name: "Commercial Marketplace License"` with `license.url: https://opensource.org/licenses/MIT` | Internally contradictory (name says commercial, URL points to MIT) **and** contradicts the README's MIT badge | Reconcile to the chosen license. If MIT: set `name: MIT`, `url: https://opensource.org/licenses/MIT`. Regenerate `docs/api/openapi.json` (offline spec) to match. |
| 4 | `src/infrastructure/email/emailTemplates.ts:32` | `&copy; ${year} Shopnex Inc. All rights reserved.` | "All rights reserved" asserts a proprietary reservation inconsistent with an MIT release; also names a legal entity ("Shopnex Inc.") whose existence/ownership is unconfirmed | Decide: keep as product branding in outbound email copy (acceptable, it is end-user-facing marketing text, not a source-license header) **or** soften. At minimum confirm "Shopnex Inc." is a real entity the seller controls, or replace with a placeholder. Not blocking on its own. |
| 5 | `docs/openapi.yaml:6-8` (+ `docs/api/*`) | `contact.name: "ShopNex Engineering Team"`, `contact.url: https://github.com/shopnex/shopnex-api` | Points at a GitHub org/repo (`github.com/shopnex`) that is presumably not the seller's; same URL appears in `README.md`, `CONTRIBUTING.md` clone instructions | Replace with the buyer's / a neutral placeholder before sale, or note that the `shopnex` GitHub namespace is *not* part of the asset. Not a license issue; consistency/branding. |
| 6 | `CONTRIBUTING.md` | Describes contribution process, PR checklist | Does **not** state a license or a CLA / DCO | Add a license reference and (recommended) a DCO or CLA line so future contributions are covered. Recommended. |

**Net:** README + `package.json` + OpenAPI specs + email template must all agree on one license. Owner must confirm the intended license (README implies **MIT**; OpenAPI implies **commercial/proprietary** — these are opposites) and provide the **copyright holder name** (do not invent one).

### If the owner confirms MIT (recommended action for a clean resale)
Create `LICENSE` at repo root — standard MIT text, `Copyright (c) 2026 <COPYRIGHT HOLDER — TO BE PROVIDED BY OWNER>`. Set `package.json` `"license": "MIT"`. Update the three OpenAPI files' `license` block to MIT. Leave the email template as end-user branding or adjust per row 4. **This pass did not perform any of these edits.**

### If the owner intends a proprietary / commercial marketplace license
Remove the MIT badge from `README.md`, add a `LICENSE` file with the actual commercial terms (e.g. CodeCanyon Regular/Extended, or a custom EULA), set `package.json` `"license": "SEE LICENSE IN LICENSE"` or `"UNLICENSED"`, and fix the OpenAPI `license.url` (currently mislinked to MIT).

---

## 2. Dependency license inventory

`node_modules/` is present. `npx license-checker` ran successfully.

- Production tree (`--production`): **205 packages**
- Full tree (prod + dev): **581 packages**
- Dev-only: ~376 packages

### 2.1 Production tree — license distribution (205 packages)

| License | Count | Resale-safe? | Notes |
|---|---|---|---|
| MIT | 163 | Yes | Permissive |
| Apache-2.0 | 11 | Yes | Permissive; patent grant. Incl. `mongodb`, `bson`, `mongoose`-adjacent `kareem`, `reflect-metadata`, `swagger-ui-dist` |
| ISC | 11 | Yes | Permissive (MIT-equivalent) |
| BlueOak-1.0.0 | 8 | Yes | OSI-approved permissive (the `isaacs` toolchain: `glob`, `lru-cache`, `minimatch`, `minipass`, `path-scurry`, `jackspeak`, `@isaacs/cliui`, `package-json-from-dist`) |
| BSD-3-Clause | 5 | Yes | Permissive. Incl. `bcryptjs`, `qs`, `fast-uri` |
| BSD-2-Clause | 3 | Yes | Permissive. Incl. `dotenv` |
| ISC/Python-2.0 | 1 | Yes | `argparse@2.0.1` — PSF (Python-2.0) license, permissive & GPL-compatible. Transitive via `swagger-jsdoc → @apidevtools/swagger-parser → js-yaml` |
| MIT-0 | 1 | Yes | `nodemailer@9.0.6` — MIT with attribution waived; strictly more permissive than MIT |
| 0BSD | 1 | Yes | `tslib@1.14.1` — public-domain-equivalent |
| MIT* | 1 | n/a | `shopnex-api@1.0.0` **(the project itself)** — the `*` = license-checker could not find a declared license and guessed. See §1 rows 1-2. |

**No copyleft or source-available license is present in the production dependency tree.** Nothing here forces disclosure, share-alike, or blocks commercial resale.

### 2.2 Direct production dependencies (from `package.json`, resolved versions)

| Package | Resolved | License | Concern | Note |
|---|---|---|---|---|
| bcryptjs | 3.0.3 | BSD-3-Clause | No | |
| cors | 2.8.6 | MIT | No | |
| dotenv | 17.4.2 | BSD-2-Clause | No | |
| express | 5.2.1 | MIT | No | |
| express-mongo-sanitize | 2.2.0 | MIT | No | |
| express-rate-limit | 8.7.0 | MIT | No | |
| helmet | 8.3.0 | MIT | No | |
| ioredis | 6.0.0 | MIT | No | |
| jsonwebtoken | 9.0.3 | MIT | No | |
| mongoose | 9.9.4 | MIT | No | ODM; underlying `mongodb` driver is Apache-2.0 (fine) |
| multer | 2.3.0 | MIT | No | pulls `busboy`/`streamsearch` — see §2.4 |
| nodemailer | 9.0.6 | MIT-0 | No | |
| pino | 10.3.1 | MIT | No | |
| pino-pretty | 13.1.3 | MIT | No | |
| reflect-metadata | 0.2.2 | Apache-2.0 | No | |
| slugify | 1.6.9 | MIT | No | |
| stripe | 22.6.0 | MIT | No | |
| swagger-jsdoc | 6.3.0 | MIT | No | |
| swagger-ui-express | 5.0.1 | MIT | No | pulls `swagger-ui-dist` (Apache-2.0) → `@scarf/scarf` — see §2.4 |
| tsyringe | 4.10.0 | MIT | No | |
| uuid | 14.0.2 | MIT | No | |
| zod | 4.4.3 → 4.5.2 | MIT | No | |

### 2.3 Dev-dependency licenses (dev-only — informational)

Full-tree summary adds only permissive licenses plus:

| License | Count (full tree) | Where | Assessment |
|---|---|---|---|
| `(MIT OR CC0-1.0)` | 3 | dev tooling | Dual — both options permissive. Fine. |
| CC-BY-4.0 | 1 | `caniuse-lite@1.0.30001810` | **Dev-only.** Chain: `ts-jest → @babel/core → @babel/helper-compilation-targets → browserslist → caniuse-lite`. CC-BY-4.0 covers the browser-support **data**, not code; attribution-only; never shipped in `dist/`. Acceptable for resale; listed separately per policy. |

No GPL/AGPL/LGPL/SSPL/BUSL/Elastic/CC-BY-SA in the dev tree either. (`eslint@8.57.1` and all `@typescript-eslint/*`, `jest`, `ts-jest`, `tsx`, `typescript`, `prettier`, `supertest` are MIT/Apache-2.0/ISC/BSD.)

### 2.4 Flagged / noteworthy items (none blocking)

1. **`@scarf/scarf@1.4.0` (Apache-2.0) — in the *production* tree.** Chain: `swagger-ui-express → swagger-ui-dist → @scarf/scarf`. License is fine. Behavioural note only: Scarf is an install-time analytics/telemetry package that can phone home during `npm install`. It is inert inside `swagger-ui-dist` at runtime and honours `SCARF_ANALYTICS=false` / `DO_NOT_TRACK=1`. A cautious buyer may want it noted or the env var set in CI/Docker. **Not a licensing problem.**
2. **`argparse@2.0.1` — `Python-2.0` (PSF) license.** Unusual SPDX string but it is a permissive, GPL-compatible license. Safe to resell. Transitive dev+prod via `js-yaml`.
3. **`nodemailer@9.0.6` — `MIT-0`.** More permissive than MIT (no attribution requirement). Fine.
4. **Packages with no `license` field in their own `package.json`** (license-checker resolved each to **MIT** from a bundled LICENSE file): `busboy@1.6.0` (prod, via `multer`), `streamsearch@1.1.0` (prod, via `busboy`), `exit@0.1.2` (dev, via `jest`). Low risk — each ships an MIT `LICENSE` file — but a buyer's SBOM tool may flag them as "unknown." Worth a footnote in the sale listing.
5. **`shopnex-api@1.0.0` reports `MIT*`** — the project's own missing license declaration (see §1).

---

## 3. Third-party / copied code

**No vendored code, no large pasted blocks, no foreign copyright headers found.**

- `grep -rniE "copyright|SPDX-License-Identifier|all rights reserved" src tests` → **1 hit**, `src/infrastructure/email/emailTemplates.ts:32` — the project's *own* "© {year} Shopnex Inc. All rights reserved." in an outbound-email HTML footer (see §1 row 4). Not third-party.
- `grep -rniE "borrowed from|adapted from|copied from|based on|stackoverflow|gist.github|geeksforgeeks|medium.com|dev.to|tutorial" src tests` → **no matches**.
- Commit messages: no "borrowed", "adapted", "copied", "snippet from", "stack overflow" references.
- No `Co-Authored-By`, and no `Claude` / `Copilot` / `ChatGPT` / "Generated with" trailers in git history.
- No `vendor/`, `third_party/`, or `lib/` copy directories in `src/`.

Nothing here requires attribution or a NOTICE file beyond what the dependency licenses themselves carry.

---

## 4. Privacy / real-data findings

**Seed data is synthetic. No real PII found.**

`src/infrastructure/database/seeds/seedData.ts`:
- Users: `admin@shopnex.com` / `customer@shopnex.com` (own-domain placeholders), names "System Admin" and "Alex Morgan" (generic), passwords are obvious placeholders (`Admin@SecurePassword123!`).
- Addresses: `100 Silicon Way, San Francisco, CA 94107` and `452 Pinecrest Blvd, Seattle, WA 98101` — fictional street addresses; the ZIPs are real city ZIPs but no real person is attached. Acceptable as fixtures.
- No phone numbers, no credit-card numbers, no SSNs. (The `grep` "phone-like" hits are Unsplash photo IDs in image URLs, not phone numbers.)
- Product image URLs point to `images.unsplash.com` (Unsplash License — free commercial use, no attribution required). Fine, but the buyer may want to self-host images rather than hot-link.

Other scans:
- `.env.example` — all placeholder values (`sk_test_your-stripe-secret-key`, `smtp.mailtrap.io`, `your-super-secret-jwt-key-change-this`). No real secrets. No real hostnames.
- `.github/workflows/ci.yml` — uses a throwaway `JWT_SECRET: super-secret-ci-testing-jwt-key-32chars` and `localhost` service containers. No real credentials.
- No real company names, internal hostnames, private API endpoints, or client names in `src/`, `tests/`, `docs/`, or git history. References to "Stripe", "Cloudinary", "MongoDB", "Redis" are legitimate third-party service integrations, not client/proprietary references.
- `git log` grep for `acme|contoso|initech|confidential|proprietary|do not distribute|internal use` → no matches.
- No secrets committed historically (spot-checked; `.env` is git-ignored and never tracked).

Brand names `Shopnex` / `ShopNex` / `shopnex.store` / `shopnex.com` / `Shopnex Inc.` appear throughout as the product's own identity. These are **not** third-party references, but the seller should confirm they own (or the buyer is expected to rename) the `shopnex` name, the `shopnex.store` domain, and the `github.com/shopnex` namespace referenced in README/CONTRIBUTING/OpenAPI. Trademark/domain clearance is outside this audit's scope — flagged for the sale checklist.

---

## 5. Authorship — git history contributor identities

`git log --format='%an <%ae>'` over all 35 commits → **2 distinct identities:**

| # | Identity | Commits | Dates | Notes |
|---|----------|--------:|-------|-------|
| 1 | `ajay mishra <ajay7415.mishra@gmail.com>` | 8 | 2026-08-26 → 2026-08-29 | Initial scaffold. Matches the repo owner. |
| 2 | `front-devs <freelancaccoun@gmail.com>` | 27 | 2026-08-30 → 2026-09-01 | Bulk of the implementation. Email (`freelancaccoun@gmail.com`) suggests a freelancer/contract account. |

Author and committer fields agree for every commit. No other names or emails appear anywhere in history.

**Action for the owner:** obtain a signed IP-assignment / work-for-hire agreement from the person behind `front-devs <freelancaccoun@gmail.com>` (and confirm `ajay mishra` is the seller or has assigned rights). Without documented rights to *both* identities' contributions, the seller cannot convey clean title to the codebase. This is a standard closing item, not evidence of a defect — but it must be produced.

---

## 6. Housekeeping (buyers read these as signal)

| Item | Finding |
|---|---|
| `TODO` / `FIXME` / `HACK` / `XXX` in `src` + `tests` | **0 real.** 1 false positive: `tests/integration/coupons.test.ts:136` uses coupon code string `'HACKED'`. |
| `@ts-ignore` / `@ts-nocheck` / `@ts-expect-error` | **0.** |
| `eslint-disable` | **2, both legitimate:** `src/shared/types/express.d.ts:1` (`no-namespace` for Express type augmentation), `tests/unit/ci.test.ts:87` (`no-var-requires` in a test). |
| Stray planning files (tracked) | `task.md` (build checklist) and `implementation_plan.md` (15 KB) are committed at repo root. `implementation_plan.md` states the project is *"Designed to sell on marketplaces (CodeCanyon, MicroAcquire, Acquire.com)"* and contains unresolved *"User Review Required"* / *"Please confirm the project name"* prompts. `plan/phase.md` exists on disk but is git-ignored (`plan/` in `.gitignore`) so it will not transfer. |
| Recommendation | Move `task.md` + `implementation_plan.md` to `docs/` or delete before listing. They advertise the resale intent and read as unfinished. Recommend — do not delete unilaterally. |
| Other | `README.md` test-count/coverage badges (43 suites / 406 tests / 94%) are self-asserted and were recently churned (commits `4316800`, `61bf9c4`, `3eb0c71`); verify they match `npm run test:coverage` output before sale. Out of scope for this audit. |

---

## 7. Action list

### Blocking (must clear before sale)

1. **Decide the project license.** README says MIT; OpenAPI specs say "Commercial Marketplace License." Pick one. (§1)
2. **Add a `LICENSE` file at repo root** matching that decision. The README badge currently links to a non-existent file. (§1 row 1)
3. **Set `package.json` `"license"`** to the matching SPDX id (`"MIT"`, or `"UNLICENSED"` / `"SEE LICENSE IN LICENSE"` for a commercial EULA). (§1 row 2)
4. **Reconcile the three OpenAPI files** (`docs/openapi.yaml`, `docs/api/openapi.yaml`, `docs/api/openapi.json`) `license` block — the `name` and `url` currently disagree with each other and with the README. Regenerate the offline `openapi.json`. (§1 row 3)
5. **Produce a signed IP-assignment / work-for-hire** covering `front-devs <freelancaccoun@gmail.com>` (27 of 35 commits). (§5)
6. **Supply the copyright-holder legal name** for the `LICENSE` file. The auditor must not invent one — leave `<COPYRIGHT HOLDER — TO BE PROVIDED BY OWNER>` as a marked placeholder until provided. (§1)

### Recommended (buyer's counsel will raise these)

7. Confirm ownership of / plan to transfer the `shopnex` name, `shopnex.store` domain, and `github.com/shopnex` GitHub namespace, or document them as excluded and require the buyer to rename. (§1 row 5, §4)
8. Resolve the `emailTemplates.ts:32` "Shopnex Inc. All rights reserved." line — confirm the entity is real/owned or replace with a placeholder. (§1 row 4)
9. Add a license reference (and ideally a DCO/CLA line) to `CONTRIBUTING.md`. (§1 row 6)
10. Move `task.md` and `implementation_plan.md` into `docs/` or remove them; `implementation_plan.md` openly states the resale intent and has unanswered review prompts. (§6)
11. Note in the sale listing: `busboy`, `streamsearch`, `exit` carry no `license` field in their own `package.json` (resolved to MIT via bundled LICENSE files); `@scarf/scarf` (prod, transitive) does install-time telemetry — consider setting `SCARF_ANALYTICS=false` in CI/Dockerfile. (§2.4)
12. Optionally self-host the Unsplash product images in seed data rather than hot-linking `images.unsplash.com`. (§4)

### Confirmed clean (no action)

- Production dependency tree: no copyleft, source-available, or non-commercial licenses. (§2.1)
- Seed data: synthetic; no real PII. (§4)
- No copied/vendored third-party code; no attribution gaps. (§3)
- Git history: 2 identities only, author/committer consistent, no AI-assist trailers. (§5)
- Codebase hygiene: effectively zero `TODO`/`@ts-ignore`; 2 justified `eslint-disable`. (§6)

---

## Appendix — commands run

```
git ls-files | grep -iE "license|copying|notice"        # -> none tracked
npx --yes license-checker --production --summary          # 205 pkgs, all permissive
npx --yes license-checker --production --json             # full prod detail
npx --yes license-checker --json                          # full tree: 581 pkgs
npx --yes license-checker --development --json            # dev tree: caniuse-lite CC-BY-4.0 (only flag)
node -e "<parse package-lock.json packages[].license>"    # cross-check: 3 MISSING (busboy, streamsearch, exit)
grep -rniE "copyright|SPDX-License-Identifier|all rights reserved" src tests
grep -rniE "borrowed from|adapted from|copied from|stackoverflow|gist.github|tutorial" src tests
grep -rnE "TODO|FIXME|HACK|XXX|@ts-ignore|eslint-disable" src tests
git log --format='%an <%ae>' | sort -u                    # 2 identities
git shortlog -sne --all                                   # 27 front-devs, 8 ajay mishra
npm ls @scarf/scarf caniuse-lite argparse                 # dependency-chain trace
```

Artifacts: `license-checker` JSON dumps were written to the audit scratchpad, not committed.
