# DSL Improvements — Phased Implementation Plan

Date: 2026-12-23
Status: Phases 1–5 complete; Phase 6 formatter complete, reverse decompiler not started

## Completion Status

- Phases 1–5 are implemented.
- Verified on 2026-12-23 with `npm test`: 144 passed, 0 failed, 1 skipped (Chromium
  executable unavailable).
- Phase 6 formatter (`ai2cli fmt`) is implemented; the optional reverse decompiler is unstarted.

## Goal

Improve the `.ai2` DSL authoring experience, make the DSL usable as the live source of truth
during preview, strengthen compile-time safety, and reduce the tokens an AI agent consumes while
inspecting or editing an App Inventor project.

All existing `.ai2` files, generated `.scm`/`.bky` outputs, and default CLI output remain
compatible. New syntax and flags are additive.

## Scope

- DSL-first preview/watch workflow.
- Local variables and scoped expressions.
- Optional type annotations and better compiler diagnostics.
- Named component-method arguments, layout dimension helpers, and richer returns.
- Token-efficient `tree`, `describe`, `validate`, `lint`, `help`, and preview-state output.
- A compact DSL cheat sheet and lazy documentation routing.
- Optional formatter and `.scm`/`.bky` -> `.ai2` reverse decompiler.

## Non-goals

- Changing App Inventor runtime/YAIL semantics.
- WebRTC Companion support.
- Changing the `examples/ran-meng-hao` app or its business logic.
- Replacing canonical `.scm`/`.bky` artifacts with a new project format.
- Device UI automation or install/screenshot tooling.

## Architecture And Owners

| Area | Canonical owner |
| --- | --- |
| Lexer, parser, DSL AST | `src/dsl/lexer.js`, `src/dsl/parser.js`, `src/dsl/shared.js` |
| Component/block metadata and builtins | `src/dsl/registry.js`, `src/dsl/builtins.js` |
| `.bky` and `.scm` emission | `src/dsl/bky-emitter.js`, `src/dsl/scm-emitter.js` |
| Compile/watch/CLI workflow | `src/dsl/index.js`, `src/dsl.js`, `src/cli.js` |
| Inspection and metadata output | `src/inspect.js`, `src/describe.js` |
| Validation and lint | `src/validate.js`, `src/lint.js` |
| Preview bridge | `src/preview-companion.js` |
| Documentation and agent guidance | `docs/DSL_GUIDE.md`, `README.md`, `SKILL.md`, `docs/COMPANION_PROTOCOL.md` |
| Regression coverage | `test/dsl.test.js`, `test/preview.test.js`, `test/phase5.test.js`, `test/describe.test.js`, `test/cli.test.js`, `test/lint.test.js` |

## Baseline And Authority Refs

- `README.md` — commands, preview workflow, supported features and limits.
- `docs/DSL_GUIDE.md` — current DSL syntax, multi-file rules, and explicit limitations.
- `docs/COMPANION_PROTOCOL.md` — Companion polling, sequence, and screen-switch contract.
- `docs/AUTHORING_GUIDE.md` — canonical `.scm`/`.bky` reference for generated output.
- Existing baseline: `npm test` last reported 118 passing, 0 failing, 1 skipped (Chromium
  unavailable); preview tests 10/10.

## Compatibility Boundary

- Compiled `.scm`/`.bky` remain the canonical files consumed by validate, lint, preview, export,
  and build.
- New DSL syntax must not change the meaning of existing valid `.ai2` files.
- Existing CLI commands keep their current default output; compact/token-saving behavior is
  opt-in with new flags or endpoints.
- New diagnostics must not hide existing errors; extending text with suggestions is additive.
- `raw_xml` remains the escape hatch for any block not modeled natively.
- No keystores, APKs, generated `.yail`, or toolchain artifacts are committed.

## Change Necessity

