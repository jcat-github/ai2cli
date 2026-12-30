---
name: ai2cli
description: Local-file MIT App Inventor workflow with the ai2cli CLI. Use when creating, inspecting, diagnosing, editing, validating, linting, live-previewing, exporting, importing, or release-building App Inventor projects (.ai2, .scm, .bky, .aia, .aix) with ai2cli, including authoring modular .ai2 DSL screens and compiling them with `ai2cli compile`, scaffolding projects/screens/assets/extensions, fixing validation/YAIL errors and semantic lint warnings, multi-screen Companion preview, testing on an Android Companion over USB or LAN, and producing offline release APK/AAB artifacts.
---

# ai2cli — local-file App Inventor workflow

Run commands from the `ai2cli` repository root. The CLI entry point is
`node bin/ai2cli.js` (installed as `ai2cli`). Use `ai2cli help <command>` or
`ai2cli <command> --help` for per-command flags.

## Documentation routing

| Need | Read |
| --- | --- |
| Common commands, syntax, preview, gotchas | [`docs/DSL_CHEATSHEET.md`](docs/DSL_CHEATSHEET.md) |
| Exact `.ai2` DSL syntax, merge rules, errors | [`docs/DSL_GUIDE.md`](docs/DSL_GUIDE.md) |
| Exact `.scm`/`.bky` schemas and templates | [`docs/AUTHORING_GUIDE.md`](docs/AUTHORING_GUIDE.md) |
| Companion polling, sequence, screen-switch contract | [`docs/COMPANION_PROTOCOL.md`](docs/COMPANION_PROTOCOL.md) |
| Component/block reference | [`docs/reference/components/index.md`](docs/reference/components/index.md), [`docs/reference/blocks/index.md`](docs/reference/blocks/index.md) |
| Full CLI overview | [`README.md`](README.md) |

Start with the cheatsheet for routine work; open the full guide only for
unfamiliar syntax, merge rules, or error details.

## Default workflow

1. **Author modular `.ai2` files** under `src/<package-path>/` and compile them:

   ```sh
   node bin/ai2cli.js compile <project-dir | file.ai2> --strict
   ```

   `compile` merges `Screen1.*.ai2` companions and explicit imports, emits
   canonical `.scm`/`.bky`, then runs `validate` and `lint`. Treat `.scm` and
   `.bky` as generated when a matching `.ai2` exists.

2. **Inspect and look up schemas** without reading raw JSON/XML:

   ```sh
   node bin/ai2cli.js tree <project-dir | .scm> [--summary] [--screen <Name>] [--depth <n>] [--no-props] [--json]
   node bin/ai2cli.js describe <ComponentName> [--root <project>] [--dsl] [--no-snippets]
   ```

   `--summary` and `--json` keep output compact for agent use. `describe
   --dsl` shows `.ai2`-oriented usage without `.bky` snippets.

3. **Validate and lint after edits**:

   ```sh
   node bin/ai2cli.js validate <project-dir | .scm> [--strict] [--json] [--quiet]
   node bin/ai2cli.js lint <project-dir | .scm> [--strict] [--json] [--quiet]
   ```

   Fix errors and lint warnings before previewing. `--quiet` suppresses
   success output but keeps diagnostics; exit codes are unchanged.

4. **Preview on an Android Companion** when device behavior matters:

   ```sh
   node bin/ai2cli.js preview <project-dir> --usb --port 8000
   node bin/ai2cli.js preview <project-dir> --lan --port 8000
   ```

   Preview is a long-running server: start it in the background, poll
   `GET /preview/state` with a bounded loop, and stop it cleanly. Never wait
   for its stdout to finish. Use `?compact=1` or `?fields=...` for projected
   state; see the cheatsheet and `docs/COMPANION_PROTOCOL.md`.

5. **Package or build only when needed**:

   ```sh
   node bin/ai2cli.js export <project-dir> --out app.aia
   node bin/ai2cli.js import app.aia --out <new-project-dir>
   node bin/ai2cli.js toolchain install --sdk <android-sdk-or-payload>  # once
   node bin/ai2cli.js build [<project-dir | .aia>] --apk --out app.apk
   ```

   Builds are release-only; routine iteration stops at preview/validation/lint. When no target
   is given, `build` defaults to the current directory.
   `toolchain install` downloads/verifies the pinned OSS buildserver and attaches an
   external Android SDK payload (never redistributed by ai2cli); builds stay offline
   after install (`--from <archive>` works when no published release entry exists yet).
   The default install variant is `apk` (APK-only SDK payload) when an `apk` archive is
   published for the host; supported `apk` hosts are linux-x64, darwin-x64, darwin-arm64,
   and win32-x64, and unsupported hosts stay on `full`. `--aab` needs the `full` variant
   (`ai2cli toolchain install --aab` or `--variant full`); an `apk`-only install rejects
   `--aab` before Java starts with that install command. Measured footprint on linux-x64:
   unpacked OSS toolchain ~42.2 MB (62 files, 20 `run/lib` jars) plus the external SDK
   payload (~59.5 MB `apk` / ~108.2 MB `full`), before the DEX cache.
   If no `--sdk`/`ANDROID_HOME` is available, an interactive install shows the Android SDK
   License notice and asks `Accept Android SDK License? [y/N]` (default No); only `y` runs
   `sdkmanager`. Use `--accept-android-sdk-license` for non-interactive/CI installs.
   With no JDK/toolchain available, fall back to `ai2cli export` plus a hosted/CI build.
   Warm rebuilds use a toolchain-scoped DEX cache at
   `<user-cache>/dex/<toolchain-fingerprint>` (created lazily; safe to delete). Pass a fresh
   `--dex-cache <dir>` or `AI2CLI_DEX_CACHE` to force a cold build; explicit overrides are used
   exactly and are not toolchain-scoped.

## Hard rules

- `.ai2` is the source when present; never hand-edit generated `.scm`/`.bky`.
  Projects without `.ai2` files remain fully supported via
  `docs/AUTHORING_GUIDE.md` and `ai2cli describe`.
- Use exact component `$Version` values from `describe`; never copy stale
  versions.
- `raw_xml """..."""` is the escape hatch for blocks not modeled by the DSL.
- Never commit keystores, secrets, generated `.yail`, APKs/AABs, or toolchain
  artifacts.
- Do not modify `examples/sample-project` while testing; copy it first.
- Verify preview pushes via `/preview/state` (`generationError`, revision,
  Companion status, `lastPush`) rather than assuming a save succeeded.
