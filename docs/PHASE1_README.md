# ai2cli — headless local-file App Inventor CLI (YAIL generation PoC)

`ai2cli` generates App Inventor YAIL from local `.scm` + `.bky` files without a browser,
App Inventor web server, Google login, or Android Companion. This repository implements the
Phase 1 slice from `LOCAL_FILE_PIPELINE.md`: **(Screen1.scm + Screen1.bky) → Screen1.yail**.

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

## Verification

```sh
npm test

# Exercise the optional Chromium fallback too:
AI2CLI_CHROME=/path/to/chrome npm test
```

The test suite covers `.scm` wrapper edge cases, the CLI, unresolved component/mutation
rejection, and every vendored upstream fixture (15 fixture projects including events, procedures,
component properties, and the empty-blocks case). Fixtures are copied from the pinned upstream
`appinventor/blocklyeditor/tests/.../data` directory; see `test/fixtures/upstream/`.

## What is not implemented (Phase 1 boundary)

- No `.aia` packaging, `.yail` compilation, buildserver/APK/AAB, signing, emulator, or ADB.
- `.scm` is read-only input; component version *upgrades* are applied through upstream
  `versioning.js` while loading blocks, but the `.scm` file itself is not rewritten.
- Only built-in component metadata from the pinned upstream `simple_components.json` is
  available; AIA external components (`assets/external_comps/...`) are not hydrated.
- The optional Chromium fallback requires a locally available Chrome/Chromium binary; linkedom is
  the default and needs no browser.
