# Phase 3 — Authoring Reference and `ai2cli describe`

## Aegis Visibility

This plan owns a new public CLI surface (`ai2cli describe`) and an AI-facing authoring
reference, so the schema owner, verification boundary, and compatibility behavior are
kept explicit before implementation.

## Goal

Add an AI-focused authoring reference (`docs/AUTHORING_GUIDE.md`) and an
`ai2cli describe [ComponentName]` command so a caller can write `.scm` and `.bky`
files from exact metadata derived from `vendor/appinventor/simple_components.json`
and the vendored upstream fixtures, with every complete template verified through
`ai2cli validate` and `ai2cli generate-yail`.

## Architecture

- `src/describe.js` is the single metadata lookup/rendering owner for component
  schema and `.bky` mutation snippets. It reads `simple_components.json` and does
  not mutate project files.
- `src/cli.js` dispatches `describe` and exposes it in usage text.
- `docs/AUTHORING_GUIDE.md` documents exact file formats, block/mutation schemas,
  and complete marked templates.
- `test/describe.test.js` checks the CLI/module against vendored metadata.
- `test/authoring-guide.test.js` extracts every marked complete template from the
  guide and runs the real `validate` and `generate-yail` CLI paths.
- `README.md` documents the new command and Phase 3 surface.

## Tech Stack

Node.js CommonJS, `node:test`, existing vendored Blockly/App Inventor runtime,
existing `ai2cli` CLI and validation/generation code.

## Baseline / Authority Refs

- `LOCAL_FILE_PIPELINE.md` §9 Phase 3 and §4 project format invariants.
- `vendor/appinventor/simple_components.json` — authoritative component names,
  `$Version` values, `.scm` properties, events, methods, and block property metadata.
- `test/fixtures/upstream/**/*.scm` and `*.bky` — authoritative observed file shapes
  and XML/mutation conventions.
- `src/scm.js`, `src/validate.js`, `src/generate.js`, `src/cli.js` — current owners
  and behavior to preserve.
- `vendor/appinventor/src/blocklyeditor/blocks/*.js` — mutation serialization rules
  for component and common blocks.

## Compatibility Boundary

- Existing `generate-yail`, `preview`, `validate`/`check`, `export`, and `import`
  behavior must not change.
- `describe` is read-only and does not write files or require a project.
- The guide uses the XML namespace actually present in the vendored fixtures
  (`https://developers.google.com/blockly/xml`, with older fixtures using
  `http://www.w3.org/1999/xhtml`) rather than the incorrect shorthand
  `https://google.com`.
- Complete examples target the current vendored component `$Version` values and
  `YaVersion` `"232"` from the newest fixture, and must remain loadable through
  upstream versioning.

## Change Necessity

- User-visible need: an AI agent cannot reliably guess `.scm`/`.bky` schemas from
  prose only; it needs exact metadata lookup and verified complete templates.
- No-change / non-code option: documentation alone cannot provide on-demand exact
  version/property/event/method lookup from the vendored schema.
- Why code change is necessary: `describe` must read the vendored metadata and
  generate authoritative snippets; tests must invoke the real CLI.
- Minimum change boundary: new `src/describe.js`, `src/cli.js` dispatch/usage,
  `docs/AUTHORING_GUIDE.md`, two new test files, and README command documentation.
- Decision: code-change + docs.

## Ripple Signal Triage

This adds a new CLI command but does not alter existing command contracts,
validation, generation, project layout, or persistence. The affected consumer is
the CLI dispatcher/usage and README; tests cover the new command end-to-end and
run the existing suite for regression.

## TDD Route

- Mode: off (default; explicit project test-first direction overrides)
- Decision: strict
- Strict authority: explicit project request in `LOCAL_FILE_PIPELINE.md` §3
  ("routine development is test-first")
- Test posture: strict RED test
- Reason: the new CLI contract and documentation examples need executable
  acceptance checks before implementation.
- Verification: add `test/describe.test.js` and `test/authoring-guide.test.js`
  first, observe them fail, then implement and run the full `npm test` suite plus
  direct CLI checks.

## Tasks

1. **Write failing acceptance tests** (`test/describe.test.js`,
   `test/authoring-guide.test.js`): verify metadata output against
   `simple_components.json`, CLI list/detail/error behavior, mutation snippets,
   and every marked guide example through `validate` and `generate-yail`.
2. **Implement the metadata owner and CLI command** (`src/describe.js`,
   `src/cli.js`): load sorted component metadata, render exact `.scm` properties,
   events, methods, and `.bky` mutation snippets; dispatch `describe [Name]`.
3. **Write the authoring guide** (`docs/AUTHORING_GUIDE.md`): exact `.scm` wrapper
   and invariants, exact `.bky` XML/mutation/block schemas, color formatting, and
   four complete marked templates (Button→Label, TextBox input, Clock timer,
   global/if-else logic).
4. **Integrate documentation and verify** (`README.md`): document `describe` and
   Phase 3, then run targeted tests, complete `npm test`, and direct CLI smoke
   checks. No Git commit is made in the parent repository.

## Verification

- `npm test`
- `node bin/ai2cli.js describe`
- `node bin/ai2cli.js describe Button`
- `node bin/ai2cli.js describe Clock`
- Each complete template extracted from `docs/AUTHORING_GUIDE.md` passes
  `node bin/ai2cli.js validate <temp-project>` and
  `node bin/ai2cli.js generate-yail <temp-project>`.

## Risks

- `simple_components.json` has 107 components and some large descriptions; output
  must stay readable and deterministic.
- Some components have no events or methods; renderer must print clear `(none)`.
- Older fixtures use legacy `title` elements and names; guide must teach the
  current `field`/`mutation` shape while remaining accepted by the pinned loader.
- Guide examples must not drift from `simple_components.json`; tests compare
  embedded `$Version` values to the vendored metadata.

## Retirement

No legacy owner or path is retired. The new `describe` command is the canonical
metadata lookup surface; there is no fallback metadata file.