Code-change is required. The current implementation lacks compact inspection surfaces, `.ai2`
live reload, locals, optional types, and higher-level authoring forms. Documentation-only changes
cannot fix missing parser/emitter behavior, and changing the app to avoid these gaps would not
address the DSL owner.

Minimum boundaries:

- CLI/token changes stay in `src/cli.js`, `src/inspect.js`, `src/describe.js`, `src/validate.js`,
  and `src/lint.js`.
- Live `.ai2` handling stays in `src/preview-companion.js` and reuses the existing compile API.
- Language changes stay in `src/dsl/` with tests in `test/dsl.test.js`.

## TDD Route

- Mode: `off`
- Decision: `skipped`
- Authority: session default (no explicit user or project strict-TDD request)
- Test posture: every phase adds focused regression tests and keeps the full suite green; no
  RED/GREEN cycle is required.
- Verification: per-phase commands below, then `npm test` before execution closeout.

## Requirement Ready Check

- Approved source: the requested DSL improvements and token-saving improvements discussed in
  this session.
- Proposed syntax decisions are explicitly recorded per phase so execution does not depend on
  guesswork.
- Phase 6 is optional and gated on the first five phases being stable.
- No authorization boundary is unresolved; no external service or destructive migration is
  required.

## Plan Pressure Test

- Owner fit: all changes extend existing DSL/CLI/preview owners; no parallel DSL implementation
  or duplicate generated-file owner is introduced.
- Higher-level path: add compact surfaces first, then wire `.ai2` into preview, then extend the
  language frontend in dependency order.
- Verification scope: parser/emitter units, CLI snapshots/assertions, preview mock tests, docs
  examples, full suite, and one live LAN preview smoke test for Phase 2.
- Execution risk: parser extensions and reverse decompilation are the main ambiguity risks;
  Phase 5/6 require focused fixture tests and validation/YAIL round-trips.

## Phases

### Phase 1 — Token-efficient CLI, state, and documentation (low risk) — Complete

Outcome: an agent can inspect a project and command help using a fraction of current output,
without changing default behavior.

Files: `src/cli.js`, `src/inspect.js`, `src/describe.js`, `src/validate.js`, `src/lint.js`,
`src/preview-companion.js`, `SKILL.md`, `docs/DSL_GUIDE.md`, `docs/DSL_CHEATSHEET.md`,
`README.md`, plus CLI/describe/preview tests.

Tasks:

1.1 Add `tree`/`inspect` projection flags:
   - `--summary` (screen names, component counts, top-level event/procedure names)
   - `--screen <Name>`
   - `--depth <n>`
   - `--no-props`
   - `--json`
   - Keep current default output unchanged.

1.2 Add compact `describe` modes:
   - `--dsl` prints `.ai2`-oriented property/event/method usage and omits `.bky` XML snippets.
   - `--no-snippets` suppresses template XML while keeping metadata.
   - Keep current default output unchanged.

1.3 Add per-command help:
   - `ai2cli help <command>` and `ai2cli <command> --help`.
   - Keep the global `--help` command list available.

1.4 Add quiet/structured validation output:
   - `validate --json`, `validate --quiet`, and matching `lint --quiet`.
   - Exit codes remain `0` for clean and nonzero for errors/warnings per `--strict`.

1.5 Add projected preview state:
   - `GET /preview/state?compact=1` and/or `?fields=...` selecting `screen`, `revision`,
     `companion.connected`, `companion.lastError`, `lastPush`, `generationError`.
   - Keep the full state shape as the default.
   - Avoid sending unrelated asset/watcher fields in compact SSE/poll payloads where practical.

1.6 Split prompt-facing documentation:
   - Add `docs/DSL_CHEATSHEET.md` covering the common syntax and commands in a few hundred lines.
   - Turn `SKILL.md` into a short route/index to cheat sheet/reference sections instead of
     duplicating the full guide.
   - Fix the `compute` example that references undeclared `temp`.

Verification:

