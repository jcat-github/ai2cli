# Local-File App Inventor CLI — Concept, Design Notes, and Priority

Status: **proposed separate future project** (owner direction D71, 2026-12-19).
This is not implemented in `appinventor-mcp`/`ai2`; no code, toolchain, downloads, or installs were
started for it here. The current `ai2` CLI remains focused on live-browser automation of MIT App
Inventor. This document is a design/priority note for the separate project, updated with the
latest research and owner direction.

Current owner directions captured here:
- the local-file `.scm`/`.bky`/YAIL/build pipeline belongs in a **separate project** (D71);
- **routine development is test-first; build is release-only** — do not build/install an APK for
  small changes or every iteration;
- the routine test loop should use browser/preview testing, with APK/emulator/device verification
  reserved for release/final checks or features the preview cannot exercise;
- Test in Web was investigated (D75): real and useful, but hosted/editor-coupled beta with a
  non-public runtime — not directly reusable for local files today;
- language/runtime is an open decision (TypeScript/Node vs Rust + JS sidecar, etc.); decide from
  PoC needs, not performance alone; do not rewrite the current `ai2` repo.

Related evidence (kept in this workspace):
- `.cage/research/local-file-pipeline-eval-2026-12-19.md` — upstream formats/buildserver feasibility
  (sha256 `3c49cf14…`, 338 lines).
- `.cage/research/selfhost-evaluation-2026-12-19.md` — optional self-hosted App Inventor research
  (sha256 `f405bf9c…`, 286 lines).
- `.cage/research/test-in-web-eval-2026-12-19.md` — Test in Web verification/reuse
  (sha256 `9a5ff726…`, 203 lines).
- Live probe facts referenced below (P4/P4b/P4c/P4d/P4e) are from this workspace's `.cage/research/probes/`.

---

## 1. Goal

Build a **local-file, headless CLI** for App Inventor projects: create/import, inspect/edit,
validate, generate YAIL, package `.aia`, and (for release) compile `.apk`/`.aab`; optionally test
via a live preview/browser runtime or emulator/device.

For the **editing/generating/testing phases**, no browser-hosted App Inventor editor, Google login,
or Android Companion is needed if we use local files + a local preview/test runtime. For the
**release build** phase, a local Java/Android toolchain is needed. For real Android runtime
testing, an Android runtime (emulator/device) or browser preview runtime is needed depending on
the path chosen.

The CLI is an orchestration/wrapper layer around project files and upstream App Inventor
components:
- our own **authoring/schema layer** for `.scm`/`.bky`/`project.properties`/assets;
- upstream **Blockly YAIL generator** for local YAIL generation;
- a **test/preview runtime** (Companion-based or our own browser preview; see §8);
- upstream **Java buildserver** for release APK/AAB packaging;
- optional Android emulator/ADB for release/final verification.

Non-goals for this note/project start: modifying `appinventor-mcp`/`ai2` (separate repo), publishing
to npm/owner repo, implementing full App Inventor parity before PoCs, or assuming MIT's hosted
Test-in-Web runtime is locally reusable.

## 2. Why a separate project

- Different runtime model: local files and a local toolchain/preview instead of a live browser/CDP
  session with Google login.
- Different dependencies: upstream App Inventor source/Blockly, possibly Java/JDK/Ant/Android
  tools for release builds, an Android emulator/device or preview runtime for testing; none of
  those are in the current `ai2` repo scope.
- Different product surface and validation/schema ownership; machine-scoped assumptions from the
  current live-browser CLI (Google-button login recovery, project allowlist/ready, live stack)
  do not transfer.
- Keeping it separate avoids mixing the verified live-browser `ai2` CLI with an unproven
  local-file toolchain. The separate project needs its own repo, plan, approvals, gates, and
  release process.
- The current `appinventor-mcp` work can be consulted for safety/test ideas and probes, but is not
  the home of this implementation (D71).

## 3. End-to-end paths (routine vs release)

**Routine development loop (test-first; no APK build):**

```
local project files (.scm/.bky/project.properties/assets)
        │
        ▼
structured edit / import / validate
        │
        ▼
headless YAIL generation (per screen)
        │
        ▼
live preview / browser testing (Companion or local preview runtime)
        │
        ▼
repeat edits/tests
```

**Release / final verification path (when an Android package is needed):**

```
local project files + generated .yail
        │
        ▼
package .aia (and/or build zip with .yail)
        │
        ▼
upstream buildserver (apk/aab, signing)
        │
        ▼
optional emulator/ADB install + UI/device test
```

