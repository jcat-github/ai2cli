# Architecture — Headless YAIL Generation Pipeline

`ai2cli` generates App Inventor YAIL from local `.scm` + `.bky` files without a browser, the
hosted App Inventor editor/server, Google login, or an Android Companion. The same headless
pipeline also powers `validate` (schema/binding checks and dry-run YAIL), `lint` (fast static
semantic checks), `export` (fresh app-mode YAIL in a deterministic `.aia`), and `preview` (REPL
YAIL pushed to a Companion).

For a single screen the core transformation is:

```text
(Screen1.scm + Screen1.bky) → validation/preflight → YAIL
```

## Quick start

```sh
npm install
npm run generate -- examples/sample-project
# or:
node bin/ai2cli.js generate-yail examples/sample-project
```

That writes `examples/sample-project/src/com/example/clock/Screen1.yail`. The package name is
read from `youngandroidproject/project.properties` (`main=...`) when `--package` is omitted.

Generating from a specific screen:

```sh
node bin/ai2cli.js generate-yail path/to/Screen1.scm --package com.example.app.Screen1
# default output: path/to/Screen1.yail
# default blocks: path/to/Screen1.bky
```

More forms:

```sh
node bin/ai2cli.js generate-yail Screen1 --root path/to/project
node bin/ai2cli.js generate-yail path/to/project --screen Screen1
node bin/ai2cli.js generate-yail --screen Screen1 --root path/to/project --repl
node bin/ai2cli.js generate-yail path/to/Screen1.scm --bky other.bky --out out/Screen1.yail
```

`--runtime auto` (default) tries the linkedom runtime first, then the jsdom fallback, and finally
headless Chromium if the DOM runtimes cannot initialize. The Chromium fallback needs a
Chrome/Chromium binary; set `AI2CLI_CHROME` (or `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`).
`--runtime linkedom`, `--runtime jsdom`, and `--runtime chromium` force one path, and `--verbose`
forwards engine logs.

## Pipeline stages

| Stage | Implementation |
| --- | --- |
| 1. Dependency provisioning | Pinned `vendor/appinventor/` assets (see `vendor/UPSTREAM.md`); all runtime scripts load from disk, no network |
| 2. Headless runtime initialization | `src/harness.js`: linkedom DOM, SVG/XML shims, script load order, model-only `Blockly.Workspace`, `populateComponentTypes` |
| 3. Component schema hydration | `src/scm.js`: strips `#|\n$JSON\n` / `\n|#`, parses JSON, validates form metadata; `harness.hydrateComponents` registers every `$Components` instance in `Blockly.ComponentDatabase` |
| 4. Block workspace reconstruction | `src/harness.js`: fast raw-XML mutation preflight and `.bky` validation, runs upstream `Blockly.Versioning.upgrade` (which upgrades component/language versions and calls `Blockly.Xml.domToWorkspace`), then verifies component/event/method/property bindings and component instances |
| 5. YAIL emission | `AI.Yail.getFormYail(formJson, packageName, forRepl, workspace)`; `src/generate.js` validates expected declarations and atomically writes `<Screen>.yail` |
| 6. Consumers | `validate` / `lint`, `export --aia`, `preview` (Companion bridge + live reload), and release `build` (via the pinned upstream Java buildserver) |

## Verification

```sh
npm test

# Exercise the optional Chromium fallback too:
AI2CLI_CHROME=/path/to/chrome npm test
```

The test suite covers `.scm` wrapper edge cases, `.bky` mutation/binding validation, the semantic
linter rules, CLI behavior, scaffolding/inspection/diagnostics, archive import/export, preview
bridge behavior, and all vendored upstream fixtures (15 fixture projects including events,
procedures, component properties, and the empty-blocks case). Fixtures are copied from the pinned
upstream `appinventor/blocklyeditor/tests/.../data` directory; see `test/fixtures/upstream/`.

## Current boundaries and limits

- `.scm` is read-only input; component version *upgrades* are applied through upstream
  `versioning.js` while loading blocks, but the `.scm` file itself is not rewritten.
- External components/extensions (`assets/external_comps/...`) are preserved by `.aia`
  export/import but are not hydrated or semantically validated; `.aix` extension hydration is not
  implemented.
- Desktop generation uses linkedom by default with jsdom and optional headless Chromium
  fallbacks; there is no live browser preview runtime.
- `preview` supports USB direct mode and legacy rendezvous/LAN mode; Companion WebRTC mode is not
  implemented.
- Release `build` is offline after one-time provisioning and supports `--apk` / `--aab`,
  `--dex-cache`, `--keystore`, `--toolchain`, and `--user-name`; upstream flags such as
  `--enable-r8` or `--isForCompanion` are not exposed.
- Build/install verification on emulators/devices remains a separate ADB step; `ai2cli` does not
  wrap device UI automation.