```sh
node --test test/cli.test.js test/describe.test.js test/preview.test.js test/lint.test.js
npm test
```

Exit criteria:

- `tree --summary` on `examples/ran-meng-hao` emits a compact summary (target under 1 KB for the
  eight-screen project).
- `describe Button --dsl` contains `.ai2` usage and no `<block` XML.
- `help preview` prints only preview-related options.
- Existing default command output and tests remain unchanged.
- Compact preview state excludes asset/watcher payloads.

### Phase 2 — DSL-first live workflow (medium risk) — Complete

Outcome: editing a `.ai2` file under `ai2cli preview` recompiles the affected screen and pushes
the updated form without a manual `compile` step.

Files: `src/preview-companion.js`, `src/dsl/index.js`, `src/cli.js`, `src/validate.js`,
`src/lint.js`, `src/inspect.js`, `test/preview.test.js`, `test/dsl.test.js`, `test/phase5.test.js`,
`README.md`, `docs/DSL_GUIDE.md`.

Tasks:

2.1 Watch `.ai2` inputs in the preview source watcher alongside `.scm`/`.bky`.

2.2 On `.ai2` change, invoke the existing compile pipeline for the affected screen/project,
   suppress or coalesce watcher events caused by generated `.scm`/`.bky` writes, then rebuild
   and push the active screen exactly once.

2.3 Surface compile errors through the existing `generationError` state and keep the last good
   YAIL, matching current invalid `.scm`/`.bky` behavior.

2.4 Allow direct `.ai2` targets in `validate`, `lint`, `tree`/`inspect`, and `describe` where
   meaningful, compiling in memory or to a temporary directory without mutating the project.

2.5 Document the new `.ai2` live-reload behavior and generated-file ownership.

Verification:

```sh
node --test test/preview.test.js test/dsl.test.js test/phase5.test.js
npm test
```

Live smoke test: start `preview --lan`, edit a `.ai2` file, confirm one rebuild/push, then
confirm Companion button/navigation events still reach the bridge.

Exit criteria:

- One `.ai2` edit produces one compile and one push; no infinite watcher loop.
- Invalid `.ai2` edits report `generationError` without losing the last good form.
- Existing `.scm`/`.bky` watches and `.ai2` auto-companion/import behavior remain intact.

### Phase 3 — Local variables and scoped bindings (medium/high risk) — Complete

Outcome: procedures can use block-local variables without polluting screen globals.

Proposed syntax:

```ai2
local temp = x + 1
let y = x * 2 in y + 1
```

Files: `src/dsl/lexer.js`, `src/dsl/parser.js`, `src/dsl/shared.js`,
`src/dsl/bky-emitter.js`, `src/dsl/scm-emitter.js`, `test/dsl.test.js`, `docs/DSL_GUIDE.md`.

Tasks:

3.1 Extend lexer/parser AST for local statement declarations and `let ... in ...` expressions.

3.2 Emit native `local_declaration_statement` / `local_declaration_expression` blocks and add
   lexical scope frames for locals in procedure, loop, event, and higher-order bodies.

3.3 Enforce unique local names in the same scope and prevent shadowing of reserved words and
   builtins; preserve existing component/global/parameter resolution precedence.

3.4 Add tests for nested scopes, shadowing, local-vs-global selection, calls inside locals, and
   invalid/duplicate declarations.

3.5 Update the guide and examples, including replacing the implicit `temp` example with a valid
   local declaration.

Verification:

```sh
node --test test/dsl.test.js test/generate.test.js test/authoring-guide.test.js
npm test
```

Exit criteria:

- Existing `.ai2` files compile unchanged.
- Local values generate valid `.bky` and pass YAIL dry-run validation.
- No global-variable leakage in emitted block names.

### Phase 4 — Type annotations, inference, and diagnostics (medium risk) — Complete

Outcome: common list/text/number ambiguity is explicit, and typos produce actionable errors.