The pasted outline ("zip the folder into `.aia`, then compile to APK") skipped the critical middle
step: the buildserver compiles **`.yail`**, not `.scm`/`.bky`. A local pipeline must generate
`.yail` locally (or accept a zip that already contains it).

**Design principle (owner direction): build is release-only.** Routine development relies on
browser/preview testing, not on building an APK for small changes or every iteration. The
buildserver/APK/AAB path is not part of the routine dev loop; it is only for release packaging or
final release verification (and for features that cannot be exercised in the preview/test
runtime).

## 4. Project file formats and invariants

- **`.aia`** — ZIP archive, normally containing:
  - `youngandroidproject/project.properties`
  - `src/.../*.scm` (screen/component definitions)
  - `*.bky` (block workspaces, XML)
  - generated `*.yail` (when exported for build/server paths)
  - `assets/...` and `assets/external_comps/...`
- **`.scm`** — **not plain JSON**. It is a wrapper (`#|` newline `$JSON` newline JSON newline `|#`)
  parsed by App Inventor's `FormPropertiesAnalyzer`. It carries required `Properties`, `$Type`,
  `$Components`, version fields (`YaVersion`, `$Version`), `Uuid`, title/app name, etc.
  Version/upgrade logic lives client-side (`blocklyeditor/src/versioning.js`), not in the
  buildserver. Naive edits can break parser invariants.
- **`.bky`** — XML block workspace with semantic invariants: `<block>`/`<mutation>` bindings
  (`component_type`, `event_name`, `method_name`, `property_name`), block IDs, component
  references, helper/permission blocks, disabled blocks, etc. Must stay consistent with the
  screen `.scm` and component database.
- **`project.properties` / assets** — project metadata and resources; extensions live under
  `assets/external_comps/`.

Authoring commands must use schema-aware writers and preserve/upgrade versions deliberately, not
do arbitrary text replacement. Read APIs in the hosted editor observed via P4e are incomplete for
full project state (current screen only; other screens/assets/SCM state/last-saved unavailable), so
a local-file implementation cannot simply mirror live CLI reads for every operation.

## 5. Proposed CLI surface (illustrative; not implemented)

Potential commands (names/shape open; not upstream commands):
- `init` / `import` / `export --aia` — scaffold or unpack/pack project files.
- `add-component`, `remove-component`, `set-property`, `get-tree` — structured `.scm` edits.
- `add-block`, `edit-block`, `list-blocks` — structured `.bky` edits with mutation/component
  validation.
- `check` / `validate` — component versions, block/mutation/component bindings, assets/extensions,
  YAIL syntax/semantic checks where available.
- `generate-yail` — headless YAIL generation per screen (integrated into preview/build where
  appropriate).
- `test --web` / `preview` — routine test/preview loop (see §8; implementation TBD).
- `test --device/--emulator` — release/final or device-only UI test via ADB; not routine.
- `build --apk` / `build --aab` — **release-only** packaging via buildserver; not routine.

These do not exist in `ai2` today. Priority is headless YAIL generation + the test/preview loop,
not full authoring or build commands (see §10).

## 6. Headless YAIL generation (critical first piece)

Upstream App Inventor generates YAIL in the **client-side Blockly editor**, not the buildserver:
- `appinventor/blocklyeditor/src/generators/yail.js`: `AI.Yail = new Blockly.Generator('Yail')`
  and `getFormYail(formJson, packageName, forRepl, workspace)`, plus generators under
  `blocklyeditor/src/generators/yail/`;
- `blocklyeditor/src/versioning.js`, `component_database.js`, component definitions under
  `blocklyeditor/src/blocks` / components;
- modified Blockly (`mit-cml/blockly`).

Running it headlessly requires one of:
1. Node with enough Blockly/browser shims + component database + matching `YaVersion`; or
2. a local headless browser loading the built Blockly editor bundle; or
3. another verified upstream-derived harness.

The generator version must match the buildserver/project `YaVersion` to avoid compatibility drift.
Exact parity with MIT-hosted App Inventor is **unverified** (upstream README version references
conflict with hosted Blockly 13.4.0 observed via live probes).

P4/P4b/P4c/P4d/P4e live facts (hosted editor) show: `SaveFile.get` is a current-workspace
serializer, not a last-saved oracle; block/property saves are client-side autosaves (~5–5.5 s);
property edits are invisible to the Blockly change listener; `.yail` is not produced by the
buildserver. A2b switching was blocked because full read-only state/dirty detection was not proven
(D74) — relevant if the local-file project ever needs hosted synchronization.

