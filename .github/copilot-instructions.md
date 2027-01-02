# Copilot Instructions

## Project Overview

This is a GitHub Action (`tediousjs/setup-sqlserver`) that installs SQL Server on Windows-based GitHub Action runners. It's built as a native ESM TypeScript module, bundled with [Rollup](https://rollupjs.org/), and runs on Node.js 24.

## Local Development

Use `nvm` to ensure you're running the correct Node.js version. The required version is pinned in `.nvmrc`:

```sh
nvm use
```

## Build, Test & Lint

```sh
npm run build         # rollup bundles src/ to lib/main/index.js + auto-generates README usage and outputs sections from action.yml
npm run test          # runs node:test with experimental module mocks
npm run test:coverage # tests with Node's native --experimental-test-coverage
npm run lint          # eslint across src/, misc/, test/
npm run lint:fix      # eslint with auto-fix
npm run typecheck     # tsc type check of src/ and misc/ (tsconfig.typecheck.json); CI runs it in the lint job
```

Run a single test file:

```sh
node --test --experimental-test-module-mocks --disable-warning=ExperimentalWarning './test/utils.ts'
```

Run a single test by name:

```sh
node --test --experimental-test-module-mocks --disable-warning=ExperimentalWarning --test-name-pattern='returns 2019 for Microsoft Windows Server 2019' './test/**/*.ts'
```

TypeScript is executed directly by Node 24 via native type-stripping — no transpiler (no `ts-node`, no `tsx`) is needed to run `.ts` files. This is why test runs are very fast and imports use `.ts` extensions.

The build step (`npm run build`) also runs `npm run docs`, which regenerates the usage and outputs sections in `README.md` from `action.yml` via `misc/generate-docs.ts`. If you change `action.yml` inputs or outputs, rebuild to keep the README in sync.

## Architecture

**Entry point:** `src/main.ts` → calls `install()` from `src/install.ts`, which orchestrates the full flow:

1. Reads action inputs via `gatherInputs()` from `src/utils.ts`
2. Validates OS compatibility using version config from `src/versions.ts`: `osSupport` limits are Windows Server release years, compared with the release that `getOsVersion()` maps the Windows build number to, which is only looked up for versions that have a limit, because it takes seconds; versions without `installsOnArm64` stop on an ARM64 runner; `skip-os-check` turns off both checks
3. Optionally installs SQL Native Client (`src/install-native-client.ts`) and ODBC driver (`src/install-odbc.ts`)
4. Downloads or cache-hits the SQL Server installer (box+exe, standalone exe, or SSEI bootstrapper)
5. Optionally downloads cumulative updates (when the runner's proxy settings apply to the Microsoft download page, by `getProxyUrl()` from `@actions/http-client`, fetches the page with `@actions/http-client`, like the downloads; it then follows redirects itself and reads each body as a stream with a 30-second limit, because `readBody()` never settles when the connection closes early; otherwise fetches the page with Node's `fetch` and a 30-second timeout, because Microsoft keeps refusing `@actions/http-client` requests for these pages from GitHub runners with HTTP 403; tries the page up to three times, retrying every failure after 5 and then 10 seconds; resolves the download-page JSON and falls back to legacy `<a href>` links if the metadata is missing or unusable; and if resolving or downloading the update fails, warns and installs without updates)
6. Runs the installer via `@actions/exec` with the arguments from `src/setup-args.ts`: a switch in `install-arguments` replaces the action's own switch with the same name, `/SAPWD` there is an error, and `/INSTANCENAME` there sets the instance name for the output, the readiness check and the error log lookup; without an update from step 5, setup gets `/UPDATEENABLED=0` (exit code 3010, "succeeded but reboot required", is logged as a warning and treated as success; any other non-zero code fails the action)
7. Waits for the database to be ready with `waitForDatabase()` from `src/utils.ts` (up to 6 `sqlcmd` logins with exponential backoff); if the database is not ready, or `sqlcmd` can't run, the action warns, or fails if setup exited 3010

**Installer abstraction:** `src/installers/` contains a base `Installer` class and `MsiInstaller` subclass used by the native client and ODBC installations. SQL Server itself uses direct exe/box download logic or the SSEI bootstrapper (for 2025+) in `src/utils.ts`.