Proposed syntax:

```ai2
var items: list = []
to joinNames(names: list, sep: text) -> text { ... }
```

Files: `src/dsl/parser.js`, `src/dsl/shared.js`, `src/dsl/builtins.js`,
`src/dsl/bky-emitter.js`, `src/dsl/registry.js`, `test/dsl.test.js`, `docs/DSL_GUIDE.md`.

Tasks:

4.1 Add optional scalar/container type annotations on globals, procedure parameters, and
   returns, with a small documented type vocabulary (`text`, `number`, `boolean`, `list`, `dict`,
   `component`, `any`).

4.2 Use annotations before existing call-site inference for builtin overload/alias selection;
   preserve existing inference when annotations are absent.

4.3 Validate procedure calls and returns against annotations and report file/line errors.

4.4 Add nearest-name suggestions to unknown component, property, method, event, variable, and
   procedure errors, including short source context where available.

4.5 Add tests for annotated calls, wrong-type diagnostics, unannotated compatibility, and
   typo suggestions.

Verification:

```sh
node --test test/dsl.test.js test/generate.test.js
npm test
```

Exit criteria:

- Annotated and unannotated DSL both compile.
- Type errors appear at the source location with the expected type and received type.
- Existing alias behavior remains available.

### Phase 5 — Authoring ergonomics (medium risk) — Complete

Outcome: common App Inventor patterns are shorter and less error-prone without requiring
`raw_xml`.

Files: `src/dsl/lexer.js`, `src/dsl/parser.js`, `src/dsl/bky-emitter.js`,
`src/dsl/registry.js`, `test/dsl.test.js`, `docs/DSL_GUIDE.md`.

Tasks:

5.1 Named component-method arguments:
   - Syntax: `call Storage.StoreValue(tag: "k", valueToStore: v)`.
   - Resolve against descriptor parameter names; allow all-positional, all-named, or mixed only
     if the positional prefix is unambiguous.
   - Reject unknown, duplicate, or missing required argument names.

5.2 Layout dimension helpers for UI properties and literal logic assignments:
   - Add `fill` (`-2`), `wrap` (`-1`), and `percent(50)` (`-1050`) forms to the existing
     validated `Width`/`Height` domain.
   - Keep raw integer behavior unchanged.

5.3 Evaluate and, if safe, support returns inside structured `if` branches while preserving the
   current final-return rule as the default/simple path. If Blockly/YAIL semantics cannot prove
   equivalent behavior, document the limitation and keep this task out of the phase.

5.4 Add tests for named-argument validation, dimension literal emission, and any supported
   structured-return cases.

Verification:

```sh
node --test test/dsl.test.js test/generate.test.js
npm test
```

Exit criteria:

- Positional method calls remain valid.
- Invalid named/mixed arguments produce clear compile errors.
- Dimension helpers emit the same integers as their raw forms.
- No runtime semantic change for existing apps.

### Phase 6 — Formatter and reverse decompiler (large; optional; formatter complete, reverse decompiler not started)

Outcome: `.ai2` has a canonical formatting surface, and existing projects can be migrated toward
the DSL without hand-conversion.

Files: `src/dsl/*` (printer/parser reuse), `src/cli.js`, `src/inspect.js`, `src/scm.js`,
`src/dsl/bky-emitter.js`, new formatter/decompiler modules, tests, `README.md`,
`docs/DSL_GUIDE.md`.

Tasks:

6.1 Add `ai2cli fmt <project-dir|file.ai2> [--check]` with deterministic layout/logic formatting.

6.2 Add an `ai2cli decompile`/`export-dsl` command that reads `.scm` + `.bky` and emits `.ai2`
   modules, using `raw_xml` for unsupported blocks.

6.3 Validate decompiled output with the normal compile/validate/YAIL pipeline and add fixture
   round-trip tests.

6.4 Document fidelity limits and unsupported constructs.