## 7. Testing and preview layers

### 7.1 Static/build verification (always fast)

- **Static/project validation:** `.scm` structure/version/component invariants; `.bky` block IDs,
  mutations, component references; asset/extension presence; project metadata.
- **YAIL validation:** generated code syntax/semantic checks where upstream tooling permits;
  compile via buildserver is the strongest end-to-end check (release path).
- **Build verification (release):** output artifact exists, manifest/package/signature sanity
  checks.

### 7.2 Routine test/preview — no per-change APK build (owner priority)

The goal is to test small changes like normal app development: edit → validate → YAIL → test in a
preview/browser runtime → repeat, without building/installing an APK each time. Options:

1. **Companion on an Android emulator/device + minimal local Companion-compatible server
   (best practical fidelity, candidate fast-preview path).**
   - Build a small local server exposing only what the Companion needs: connection-code/QR
     handshake, project metadata/assets/YAIL or REPL/live-update channel, auth disabled/localhost
     or token-bound.
   - CLI regenerates YAIL after edits and serves it to Companion on an emulator/device; uses the
     real Android component runtime; avoids per-change APK build/install.
   - **Unverified:** Companion protocol surface/endpoints/transport, auth/token requirements,
     live-reload behavior, Companion APK availability/redistribution/licensing, extension/behavior
     parity, automation/determinism. Needs a dedicated source/protocol spike.
   - Still needs an Android runtime (emulator/device) with Companion installed; emulator
     setup/startup remains a cost.
   - Heavier alternative: **self-hosted App Inventor server + Companion** — reuses upstream server
     rather than writing a protocol server, but requires full server setup/auth/DB; still needs
     Android runtime + Companion.

2. **Own browser/JS preview runtime (browser-only, lower fidelity).**
   - (a) Local **web/JS simulator** rendering `.scm` layout and interpreting `.bky`/generated code:
     fast, desktop-only, good for layout/simple logic; limited fidelity — Android APIs, sensors,
     extensions, component behavior differ; not authoritative for real app behavior.
   - (b) **Android preview runner** embedding/reusing upstream App Inventor component runtime +
     generated code, live-loading project/assets from CLI: closer to real behavior, but substantial
     (Android runtime/component integration, code execution/YAIL runtime, assets/extensions,
     protocol/live-reload, APK distribution, licensing/branding). Forking/reusing upstream
     open-source runtime is far less work than writing a component runtime from scratch; still a
     major project.
   - Use ground-up preview only for UI/quick checks where fidelity limits are acceptable; keep a
     real runtime check for final verification.

3. **App Inventor "Test in Web" (verified research 2026-12-19; hosted/editor-coupled beta — not
   directly reusable locally).**
   - Real official feature: nb207a release notes (2026-10-28) announce a beta browser web emulator
     ("Test in Web" / webemu), browser-only, no device/Companion/APK build needed, but **not all
     components are supported** (release notes; open issues: CloudDB auth, ListPicker Classic
     theme crash, Chart fidelity, Notifier layout/OK-Cancel differences).
   - Public source has client integration: `Blockly.ReplMgr.startRepl(..., browser, ...)` opens a
     popup at configured `rs.webEmulatorUrl` (480×675), `skipMacros=true`, `hasfetchassets=true`,
     sends generated YAIL/REPL code via `window.emulator.postMessage({type:'repl', code:...})`,
     and fetches assets/extensions from the App Inventor server origin using the `AppInventor`
     session cookie/project id/editor origin (`AssetFetcher:fetchAssets`); gated by
     `web.emulator.url` in server config. No buildserver/APK call.
   - The **webemu runtime itself is a separate non-public repository** (`mit-cml/appinventor-webemu`
     not publicly accessible); no standalone runtime/license/local hosting found; no
     `.aia`/local-file/offline importer found. Inference: it cannot run local `.scm`/`.bky` alone
     and needs editor/server/session/assets + matching runtime.
   - Auth/CORS security is evolving (issue #4199 credentialed CORS exposure; PRs #4200/#4274
     open/unmerged at research time).
   - **Reuse assessment:** not directly reusable for the separate local-file project today;
     optional manual/browser-driven sanity test for hosted projects in the current CLI (no
     official automation API; beta fidelity). Revisit only if MIT publishes a standalone
     runtime/license/offline support or we build our own preview runtime.
   - Evidence: `.cage/research/test-in-web-eval-2026-12-19.md` (203 lines, sha256 `9a5ff726…`).

