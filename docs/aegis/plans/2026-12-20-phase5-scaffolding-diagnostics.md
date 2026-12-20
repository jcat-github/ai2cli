# Phase 5 — Scaffolding, Inspection, and Diagnostics

## Aegis Visibility

This plan adds new public CLI commands that create and inspect local App
Inventor projects, so the scaffold metadata owner, filesystem safety boundary,
and doctor verification seam are made explicit before implementation.

## Goal

Implement Phase 5 in `ai2cli`:

- `init <dir> --name <AppName> [--package <package>]`
- `add-screen <ScreenName> --root <project>`
- `add-asset <file> --root <project> [--name <targetName>]`
- `tree <project-dir | .scm>` (alias `inspect`)
- `doctor` (read-only environment diagnostics)

Add `test/phase5.test.js` and update `README.md` and the symlinked
`~/.agents/skills/ai2cli/SKILL.md` (via `SKILL.md`).

## Architecture

- `src/scaffold.js` owns project/screen/asset generation and name/path safety.
  It derives `YaVersion` and `Form` `$Version` from vendored upstream metadata,
  never from constants in source.
- `src/inspect.js` owns read-only project inspection (`tree`) and environment
  diagnostics (`doctor`). `tree` uses `src/scm.js` for `.scm` parsing and
  parses `.bky` XML without modifying files. `doctor` checks core Node/vendor
  integrity and optional `adb`, JDK/Ant, and buildserver readiness.
- `src/cli.js` parses new flags, dispatches commands, runs `validate` after
  `init`/`add-screen`, and prints command output.
- `vendor/appinventor/simple_components_build_info.json` and
  `vendor/appinventor/src/components/common/YaVersion.java` are added from the
  pinned upstream commit and recorded in `scripts/provision-upstream.sh` and
  `vendor/UPSTREAM.md`. Form `$Version` comes from `simple_components.json`;
  `YaVersion` comes from `YaVersion.java`, cross-checked against the Form
  descriptor and build-info Form entry.
- `test/phase5.test.js` is the executable acceptance suite.
- `README.md` and `SKILL.md` document the new surface.

## Tech Stack

Node.js CommonJS, `node:test`, existing jsdom dependency, existing vendored
upstream metadata, existing CLI validation/YAIL generation.

## Baseline / Authority Refs

- `LOCAL_FILE_PIPELINE.md` §3, §4, §7, §9, §10 — test-first routine
  development, project format invariants, Phase 5 scope.
- `vendor/appinventor/simple_components.json` — Form descriptor (`$Version` 32)
  and component metadata.
- Upstream `YaVersion.java` at pinned commit `7109052d…` —
  `YOUNG_ANDROID_VERSION = 240`, `FORM_COMPONENT_VERSION = 32`.
- `src/scm.js`, `src/validate.js`, `src/properties.js`, `src/upstream.js`,
  `src/generate.js`, `src/cli.js` — existing owners and behavior.
- `test/fixtures/upstream/**` and `examples/sample-project` — observed `.scm`
  and `.bky` shapes.

## Compatibility Boundary

- Existing `generate-yail`, `preview`, `validate`/`check`, `export`, `import`,
  `describe`, and `build` behavior must not change.
- New commands only write under the requested project directory (and only
  `init`/`add-screen`/`add-asset` write).
- `tree` and `doctor` are read-only and require no network.
- No `adb` UI tap/screenshot wrappers are added; Companion/device checks remain
  availability diagnostics only.

## Change Necessity

- User-visible need: AI agents/humans need safe project scaffolding, asset and
  screen management, fast project inspection, and environment readiness checks.
- No-change / non-code option: manual file edits and ad-hoc shell checks are
  error-prone and cannot guarantee upstream version or path-safety rules.
- Why code change is necessary: these operations need reusable path validation,
  metadata derivation, validation integration, XML inspection, and command
  dispatch.
- Minimum change boundary: `src/scaffold.js`, `src/inspect.js`, `src/cli.js`,
  vendored metadata additions, `test/phase5.test.js`, `README.md`, `SKILL.md`,
  provision/upstream docs.
- Decision: code-change + docs.

## Ripple Signal Triage