Verification:

```sh
node --test test/dsl.test.js test/authoring-guide.test.js test/phase5.test.js
npm test
```

Exit criteria:

- Formatting is idempotent and does not alter compiled output.
- Decompilation of representative fixtures validates and generates equivalent `.scm`/`.bky`
  behavior; unsupported blocks are preserved via `raw_xml`.

## Cross-Phase Verification

Before closing any phase:

```sh
node --test test/*.test.js
```

Additional checks:

- `node bin/ai2cli.js compile examples/modular-counter --strict`
- `node bin/ai2cli.js compile examples/ran-meng-hao --strict` (do not commit generated output)
- `node bin/ai2cli.js validate examples/ran-meng-hao --strict`
- `node bin/ai2cli.js lint examples/ran-meng-hao --strict`
- Phase 2 live LAN smoke test; no app source changes.

## Risks And Mitigations

| Risk | Mitigation |
| --- | --- |
| Watcher loop from compiling `.ai2` into watched `.scm`/`.bky` | Coalesce/suppress generated writes and assert one push per edit. |
| Parser conflict between named args, types, and existing expressions | Extend grammar in isolated tests; keep all existing DSL fixtures as the compatibility baseline. |
| Token-saving flags hide useful errors | Compact success output only; retain full file/line diagnostics on failure. |
| Type annotations over-constrain existing dynamic code | Optional annotations; preserve existing inference and `any` fallback. |
| Decompiler loses behavior | Round-trip compile/validate/compare; emit `raw_xml` for unsupported blocks. |
| CLI snapshot churn | New flags are opt-in; default output remains unchanged. |

## Retirement

- No existing DSL owner or fallback is retired.
- `raw_xml` remains supported indefinitely as the compatibility escape hatch.
- Existing verbose CLI output remains the default and is not removed.
- Where a new typed/local form supersedes a workaround, the old form remains valid until an
  explicit future deprecation decision.

## Execution Route

Recommended route: **inline** execution, phase by phase, because all language phases share the
parser/emitter and CLI phases share `src/cli.js`. Do not parallelize Phases 3–5 without clear
file ownership. Phase 1 and Phase 2 can be shipped and verified independently before language
changes.

For each phase: capture the current diff, make the smallest phase-scoped change, add tests,
run the phase commands and full suite, review the generated `.scm`/`.bky` compatibility, and
commit only after verification.

## Related Preview/Bridge Gaps

The preview/bridge gaps found during the Companion investigation are documented separately in
[2026-12-23-preview-bridge-gaps.md](2026-12-23-preview-bridge-gaps.md). They are a follow-up
workstream rather than DSL phases, but PB-1's projected state fields should share the compact
preview-state schema from Phase 1.

| ID | Gap | Follow-up phase |
| --- | --- | --- |
| PB-1 | Poll/connection observability | PB-1: Observability and shutdown |
| PB-2 | WebRTC registration does not tear down an existing legacy target | PB-2: Connection lifecycle hardening |
| PB-3 | Recovery resets asset/macro/session state aggressively | PB-2: Connection lifecycle hardening |
| PB-4 | Duplicate `pushScreen` lacks focused regression coverage | PB-3: Protocol regression coverage |
| PB-5 | No automated real-Companion/USB direct coverage | PB-3: Protocol regression coverage |
| PB-6 | In-flight `/ _values` request is not aborted on shutdown | PB-1: Observability and shutdown |

## Self-Review

- Scope covers the language, workflow, and token-saving improvements discussed.
- Phases are ordered by risk/dependency: low-risk output first, live workflow second, language
  semantics third, types/diagnostics fourth, ergonomics fifth, optional round-trip last.
- Exact files, compatibility rules, and verification commands are named for every phase.
- No task requires changing the app or generated canonical artifacts by hand.
- Preview/bridge gaps are documented in the linked follow-up register instead of being folded
  into the DSL phases.