4. **Release/final verification — APK + emulator/ADB (not routine):**
   - **Headless emulator + ADB:** create/start an AVD (needs Android SDK command-line tools,
     system image, hardware virtualization/KVM or software emulation, disk/RAM), optionally
     headless; `adb install` the built APK, launch activity, capture screenshots/UI hierarchy/
     logcat, drive taps/text via ADB input, `uiautomator`/`uiautomator2`, Appium, or Maestro,
     assert screen state, then stop/clean emulator. Use for release/final verification or
     preview-unsupported features, not per-change development.
   - **Physical Android device via ADB:** same approach on USB/Wi-Fi device; release/final or
     device-specific verification.
   - **Device farms/cloud:** network-dependent alternative if local emulators insufficient.

### 7.3 Layering and recommended strategy

- **Every edit:** fast static validation + YAIL generation (no runtime/build).
- **Routine UI/behavior testing:** Companion on an emulator/device + minimal local
  Companion-compatible server (best practical fidelity without per-change APK builds; needs
  protocol spike), or a limited own browser preview runtime (no Android; lower fidelity). Do not
  assume MIT's hosted Test-in-Web runtime is available locally.
- **Release/final verification:** build APK/AAB and install on emulator/device for final checks
  and features the preview cannot exercise.
- **Hosted projects only:** App Inventor's beta Test in Web can be used manually/optionally from
  the hosted editor for quick sanity checks; not an automation API and not local-file compatible.
- Runtime tests are opt-in (not default), with explicit project/device guardrails, timeouts,
  screenshot/UI assertions, and cleanup; APK/emulator tests are reserved for release/final or
  preview-unsupported features.

### 7.4 Build/iteration performance (unverified)

The upstream buildserver is not a Gradle-style incremental build; each build likely runs the full
APK pipeline (resource compile/link, Kawa/class compile, dex, package, sign). Possible speedups to
measure in a PoC: keep a warm buildserver service/JVM and/or emulator running; use
`--dexCacheDir` if dex caching is effective; `adb install -r` on an already-booted emulator; skip
runtime tests when static/YAIL/build checks suffice; build only when release/final runtime
verification is needed. Measure cold vs warm build/install times before relying on "incremental"
expectations. This is why routine development should use preview/testing, not per-change builds.

## 8. Build server (release-only APK/AAB)

- Upstream class: `com.google.appinventor.buildserver.Main` in
  `appinventor/buildserver/src/com/google/appinventor/buildserver/Main.java`.
- Invocation shape observed from source/README: `--inputZipFile`, `--userName`, `--outputDir`,
  `--ext apk|aab`, plus optional flags (`--enable-r8`, `--dexCacheDir`, `--childProcessRamMb`,
  `--outputFileName`, `--extensions`, `--isForCompanion`, etc.). README also documents
  `ant RunLocalBuildServer` / `ant RunMain -Dzip.file=... -Duser.name=... -Doutput.dir=...`.
- Input must contain valid `.yail` for user code; `Project.getSources()` lists `.yail` and
  `GenerateClasses` compiles via Kawa; without `.yail` it does not compile `.bky`.
- Toolchain: full JDK 11/17 (uses `keytool` for debug keystore), Ant 1.10+, Kawa runtime,
  Android platform jars/tools (repo vendors `android.jar`, `aapt`, `aapt2`, `zipalign`, `dx`,
  `d8`, `apksigner`, `bundletool`). Exact classpath/offline behavior/disk/RAM are **UNVERIFIED**
  without a real build.
- Signing: project-root `android.keystore` if present, otherwise generated debug keystore; release/
  Play signing separate.
- Build is **release-only**; not part of routine dev loop. Build outputs `.apk`/`.aab`.

## 9. Smallest useful proof-of-concept plan (before building the full CLI)

Implemented in the standalone `ai2cli` repository (separate from `appinventor-mcp`). Phases 1, 2, and 2.5
are complete and verified.

**Priority P0 — Phase 1 (headless YAIL generation — COMPLETED):**
1. Pin an upstream `mit-cml/appinventor-sources` commit/tag (e.g. version matching target projects)
   and its modified Blockly (vendored commit `7109052d8fd0dac78c54d3bf711e00d787ea04ce`, Blockly
   13.5.1, plus build-time `simple_components.json`).
2. Obtain a small known-good sample project (`.scm` + `.bky`) or generate a minimal one with
   upstream templates.