**Version registry:** `src/versions.ts` defines a `Map<string, VersionConfig>` with download URLs (exe/box or SSEI), optional update URLs, and OS compatibility constraints for each supported SQL Server version (2008–2025). SQL Server 2025+ uses the SSEI bootstrapper model (`sseiUrl`) instead of direct exe/box downloads. For SSEI versions, `downloadSseiInstaller()` first downloads the media into its own temporary directory. Box and SSEI media are then extracted into a fresh temporary directory by `extractAndCacheInstaller()`, which checks that `setup.exe` was produced before adding it to the tool cache.

**Tool cache:** Cache and look up downloads only through `src/tool-cache.ts` (`findCachedTool`, `cacheToolDir`, `cacheToolFile`), never `@actions/tool-cache` directly. Its `find()` only does an exact lookup for explicit semver versions, so the wrapper pads versions like `'2022'` to three parts; a direct `tc.find('sqlserver', '2022')` silently never hits. It also adds a short hash of the tool's URLs (`'2022.0.0-u1a2b3c4d'`), so that a changed URL doesn't hit an old cache entry: pass the same configured URLs to find and to store (`getMediaUrls()` for the install media, and `updateUrl`, not the download link, for a cumulative update). `test/tool-cache.ts` exercises the real library — keep it unmocked. Cumulative updates are intentionally cached per SQL Server version rather than per CU, so a runner with a persistent tool cache keeps reusing the first CU it downloaded (documented in the README "Caching" section).

**Build output:** Rollup (config in `rollup.config.mjs`) bundles everything into `lib/main/index.js` as a minified ESM module, which is what `action.yml` references. The `lib/` directory is committed to the repository. **Every commit must include up-to-date build output** — CI checks this by rebuilding and failing on any difference, including whitespace-only changes and new files in `lib/`. Always run `npm run build` and commit the resulting changes to `lib/` and `README.md` before pushing. The build fails on type errors (`noEmitOnError`), and because `prepare` runs the build, so does a plain `npm install` while `src/` has a type error; use `npm install --ignore-scripts` to install anyway.

**ESM module format:** The package is published as ESM (`"type": "module"` in `package.json`). Consequences for contributors:

- Relative imports must use explicit file extensions. In this codebase we use `.ts` extensions (e.g., `import { foo } from './bar.ts'`), which Node 24 resolves directly via native type-stripping, and Rollup resolves via `@rollup/plugin-typescript`. TypeScript is configured with `allowImportingTsExtensions: true` and `rewriteRelativeImportExtensions: true` so the emitted types remain valid.
- Prefer idiomatic ESM imports throughout: `import * as core from '@actions/core'` for namespace imports, named imports like `import { HttpClient } from '@actions/http-client'`, or default-function exports (e.g., `install-native-client.ts`). Do **not** re-export modules as mutable objects just to enable test stubbing — tests use `node:test`'s `mock.module()` (see below) which mocks modules at the module-resolution layer instead of mutating bindings.

## Conventions