New CLI commands and a new metadata-derived project generator consume the
existing `validateProject`, `parseScm`, `generateYail`, and metadata owners.
No existing contract is changed. The canonical version owner is the vendored
upstream metadata plus a single loader in `src/scaffold.js`; existing
`validate`/`generate-yail` remain the consumers. Verification must cover
`init → add-screen → add-asset → tree → validate → generate-yail` end-to-end.

## TDD Route

- Mode: off (default; explicit project test-first direction overrides)
- Decision: strict
- Strict authority: explicit project request in `LOCAL_FILE_PIPELINE.md` §3
  ("routine development is test-first") and the user's verification deliverable
- Test posture: strict RED test
- Reason: new CLI/file-generation contracts and safety rejections need
  executable acceptance checks before implementation.
- Verification: add `test/phase5.test.js` first and observe it fail; implement
  `src/scaffold.js`, `src/inspect.js`, `src/cli.js`, and metadata assets; run
  targeted tests, full `npm test`, and direct CLI smoke checks.

## Tasks

1. **Write failing acceptance tests** (`test/phase5.test.js`): init success and
   metadata contents; invalid app/package names; non-empty directory refusal;
   add-screen success/duplicate/invalid-name; add-asset copy and unsafe-name
   rejections; tree hierarchy and block summaries; inspect alias; doctor with
   fake/missing adb and toolchain; full round-trip through `validate` and
   `generate-yail`.
2. **Vendor upstream metadata** (`vendor/appinventor/`,
   `scripts/provision-upstream.sh`, `vendor/UPSTREAM.md`): vendor
   `simple_components_build_info.json` and upstream `YaVersion.java` at the
   pinned commit.
3. **Implement scaffolding** (`src/scaffold.js`): derive versions, validate
   app/package/screen/asset names, refuse unsafe targets, generate `.scm`,
   empty `.bky`, project properties, and asset copies; include safe path
   containment.
4. **Implement inspection and diagnostics** (`src/inspect.js`): render project
   and screen component trees with key properties, summarize top-level `.bky`
   blocks, and run read-only doctor checks with actionable `READY`/`MISSING`
   status.
5. **Wire CLI** (`src/cli.js`): add flags/usage, dispatch new commands, run
   `validate` after init/add-screen, and keep existing command behavior.
6. **Update docs** (`README.md`, `SKILL.md`): document commands, flags,
   metadata provenance, safety rules, and optional diagnostics.
7. **Verify and close**: run targeted/full tests, CLI round-trip, doctor with
   real/fake/missing environments, review diff, and report evidence/limits.

## Verification

- `node --test test/phase5.test.js`
- `npm test`
- CLI:
  - `node bin/ai2cli.js init <tmp>/app --name MyApp`
  - `node bin/ai2cli.js add-screen SettingsScreen --root <tmp>/app`
  - `node bin/ai2cli.js add-asset <file> --root <tmp>/app`
  - `node bin/ai2cli.js tree <tmp>/app`
  - `node bin/ai2cli.js inspect <tmp>/app`
  - `node bin/ai2cli.js validate <tmp>/app`
  - `node bin/ai2cli.js generate-yail <tmp>/app`
  - `node bin/ai2cli.js doctor`
  - `node bin/ai2cli.js doctor --adb /nonexistent --toolchain <missing>`
- Negative cases: non-empty target, bad app/package/screen names, duplicate
  screen, missing source asset, unsafe asset names (`../x`, `a/b`, spaces).
- Doctor tests: fake `adb` script reporting a connected device and Companion
  version, missing `adb`, fake toolchain, missing toolchain; verify exit 0 when
  core Node/vendor checks pass.

## Risks

- Upstream `simple_components_build_info.json` does not carry `YaVersion`;
  `YaVersion.java` is the authoritative upstream constant source. The loader
  cross-checks Form `$Version` against `simple_components.json` and the build
  info Form entry to prevent drift.
- Empty `.bky` namespace: use the user-requested `https://google.com` empty
  workspace form; verify existing YAIL generation accepts it.
- `doctor` must not fail when optional tools are absent; only core Node/vendor
  checks control exit status.
- New commands must never write outside the requested project directory or the
  `assets/` directory.