3. Run the upstream YAIL generator headlessly (Node `jsdom` shims with optional local Chromium
   fallback) for one screen.
4. Verify produced `.yail` is non-empty/plausible and matches upstream expectations; record
   version/parity limits.

**Priority P0 — Phase 2 (routine testing/preview loop, no per-change APK build — COMPLETED):**
5. Choose and prove the smallest viable test/preview path:
   - Companion on emulator/device + minimal local Companion-compatible server (`ai2cli preview`
     with `--usb` `adb forward`/`reverse` + `rundirect` and code-gated `--lan` legacy rendezvous;
     verified on physical Android device with MIT AI2 Companion 2.81); or
   - limited own browser preview runtime (no Android; lower fidelity; subset of components).
   Test in Web is not reusable locally today (D75). Record supported components, fidelity, setup
   cost, and limits (`docs/COMPANION_PROTOCOL.md`).
6. Keep fast static validation + YAIL generation on every edit; make runtime tests opt-in and
   document incomplete preview coverage.

**Priority P0/P1 — Phase 2.5 (archive I/O & validation — COMPLETED):**
7. Implement `ai2cli validate` (project/screen/asset dry-run checks), `ai2cli export --aia`
   (deterministic `.aia` packaging with app-mode `.yail` ready for buildserver), and `ai2cli import`
   (zip-slip-safe archive extraction).

**Priority P1 — Phase 3 (AI authoring reference guide & schema lookup):**
8. Generate an AI-focused schema and XML reference (`docs/AUTHORING_GUIDE.md`) and on-demand CLI
   lookup (`ai2cli describe <Component>`) derived directly from vendored `simple_components.json`
   and upstream fixtures—covering `.scm` wrapper/property rules, `.bky` block/mutation XML
   templates, and verified copy-pasteable examples passing `ai2cli validate`.

**Priority P1 — Phase 4 (release build path):**
9. Set up JDK/Ant/buildserver + Android platform jars/tools in a disposable environment.
10. Feed a project zip containing validated `.yail` to buildserver `Main`; verify `.apk`
    creation/manifest/signature/offline operation (optionally `.aab`).
11. Keep build/install release-only (and for features that cannot be tested in the preview
    runtime); do not put it in the routine loop.

**Priority P2 — Phase 5 (limited structured authoring & extensions):**
12. Only after the test loop and reference guide work, design structured authoring/writers for a
    limited component/block/template subset (`add-component`, `add-block`), then expand
    incrementally (including optional `.aix` external component hydration).

**Potential later option:** self-host App Inventor locally as a reference/fallback (see self-host
brief); it does not remove the need to build/verify a local toolchain and does not solve
editing/preview architecture by itself. MIT's Test in Web remains hosted/editor-coupled and its
runtime repo is non-public.

## 10. Priority order for the separate project (`ai2cli`)

1. **COMPLETED (P0 — Phase 1 & 2): Routine test/preview loop** — headless YAIL generation from
   local `.scm`/`.bky` (`generate-yail`), plus minimal local Companion bridge (`preview --usb` /
   `--lan`) verified live on physical Android hardware (MIT AI2 Companion 2.81).
2. **COMPLETED (P0/P1 — Phase 2.5): Minimal project I/O and validation** — `validate` / `check`,
   deterministic `export --aia` (with app-mode `.yail`), and zip-slip-safe `import`.
3. **COMPLETED (P1 — Phase 3): AI authoring reference & schema lookup** — `docs/AUTHORING_GUIDE.md`
   and `ai2cli describe <Component>` derived from vendored `simple_components.json` (107 components),
   enabling AI agents to author `.scm`/`.bky` directly with automated validation.
4. **COMPLETED (P1 — Phase 4): Release build path** — offline `build --apk` / `--aab` via
   staged upstream Java buildserver (`.toolchain/buildserver`), kept strictly release-only.
5. **DECIDED (Runtime choice):** Pure **Node.js** (zero-dependency CLI/server + `jsdom` Blockly
   harness + Java buildserver subprocess) proved fast, self-contained, and maintainable; no Rust
   rewrite needed.
6. **COMPLETED (Agent enablement):** Reusable `SKILL.md` (`ai2cli` skill registered in
   `~/.agents/skills/ai2cli/SKILL.md`) encoding the test-first workflow, schema rules,
   and Companion connection flows.