- **Testing:** Uses the built-in [`node:test`](https://nodejs.org/api/test.html) runner with `--experimental-test-module-mocks` and `node:assert/strict`. No Mocha, Chai, Sinon, or c8. Each test file mirrors its source file (e.g., `test/install.ts` tests `src/install.ts`). `test/update-page-proxy.ts` is the exception: it fetches update pages through a real loopback CONNECT proxy with the unmocked `@actions/http-client`, so keep it unmocked.
  - **Mocking pattern:** Create `mock.fn()` stubs at the top of the test file, call `mock.module(specifier, { namedExports, defaultExport })` for each dependency you need to replace, then `await import('../src/sut.ts')` to load the system-under-test against those mocks. Reset call history and implementations in `beforeEach` using `fn.mock.resetCalls()` and `fn.mock.mockImplementation(...)`. Because a given `mock.module()` call cannot be replaced mid-run, the tests share one mock per module across all cases and vary behaviour via `mockImplementation`/`mockImplementationOnce(impl, onCall)` — note that `mockImplementationOnce` without `onCall` applies to the next call, so a second one queued before that call replaces the first. Pass an explicit index when queueing sequential once-implementations.
  - **Coverage caveat:** `--experimental-test-coverage` under-reports coverage for files that are `mock.module()`-replaced in sibling tests (the aggregator treats the mock shadow as an uncovered run of the real file). Running a source file's own test file in isolation gives a more accurate figure for that file, but not every file reaches 100% that way. Treat the aggregated numbers as a lower bound while this feature is experimental.
- **Commit messages:** Follow [Conventional Commits](https://www.conventionalcommits.org/) enforced by commitlint. Semantic-release uses these to generate automated releases and changelogs, so correct commit types are critical.
  - `fix` — Bug fixes or behavioural corrections that don't change public interfaces. Triggers a **patch** release.
  - `perf` — Performance improvements that don't change behaviour. Triggers a **patch** release.
  - `revert` — Reverts an earlier commit. Triggers a **patch** release only if the body contains `This reverts commit <sha>.`, as `git revert` writes it.
  - `feat` — New backwards-compatible functionality (e.g., adding a new input, method, or option without removing anything). Triggers a **minor** release.
  - `feat!` (or any type with `!`, or a `BREAKING CHANGE:` footer) — Breaking changes where consumers would need to update their code (removed/renamed inputs, changed default behaviour). Triggers a **major** release.
  - `build` — Changes to the build system, packaging, or the docs generator. **Does not trigger a release.**
  - `chore` — Dependency updates, tooling changes, or housekeeping that doesn't affect project code. **Does not trigger a release.**
  - `ci` — Changes to CI pipelines or workflow configuration. **Does not trigger a release.**
  - `docs` — Documentation only, including the README and code comments. **Does not trigger a release.**
  - `refactor` — Code changes that don't change behaviour. **Does not trigger a release.**
  - `style` — Formatting only (white space, semicolons, trailing commas). **Does not trigger a release.**
  - `test` — Changes that only touch test files. **Does not trigger a release.**
  - Only `fix`, `perf`, `revert`, `feat` and breaking changes trigger releases (the default release rules of `@semantic-release/commit-analyzer`). If a change doesn't neatly fit one of these but still needs to be released, use whichever is most appropriate to ensure a release is created.
- **Commits and merges:**
  - Commits should be atomic and ideally deployable in isolation — all tests, linting, and commitlinting should pass on each individual commit.
  - PRs are merged using a **merge commit** (no squash-merge or rebase-merge). Each commit in the PR history is preserved.
  - To keep branches up to date with the base branch, **rebase** onto it rather than merging it in.
  - Expect `lib/` conflicts when rebasing (including `--autosquash`) whenever more than one replayed commit rebuilt it. `lib/main/index.js` is a single minified line, so don't hand-merge it or its source map: resolve the source conflicts, run `npm run build`, `git add lib/`, then continue.
  - All changes must go through a **pull request** — no direct commits to master.
  - Releases are immutable, so a published version tag can't move. Never create a GitHub release for a major tag such as `v4`: it would lock the tag, and `misc/publish.sh` could no longer move it.
- **Node version:** Pinned to 24 via `.nvmrc`. The action runs using `node24` (set in `action.yml`).
- **Imports:** Use the `type` keyword for type-only imports (e.g., `import type { Foo } from './bar'`). When importing both types and values from the same module, use a single import with inline `type` (e.g., `import { type Foo, bar } from './baz'`). Imports are ordered alphabetically by module path, grouped as: `node:` built-ins first, then external packages, then local file imports.
- **ESLint rules:** Trailing commas required on multiline, semicolons required, no variable shadowing. `@typescript-eslint/no-explicit-any` is disabled in test files.
- **README updates:** In `README.md`, the usage block between `<!-- start usage -->` and `<!-- end usage -->` and the outputs table between `<!-- start outputs -->` and `<!-- end outputs -->` are auto-generated. Edit the inputs and outputs in `action.yml`, not the README directly.
- **Keeping this file up to date:** If a change affects the architecture, conventions, build process, or any other information documented here, update this file as part of the same PR.
