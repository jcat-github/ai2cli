# AGENTS.md

Guidance for coding agents working on the **ai2cli repository itself**. For using
ai2cli to author, validate, preview, or build App Inventor projects, read
[`SKILL.md`](SKILL.md) instead.

## Project

ai2cli is a Node.js CLI for local-file MIT App Inventor workflows: scaffolding,
inspection, validation/linting, `.ai2` DSL compilation, YAIL generation, live
Companion preview, `.aia`/`.aix` handling, offline toolchain installation, and
release builds.

Requires Node.js 18+.

## Commands

```sh
npm install
npm test                                  # node --test test/*.test.js
node --test test/preview.test.js          # one test file
node bin/ai2cli.js --help                 # run the CLI from the checkout
npm pack --dry-run                        # inspect published files
npm publish --dry-run                     # verify npm publish configuration
```

Chromium-dependent tests skip automatically when no Chromium executable is
available; that is expected on many machines. Report pass/skip/fail results
honestly rather than hiding skipped tests.

## Source map / ownership

- `src/cli.js` — argument parsing, command dispatch, help text.
- `src/scaffold.js`, `src/project-config.js` — project/screen/asset creation and
  `project.properties` handling.
- `src/validate.js`, `src/lint.js`, `src/inspect.js`, `src/describe.js` —
  project analysis and diagnostics.
- `src/generate.js`, `src/harness.js`, `src/chromium.js` — YAIL generation and
  headless/Chromium runtimes.
- `src/preview-companion.js` — preview bridge, Companion protocol, polling, and
  live-reload state.
- `src/dsl/` — `.ai2` lexer, parser, registry, emitters, builtins, and formatter.
- `src/toolchain.js`, `src/build.js` — user-cache toolchain installation,
  release builds, and DEX cache resolution.
- `src/zip.js`, `src/archive.js`, `src/extensions.js` — ZIP safety, `.aia`
  import/export, and `.aix` installation.
- `scripts/` — maintainer tooling, release metadata/notes recording, preview
  harness, and build verification.
- `vendor/` — pinned upstream Blockly/App Inventor sources. Do not hand-edit.
- `docs/` — user documentation. `docs/aegis/plans/` contains internal plans and
  is excluded from the npm package.
- `examples/sample-project/` — shipped with npm and used as the default project
  for verification scripts.

## Hard rules

- Never commit keystores, secrets, `.toolchain/`, `dist/`, build artifacts,
  `.apk`/`.aab`/`.aia` outputs, or toolchain archives.
- When a `.ai2` source exists, treat generated `.scm`/`.bky` files as outputs.
- Do not mutate `examples/sample-project` while testing; copy it to a temporary
  directory first.
- Keep archive handling safe: reject zip-slip/absolute paths, symlinks,
  encryption, ZIP64, name collisions, and unsafe cross-platform names.
- Preserve public `/preview/state` compatibility unless a change is explicitly
  intended and documented.
- README links are absolute GitHub `main` URLs so they resolve on npm. Keep
  relative links out of README.
- Do not run `npm publish` or push release metadata without explicit user
  authorization and working credentials.

## Testing expectations

- Add focused regression tests for bug fixes.
- Run targeted tests while iterating, then run the full `npm test` before
  claiming completion.
- Real-device preview and real Android builds are opt-in and environment
  dependent; never claim them without actual evidence.
- Run `git diff --check` before committing.

## Release flow

1. **Toolchain archives:** dispatch `.github/workflows/toolchain-release.yml`
   with `variants` and `release_tag` (default `toolchain-latest`). The workflow
   packages/verifies the OSS-only archives, publishes them to GitHub Releases,
   records URLs/checksums in `scripts/toolchain-release.json`, and commits that
   metadata back to the branch.
2. **Pull metadata:** run `git pull` after the workflow completes so the npm
   package includes the current toolchain URLs/checksums.
3. **npm package:** publish from the repo root under `@chakyu51/ai2cli`. The
   package is public (`publishConfig.access: "public"`) and includes the sample
   project but excludes internal Aegis plans.
4. **README/install docs:** use the scoped npm name and the generated tarball
   filename `chakyu51-ai2cli-<version>.tgz`.

The Toolchain release workflow needs `contents: write` permissions so it can
create/update the release and push the metadata commit. Public users need the
GitHub repository to be public for release archive downloads to work.