7. **NEXT (P1/P2 — Phase 5): App Inventor-specific helpers & extensions** —
   - Scaffolding and inspection helpers (`ai2cli init`, `add-screen`, `tree`, `doctor`); keep
     device UI/screenshot automation directly on standard `adb` rather than wrapping it in `ai2cli`;
   - Optional `.aix` external component hydration (`add-extension` / `assets/external_comps/`);
   - Optional structured `.scm` mutation helpers (`add-component`, `set-property`) only if direct
     file authoring + `describe` proves repetitive.
8. **Deferred:** full App Inventor visual editor parity, full runtime reimplementation, Companion
   WebRTC signaling, and public npm/binary distribution.

## 11. Language/runtime considerations (Rust vs TypeScript/Node)

- **Rust is viable for the CLI core** (file/zip/XML/JSON handling, validation, packaging, local
  server, subprocess orchestration, static binary, memory safety). It does **not** remove the JS
  YAIL generator or Java buildserver/runtime dependencies; a hybrid (Rust core + JS/Node sidecar
  or headless browser + Java buildserver) is likely.
- **TypeScript/Node aligns with upstream Blockly/JS and YAIL tooling**, tests, and ecosystem for
  browser/CDP; easier integration with upstream JS; distribution less clean than a static binary.
- For the current live-browser `ai2` CLI, rewriting in Rust is not recommended: the hard part is
  browser/CDP semantics and its verified suite, where JS fits; performance is not the bottleneck.
- Decide language after Phase 1/2 PoC proves the YAIL + preview loop.

## 12. Safety, licensing, and project constraints

- Do not vendor MIT branding/logos or claim MIT endorsement; check Apache-2.0/MIT notices and
  third-party Android tool licenses; test-in-web runtime repo/non-public status noted.
- Avoid arbitrary remote code/credentials; local-only by default; secrets/keystores handling must
  be explicit and never committed.
- Version pinning/upgrade strategy required; hosted/server parity assumptions must be verified,
  not guessed.
- This workspace's live-browser safety rules (no credentials/profile reads, loopback-only, no
  browser.close, no push without explicit approval) are project-specific; the separate project
  needs its own rules and approvals.
- No implementation, downloads, installs, builds, or changes to `appinventor-mcp` are authorized
  by this document; D71 records the separate-project direction.

## 13. Open questions for the separate project

Decided/preferred so far:
- **Routine development is test-first; build is release-only** (owner direction; §3, §7, §10).
- **Test in Web is hosted/editor-coupled beta with non-public runtime** — not reusable locally now
  (D75; §7.2).
- **Priority order:** prove headless YAIL + testing/preview loop before authoring; release build
  only later (§10).
- Keep this as a **separate project/repo**; current `ai2`/`appinventor-mcp` stays live-browser CLI
  (D71).

Still open:
- Language/runtime for the new project: TypeScript/Node (aligns with Blockly/JS) vs Rust
  orchestrator + JS sidecar vs other; decide based on PoC needs.
- Headless YAIL runtime: Node shims vs local headless browser vs another harness; upstream version
  pin/parity strategy (track hosted MIT, pin tag, multi-YaVersion).
- Routine test/preview path: Companion + minimal local server vs own browser preview runtime
  (or hybrid); Companion protocol/runtime reuse, APK availability/license, emulator setup,
  component/block coverage and fidelity.
- Authoring scope: full component/block language or constrained subset? Extensions? Which
  templates/components first?
- Buildserver distribution/classpath/tool vendoring/licensing; target packaging `.aia`/`.apk`/
  `.aab`/R8; signing/keystore policy.
- CLI/library interface and project directory layout; reuse of any ideas/files from this
  workspace (separate repo/plan/approvals required).
- First deliverable and acceptance criteria for the separate project.

## 14. Relationship to current `appinventor-mcp` work

- Current repo/`ai2`: live-browser automation CLI (stack lifecycle, ready/login recovery, safe
  project open/refusal, guardrails, docs/e2e, plus remaining autonomy/hardening work). A0/A1/A1b/A2/
  A5/A6 are accepted; A2b switching remains blocked (P4e D74, `safeSwitchProven:false`); A3/P5
  closed no new dialog entries; A4 remains blocked; A5/A6 hardening (PLAN rev16/D76) in progress;
  publication D46–D50/RD deferred.
- Research-only here: local-file pipeline evaluation, self-host evaluation, Test in Web
  verification; `local-file-yail-poc` is paused/out of scope for this repo (D71).
- No code/toolchain/downloads/installs/builds for the local-file project have been started.
