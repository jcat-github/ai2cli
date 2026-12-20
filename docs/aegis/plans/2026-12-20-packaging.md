# Package ai2cli as a Portable Node.js CLI

## Aegis Visibility

This slice adds a distribution/install surface (npm package contents, license
metadata, tarball install, and global link), so the canonical package manifest,
excluded build output, and standalone verification seam are made explicit
before changing packaging metadata.

## Goal

Package the `ai2cli` repository as `ai2cli-0.1.0.tgz` without publishing to npm:

- explicit `files` allowlist in `package.json` containing `bin/`, `src/`,
  `vendor/`, `scripts/`, `docs/`, `README.md`, and `SKILL.md` plus license
  notice metadata;
- `engines.node >=18`, `bin.ai2cli = ./bin/ai2cli.js`, and license metadata;
- executable shebang bin entry;
- aligned `docs/AUTHORING_GUIDE.md` Uuid / `https://google.com` notes;
- `npm pack` tarball with no `.toolchain/`, `node_modules/`, `test/`, or temp
  artifacts;
- standalone tarball install test under `/tmp/ai2cli-pkg-test` and successful
  global `ai2cli --help`;
- README packaging/installation instructions.

## Architecture

- `package.json` is the package-content and install-metadata owner.
- `.gitignore` keeps local toolchain, dependencies, and generated tarballs out
  of Git.
- `bin/ai2cli.js` remains the standalone entry point; `src/` uses
  `path.resolve(__dirname, ...)` for vendored/package-relative files and
  `path.resolve(__dirname, '..')` for the package root.
- `docs/AUTHORING_GUIDE.md`, `README.md`, and `THIRD_PARTY_NOTICES.md` carry
  authoring and packaging/license guidance.
- No new runtime owner or fallback is added.

## Tech Stack

Node.js 18+ CommonJS, npm 11 packaging (`npm pack`, `npm link`,
`npm install --prefix`), existing jsdom/playwright-core dependencies.

## Baseline / Authority Refs

- User packaging request (object, explicit `files`, verification commands).
- `package.json`, `bin/ai2cli.js`, `.gitignore`, `README.md`,
  `docs/AUTHORING_GUIDE.md`, `THIRD_PARTY_NOTICES.md`.
- `vendor/appinventor/LICENSE` (Apache-2.0 upstream) and
  `vendor/UPSTREAM.md`.
- `LOCAL_FILE_PIPELINE.md` §12 licensing/constraints and §10 deferred
  publication/distribution.

## Compatibility Boundary

- Existing CLI commands and tests remain unchanged.
- `.toolchain/` and `node_modules/` are never packaged or committed.
- No `npm publish`, no modification to `appinventor-mcp`.
- Generated `ai2cli-0.1.0.tgz` is a local artifact; `.gitignore` keeps it out
  of Git.
- `doctor` in a tarball install must pass core Node/vendor checks while
  reporting optional buildserver tooling as `MISSING` when `.toolchain/` is
  absent.

## Change Necessity

- User-visible need: users must be able to install/link the CLI from a local
  tarball or checkout and run it outside the repository.
- No-change option: running `node bin/ai2cli.js` only from the checkout does
  not provide a portable package, global command, or defined package contents.
- Why code/metadata change is necessary: npm uses `package.json` `files` and
  `bin` fields and file modes to build the tarball and link the executable.
- Minimum change boundary: `package.json`, `.gitignore`, bin mode,
  `docs/AUTHORING_GUIDE.md`, `README.md`, plus `THIRD_PARTY_NOTICES.md`
  inclusion and optional root license notice.
- Decision: config/docs-only packaging change (no runtime source change).

## Ripple Signal Triage

No existing runtime contract changes. The package manifest affects consumers
(npm install/link, `bin/ai2cli.js`, package-relative `vendor/` lookups) and
distribution/license obligations. The canonical owner is `package.json` plus
the existing package-relative path resolution in `src/`; verification must run
the installed tarball outside the checkout, not only the checkout CLI.

## TDD Route

- Mode: off (default)
- Decision: skipped
- Strict authority: not applicable
- Test posture: post-change packaging/install verification
- Reason: no runtime behavior changes; the acceptance evidence is explicit
  `npm pack` contents, standalone tarball execution, and global link checks.
- Verification: inspect tarball paths/sizes; run
  `/tmp/ai2cli-pkg-test/node_modules/.bin/ai2cli --help` and `doctor`; run
  `ai2cli --help` from outside the repository after `npm link`; run existing
  tests for regression.

## Tasks

1. **Update package metadata** (`package.json`, `.gitignore`, bin mode): name,
   bin, engines, license, explicit files allowlist, include third-party notice;
   keep toolchain/node_modules/test/temp files out of tarball and Git.
2. **Align docs** (`docs/AUTHORING_GUIDE.md`, `README.md`): consistent Uuid and
   `https://google.com` notes; add `npm link` and offline tarball install
   instructions.
3. **Pack and inspect** (`ai2cli-0.1.0.tgz`): run `npm pack`; inspect
   `tar -tzf` and sizes; verify required vendor/SKILL presence and exclusion of
   `.toolchain/`, `node_modules/`, `test/`.
4. **Verify standalone install** (`/tmp/ai2cli-pkg-test`): install the tarball
   into a temp prefix and run the installed `ai2cli --help` and `doctor`.
5. **Global link** (`npm link`): link the checkout and run `ai2cli --help` from
   outside the `ai2cli` checkout.
6. **Final regression and report**: run `npm test`, `git status`/diff check,
   and report evidence plus any residual limits.

## Verification

- `cat package.json` contains `name: ai2cli`, `bin.ai2cli:
  ./bin/ai2cli.js`, `engines.node: >=18`, license metadata, and explicit
  `files`.
- `test -x bin/ai2cli.js` and first line `#!/usr/bin/env node`.
- `npm pack` → `ai2cli-0.1.0.tgz`.
- `tar -tzf ai2cli-0.1.0.tgz` includes `vendor/appinventor/` and `SKILL.md`,
  excludes `.toolchain/`, `node_modules/`, and `test/`.
- `npm install --prefix /tmp/ai2cli-pkg-test ./ai2cli-0.1.0.tgz`.
- `/tmp/ai2cli-pkg-test/node_modules/.bin/ai2cli --help`.
- `/tmp/ai2cli-pkg-test/node_modules/.bin/ai2cli doctor` (core exit 0; optional
  buildserver missing is acceptable).
- `npm link` then `cd /tmp && ai2cli --help`.
- `npm test`.

## Risks

- Tarball install fetches `jsdom`/`playwright-core` dependencies from npm unless
  already cached; if offline resolution fails, record the blocker and verify
  with the available cache/checkout-linked install without claiming offline
  standalone success.
- The package has no root project `LICENSE`; choose Apache-2.0 metadata to
  align with the vendored Apache-2.0 code and include
  `THIRD_PARTY_NOTICES.md`, without claiming MIT branding/endorsement.
- npm-link target prefix is user-local (`~/.npm-global`); verify PATH and
  report the exact link path.
