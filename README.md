# ai2cli

**ai2cli** is a local-first CLI and AI-agent toolchain for MIT App Inventor projects. It creates,
inspects, edits, validates, lints, generates, previews, packages, and release-builds App Inventor
apps entirely from local `.scm`, `.bky`, `project.properties`, and `assets/` files—no hosted App
Inventor editor, Google login, or browser session required.

Built for both humans and coding agents, `ai2cli` provides deterministic offline commands, exact
component schemas (`describe`), semantic lint rules (`lint`), dry-run validation, and a reusable
agent workflow in [`SKILL.md`](https://github.com/jcat-github/ai2cli/blob/main/SKILL.md). Routine development stays local and fast; APK/AAB builds
are release-only and use a pinned upstream Java buildserver.

For a compact command and `.ai2` syntax overview, see
[`docs/DSL_CHEATSHEET.md`](https://github.com/jcat-github/ai2cli/blob/main/docs/DSL_CHEATSHEET.md).

![Scientific Calculator demo running on Android](https://raw.githubusercontent.com/jcat-github/ai2cli/main/examples/scientific-calculator/screenshot.png)

Working examples live in the GitHub repository's [`examples/`](https://github.com/jcat-github/ai2cli/tree/main/examples) directory:
a full 1,970-block Scientific Calculator in
[`examples/scientific-calculator/`](https://github.com/jcat-github/ai2cli/tree/main/examples/scientific-calculator)
and a minimal Clock project in
[`examples/sample-project/`](https://github.com/jcat-github/ai2cli/tree/main/examples/sample-project) (the sample project is
also bundled with the npm package).

Use it to:

- **Scaffold** projects, screens, assets, and extensions: `init`, `add-screen`, `add-asset`,
  `add-extension`
- **Inspect** projects without reading raw JSON/XML: `tree` (alias `inspect`)
- **Validate and generate YAIL** offline: `validate`, `generate-yail`
- **Lint semantic pitfalls** offline before device testing: `lint` (also reported as warnings by `validate`)
- **Look up component schemas** before writing files: `describe`
- **Live-preview** on a real Android device running MIT AI2 Companion: `preview`
- **Import/export `.aia` archives**: `import`, `export`
- **Check your environment**: `doctor`
- **Build release artifacts** with the pinned upstream buildserver: `build`

The routine workflow is **edit → validate/lint → preview**. Fix validation errors and semantic
lint warnings before launching preview. APK/AAB builds are release-only and are not part of the
per-change loop.

## Installation

### Requirements

- **Node.js 18+**
- `linkedom` (default headless DOM runtime), plus `jsdom` and `playwright-core` fallbacks
  (installed with `npm install`)
- For phone preview: an Android device with **USB debugging** enabled and the official **MIT AI2
  Companion** installed by you (`edu.mit.appinventor.aicompanion3`), plus `adb` for the `--usb`
  helper. This project does not vendor the Companion APK or MIT branding.
- For release builds: a **JDK** (17 tested). Git and Apache Ant are not required for installed
  toolchains; Ant is only for maintainers rebuilding the toolchain from source. The build
  invocation itself is offline.

### Install from a checkout

```sh
git clone git@github.com:jcat-github/ai2cli.git
cd ai2cli
npm install
npm link
ai2cli --help
```

`npm link` registers the `ai2cli` command in the npm global prefix using the checkout's installed
dependencies. Re-run `npm link` after moving the checkout.

### Install from npm

```sh
npm install -g @jcat-github/ai2cli
ai2cli --help
```

### Install from a local tarball

No npm publish is required. Build and install the package locally:

```sh
cd ai2cli
npm pack
npm install --prefix /tmp/ai2cli-pkg-test ./jcat-github-ai2cli-0.1.0.tgz
/tmp/ai2cli-pkg-test/node_modules/.bin/ai2cli --help
```

The tarball contains `bin/`, `src/`, `vendor/`, `scripts/`, `docs/` (excluding internal
`docs/aegis/` plans), `examples/sample-project/`, `README.md`, `SKILL.md`, `LICENSE`, and
`THIRD_PARTY_NOTICES.md`; it excludes `.toolchain/`, `node_modules/`, `test/`, and temporary
files. npm resolves the `linkedom`/`jsdom`/`playwright-core` dependencies from the local cache or
registry. Inspect the archive with:

```sh
tar -tzf jcat-github-ai2cli-0.1.0.tgz
```

### Verify the install

```sh
ai2cli doctor
```

`doctor` runs read-only checks and exits `0` when core Node.js and vendored metadata checks pass.
Optional tooling (`adb`, Companion, JDK, Ant, the buildserver toolchain) is reported as `READY` or
`MISSING` with setup hints.

## Quickstart

```sh
# Install from a checkout (see Installation for tarball and npm-link details)
npm install
npm link

# 1. Create a new project
ai2cli init ~/apps/MyApp --name MyApp
cd ~/apps/MyApp

# 2. Look up component metadata before editing files
ai2cli describe
ai2cli describe Button

# 3. Add another screen and an asset
ai2cli add-screen SettingsScreen --root .
ai2cli add-asset ~/Pictures/logo.png --root . --name logo.png

# 4. Inspect, lint, and validate after every edit
ai2cli tree .
ai2cli validate .
ai2cli lint .

# 5. Generate app-mode YAIL locally
ai2cli generate-yail .

# 6. Preview on a USB-connected Android device
ai2cli preview . --usb

# 7. Package an .aia for sharing or buildserver input
ai2cli export . --out /tmp/MyApp.aia

# 8. Release-only build (one-time toolchain + Android SDK payload install)
ai2cli toolchain install --sdk /path/to/android-sdk-or-sdk-payload
ai2cli build . --apk --out /tmp/MyApp.apk
ai2cli build . --aab --out /tmp/MyApp.aab
```

Edit `src/<package-path>/Screen1.scm` (components/properties) and `Screen1.bky` (blocks) using the
schemas from `ai2cli describe <Component>` and
[`docs/AUTHORING_GUIDE.md`](https://github.com/jcat-github/ai2cli/blob/main/docs/AUTHORING_GUIDE.md). `validate` checks every screen, `.bky`
binding, and referenced asset, performs a dry-run YAIL generation, and prints semantic `lint`
warnings. `lint` checks common logic, layout, and dead-code pitfalls without generating YAIL or
touching a device. `preview` watches the project and live-reloads a connected Companion without
building an APK.

`export` packages fresh app-mode YAIL for every screen. `build` is release-only: run
`ai2cli toolchain install` once to acquire the pinned OSS buildserver and attach an external
Android SDK payload, then build offline. See [Release builds](#release-builds) for toolchain
requirements and flags.

## Project layout

`ai2cli init` creates the standard App Inventor layout:

```text
project/
  youngandroidproject/
    project.properties
  src/
    com/example/app/
      Screen1.scm
      Screen1.bky
  assets/
```

`youngandroidproject/project.properties` contains:

```properties
main=com.example.app.Screen1
name=MyApp
aname=MyApp
source=../src
assets=../assets
build=../build
sizing=Responsive
theme=Classic
```

- `main` is the qualified main form name; the `.scm` filename stem and `$Name` must match.
- `init` derives Form `$Version` and UUIDs from vendored upstream metadata, emits the
  hosted-compatible `YaVersion` (currently `239`), and runs `validate` before exiting. Use
  `--ya-version <n>` to target another version up to the vendored metadata version.
- `add-screen` derives the package directory from `main=...` and writes matching `.scm`/`.bky`
  files.
- Generated `.scm` files default to the hosted App Inventor `YaVersion` (`239`) because the
  hosted service warns when a project is newer than its current version. `compile`, `init`, and
  `add-screen` accept `--ya-version <n>` when targeting a different App Inventor deployment.
- `add-asset` copies a regular file under `assets/` using a safe `aapt2`-compatible filename (no
  spaces, path separators, `..`, or leading dots). It refuses to overwrite an existing asset
  unless `--force` is passed and writes through a temporary file.
- `add-extension` safely unpacks a `.aix` archive into `assets/external_comps/<package>/` after
  rejecting zip-slip/unsafe entries and verifying a `components.json`/`component.json` descriptor
  and a `classes.jar`/`AndroidRuntime.jar` runtime jar; see [Extensions](#extensions-aix).

## Commands

| Command | Purpose |
| --- | --- |
| `ai2cli init <dir> --name <AppName> [--package <com.example.app>]` | Create a new project in a new/empty directory |
| `ai2cli add-screen <ScreenName> --root <project>` | Add a screen using the project's package path |
| `ai2cli add-asset <file> --root <project> [--name <targetName>] [--force]` | Add an asset safely under `assets/` (refuses overwrite without `--force`) |
| `ai2cli add-extension <file.aix> --root <project>` | Safely install an external component package |
| `ai2cli fmt <project-dir \| file.ai2> [--check]` | Format `.ai2` sources canonically; `--check` reports drift without writing |
| `ai2cli tree <project-dir \| .scm \| .ai2>` (alias `inspect`) | Print component hierarchy and top-level block summary (`--summary`, `--screen`, `--depth`, `--no-props`, `--json`) |
| `ai2cli validate <project-dir \| .scm \| .ai2>` (alias `check`) | Static checks plus dry-run YAIL generation (`--strict`, `--json`, `--quiet`) |
| `ai2cli lint <project-dir \| .scm \| .ai2> [--strict] [--json]` | Fast offline semantic checks (logic, layout, dead code) (`--quiet`) |
| `ai2cli generate-yail <target> [options]` | Generate app or REPL YAIL |
| `ai2cli describe [ComponentName] [--root <project \| .ai2>]` | List components or show exact schema/templates (`--dsl`, `--no-snippets`) |
| `ai2cli preview <project-dir \| .scm \| .ai2> [options]` | Live preview through Companion over USB or LAN |
| `ai2cli export <project-dir> [--out <file.aia>] [--no-yail]` | Package a deterministic `.aia` |
| `ai2cli import <file.aia> --out <project-dir>` | Safely unpack and validate an `.aia` |
| `ai2cli toolchain install [--variant apk \| full] [--sdk <dir>] [--from <archive.zip>] [--dir <cache>]` | Install the pinned OSS buildserver toolchain and attach an external Android SDK payload (`--aab` selects the full variant) |
| `ai2cli build <project-dir \| .aia> [--apk \| --aab]` | Release-only build via the upstream buildserver |
| `ai2cli doctor [options]` | Read-only environment readiness check |
| `ai2cli help <command>`, `ai2cli <command> --help` | Per-command help |
| `ai2cli --help`, `ai2cli --version` | Usage and pinned upstream version |

### Targets

Commands that take a `<target>` accept:

- a `.scm` file (its sibling `.bky` and `.yail` are used by default),
- a `.ai2` source file (for `validate`, `lint`, `tree`/`inspect`, `describe --root`, and
  `preview`), or
- a project directory (screens are searched under `src/`), or
- a screen name such as `Screen1` with `--root <dir>`.

Use `--screen <name>` to choose a non-main screen for a project directory.

Read-only commands (`validate`, `lint`, `tree`/`inspect`, and `describe`) compile a direct
`.ai2` target in memory (or in a temporary directory for the YAIL dry-run) and never modify the
project; project-directory `validate` and `lint` likewise compile discovered `.ai2` sources in
memory. `fmt --check` parses and formats in memory without writing. `compile` and `preview`
write the generated canonical `.scm`/`.bky` files next to the `.ai2` sources. `fmt` rewrites only
`.ai2` source files and never changes generated `.scm`/`.bky` files.

## Inspect and validate

```sh
ai2cli tree <project-dir | .scm | .ai2>
ai2cli inspect <project-dir | .scm | .ai2>
ai2cli validate <project-dir | .scm | .ai2>
ai2cli check <project-dir | .scm | .ai2>
```

`tree`/`inspect` prints each screen's component hierarchy (`$Name`, `$Type`, and identifying
properties such as `Title`, `Text`, `Hint`, `Picture`, `Source`) plus top-level `.bky` blocks
(events such as `Button1.Click`, procedures, and global variables). It is read-only.

Optional projections keep output compact without changing the default:

- `--summary` prints one compact line per screen (`Name:components/events/procedures`).
- `--screen <Name>` filters to one screen.
- `--depth <n>` limits component nesting (`0` = screen root only).
- `--no-props` omits identifying properties.
- `--json` prints a structured project/screen/component/block payload.

`validate`/`check` verifies project metadata, the `.scm` wrapper and required fields, screen
filename/name agreement, matching `.bky` files, block/mutation/component bindings, referenced
assets, and dry-run YAIL generation. It never writes `.yail` files and exits `0` on success or
`1` with per-file errors on stderr. Use `--runtime auto|linkedom|jsdom|chromium` and `--verbose`
if needed. `auto` uses `linkedom` first and falls back to `jsdom`, then headless Chromium.
`--json` emits structured results (without embedding generated YAIL), and `--quiet` suppresses
success output while keeping warnings/errors and exit codes.

When the target is a `.ai2` file, `validate` and `lint` compile that screen in memory first and
validate/lint the result without creating or changing `.scm`/`.bky` files.

## Lint

```sh
ai2cli lint <project-dir | .scm | .ai2>
ai2cli lint <project-dir | .scm | .ai2> --strict
ai2cli lint <project-dir | .scm | .ai2> --json
ai2cli lint <project-dir | .scm | .ai2> --quiet
```

`lint` is pure static analysis (no network, device, or YAIL generation) over the project's
`.scm`/`.bky` files. Run it after `validate` and fix warnings before launching `preview`.
Semantic warnings are non-blocking by default; `--strict` exits `1` on any warning (and also
applies to `validate --strict`). `--json` prints structured results with `rule`, `file`,
`screen`, and `message` fields. `--quiet` suppresses success headers while keeping diagnostics.

Rules:

- `text-coercion` — `logic_compare` (`EQ`/`NEQ`) with a `text` literal or `.Text` property getter
  operand; use `text_compare` for exact string comparison.
- `orphan-block` — top-level `.bky` blocks that are not event handlers, procedures, or global
  declarations (dead/disconnected blocks).
- `unused-symbol` — `global_declaration` or `procedures_def*` blocks never referenced by
  `lexical_variable_get`/`set` or `procedures_call*`.
- `stacked-blocks` — multiple top-level blocks missing `x`/`y` coordinates or sharing identical
  coordinates, which stack in the editor.
- `crowded-layout` — a `Form` or `VerticalArrangement` with 3+ consecutive `Button` or
  `HorizontalArrangement` children and no spacer between them.

`validate` prints lint issues as `warning: <file>: [rule] <message>` without failing unless
`--strict` is passed.

## Component schemas and authoring

```sh
ai2cli describe
ai2cli describe Form
ai2cli describe Button
ai2cli describe Clock
ai2cli describe SyntheticExt --root <project-dir>
```

`describe` lists every component and its current `$Version`, or prints one component's runtime
type, `.scm` properties with editor types/defaults, block properties, events, methods, and
copy-pasteable `.bky` mutation snippets. With `--root <project-dir>`, installed external
components from `assets/external_comps` are included and their descriptors are hydrated for
`validate`, `lint`, `tree`, and `generate-yail` as well.
`--dsl` prints `.ai2`-oriented property/event/method usage and omits `.bky` XML snippets;
`--no-snippets` keeps the metadata while suppressing only the XML templates.

## Extensions (`.aix`)

```sh
ai2cli add-extension /tmp/MyExtension.aix --root <project-dir>
ai2cli describe MyExtension --root <project-dir>
ai2cli validate <project-dir>
ai2cli lint <project-dir>
ai2cli generate-yail <project-dir>
```

`add-extension` validates the archive with the same zip-slip/symlink-safe reader used by
`import`, derives the package directory from the descriptor's fully-qualified component type
(for example `com.example.ext`), and unpacks the extension into
`assets/external_comps/com.example.ext/` (preserving `components.json`, `classes.jar`, `files/`,
and any other archive members). Malformed archives, archives with multiple extension roots,
missing descriptors, or missing runtime jars are rejected before writing.

Once installed, extension descriptors are hydrated automatically for every project-directory
command: `validate` checks extension asset properties and generates extension YAIL, `lint`
accepts extension block bindings, `tree` lists installed extensions, `describe <Component>
--root <project>` prints the extension schema/snippets, and `generate-yail` emits the extension's
fully-qualified runtime type. `export`/`import` preserve `assets/external_comps/**` verbatim.
`preview` uploads `assets/external_comps/**` to the Companion before pushing the form and asks the
Companion to load the extension packages via `/_extensions` before the first `/_newblocks` push.

See [`docs/AUTHORING_GUIDE.md`](https://github.com/jcat-github/ai2cli/blob/main/docs/AUTHORING_GUIDE.md) for the exact `.scm` wrapper,
`YaVersion`/UUID/component rules, `.bky` XML and mutation schemas, property encoding, color
formatting, and verified complete templates.

## Generate YAIL

```sh
ai2cli generate-yail <target>
ai2cli generate-yail <project-dir> --repl --out /tmp/Screen1.repl.yail
ai2cli generate-yail path/to/Screen1.scm --package com.example.app.Screen1
ai2cli generate-yail Screen1 --root <project-dir> --bky path/to/Screen1.bky
```

Flags: `--screen <name>`, `--root <dir>`, `--bky <path>`, `--package <name>`, `--out <path>`,
`--repl`, `--runtime auto|linkedom|jsdom|chromium`, `--verbose`.

The package/qualified form name comes from `youngandroidproject/project.properties` (`main=...`)
unless `--package` is passed. Without `--out`, generated YAIL is written next to the `.scm` file.

## Preview on Android

`ai2cli preview <target>` validates the project and generates `--repl` YAIL before serving.
Invalid `.scm`/`.bky` files fail immediately without opening a port. A `.ai2` target is compiled
once before serving, then recompiled automatically on later edits.

```sh
ai2cli preview <project-dir> --usb
ai2cli preview <project-dir> --lan
ai2cli preview src/com/example/app/Screen1.ai2 --lan
```

Preview options:

- `--port <n>` — bridge HTTP port (default `8000`)
- `--lan` — bind all interfaces and require the session code off-loopback
- `--code <code>` — session code for `--lan` (default: random six letters)
- `--usb` — configure `adb reverse`/`forward` and launch Companion direct mode
- `--device <serial>` — select an ADB device when multiple are connected
- `--adb <path>` — adb executable (default `adb` or `AI2CLI_ADB`)
- `--companion-url <u>` — push to a specific Companion HTTPD (default `127.0.0.1:8001`)
- `--screen <ScreenName>` — starting screen (default: the main screen from
  `youngandroidproject/project.properties`, e.g. `Screen1`)
- `--no-watch` — disable file watching/live reload
- `--no-push` — serve without pushing to a Companion
- `--runtime auto|linkedom|jsdom|chromium`

### USB workflow

```sh
ai2cli preview <project-dir> --usb
```

`--usb` checks `adb` and one authorized device (or uses `--device`), maps the bridge port with
`adb reverse`, maps TCP `8001` with `adb forward`, launches Companion in direct mode, transfers
project assets, pushes REPL YAIL, and polls the Companion for runtime logs/errors. On Ctrl+C the
reverse/forward mappings are removed.

Manual equivalent:

```sh
adb reverse tcp:8000 tcp:8000
adb forward tcp:8001 tcp:8001
adb shell am start -a android.intent.action.VIEW \
  -n edu.mit.appinventor.aicompanion3/.Screen1 --ez rundirect true
```

### LAN workflow

`--lan` binds `0.0.0.0`, prints a six-letter session code (or uses `--code`), and accepts Companion
rendezvous registrations. In Companion:

1. Set **Settings → Set Rendezvous Server** to `<host-ip>:<port>`.
2. Enable **Use Legacy Connection** (the bridge does not implement WebRTC).
3. Enter the session code or scan the printed QR payload `<host-ip>:<port>;<code>`.

Non-loopback bridge requests require the session code (`?code=<code>` or header
`x-ai2cli-code`). The bridge watches `.ai2`, `.scm`, `.bky`, and `assets/`. Editing any `.ai2`
file under the source tree recompiles the affected project through the normal compile pipeline,
then rebuilds and pushes the active screen once. Generated `.scm`/`.bky` writes from that compile
are coalesced and are not treated as new user edits, so there is no watcher loop. Valid edits
live-reload; invalid edits keep the last good YAIL and record `generationError` until the next
valid edit.

Generated `.scm`/`.bky` files remain canonical and are owned by `compile`/`preview`; edit `.ai2`
files instead of hand-editing their generated outputs while preview is running. Direct `.scm`
and `.bky` edits still work for projects without `.ai2` sources.

### Multi-screen preview

`preview <project-dir>` starts on the project's main screen from
`youngandroidproject/project.properties` unless `--screen <ScreenName>` is passed. All
`src/**/*.ai2`, `.scm`, and `.bky` files are watched, so edits to any screen are picked up without
restarting the bridge.

Switch the active screen with the local bridge endpoint:

```sh
curl -s -X POST http://127.0.0.1:8000/preview/screen \
  -H 'Content-Type: application/json' \
  -d '{"screen":"Screen2"}'
```

The bridge regenerates `--repl` YAIL for that screen with its own package/form name, pushes
`(clear-current-form)` plus the new YAIL to the connected Companion (sending any newly changed
assets and loading extension packages first if needed), and updates `screen`/`formName`/
`packageName`/`screens` in `GET /preview/state`. Invalid screen names return `400` and unknown
screens return `404`.

`GET /preview/state` keeps its full shape by default. Use `?compact=1` for
`screen`, `revision`, `companion.connected`, `companion.lastError`, `companion.pollHealthy`,
`companion.lastPollAt`, `companion.lastPollError`, `companion.lastEventAt`, `lastPush`, and
`generationError` without asset/watcher/server payloads, or `?fields=screen,revision,...` to
select dot-path fields. The same projections work on `/preview/poll` and `/preview/events`
(where `stateSeq` is included so polling/SSE remains usable).

`companion.pollHealthy`, `companion.lastPollAt`, `companion.lastPollError`, and
`companion.lastEventAt` report `/_values` long-poll health separately from `companion.connected`
(which remains push/session reachability). A slow or dead poll endpoint turns `pollHealthy`
false with a `lastPollError` and recovers when the next poll succeeds, without adding default
log noise. Stopping the bridge aborts an in-flight `/_values` request so shutdown does not wait
for the full 15-second poll timeout.

If the Companion re-registers for WebRTC while a legacy target is connected, the bridge stops
polling that target, marks it disconnected with a "WebRTC selected; Legacy required" reason, and
pauses pushes until a legacy registration or bridge restart. Sequence-mismatch recovery resets
only the sequence and macro preamble, so unchanged assets are not re-uploaded.

Companion `/_values` return values `pushScreen` (with `screen`) and `popScreen` are also
monitored: the bridge follows the screen stack, switches the active screen, and pushes that
screen's YAIL so multi-screen navigation runs without restarting the bridge. Companion
`/_getversion` and `/_extensions` responses are reported in the bridge state/logs as well.

For an opt-in, offline verification harness and the USB direct / LAN Legacy smoke
checklists (including expected logs and `companion.pollHealthy` / `companion.connected`
state), run:

```sh
node scripts/verify-preview-companion.js
```

The harness defaults to a protocol-faithful mock Companion (HMAC/seq checks, blocking
`/_values`, bounded session pool) and has an explicit `--real` / `--companion-url` mode for
a device you configured. It is not part of default tests/CI.

See [`docs/COMPANION_PROTOCOL.md`](https://github.com/jcat-github/ai2cli/blob/main/docs/COMPANION_PROTOCOL.md) for protocol details and
[the smoke checklists](https://github.com/jcat-github/ai2cli/blob/main/docs/COMPANION_PROTOCOL.md#7-smoke-checklists-and-opt-in-harness).

## Import and export `.aia`

```sh
ai2cli export <project-dir> --out /tmp/MyApp.aia
ai2cli export <project-dir> --out /tmp/MyApp-no-yail.aia --no-yail
ai2cli import /tmp/MyApp.aia --out /tmp/MyApp-imported
```

`export` validates first, generates fresh app-mode YAIL for every screen in memory, and writes a
deterministic `.aia` (fixed timestamps, sorted POSIX paths). `--no-yail` omits `.yail`; stale
on-disk `.yail` files are ignored. `--out` defaults to `<project-dir>.aia`.

`import` requires a new or empty output directory, rejects zip-slip/absolute/drive/backslash paths,
symlinks, unsafe/malformed archives, and missing required project files, then validates the
imported project.

## Release builds

Builds are **release-only**. Routine development should use `validate` and `preview` without
building an APK for every change.

### One-time toolchain install

Release builds need Node.js 18+ and a JDK (17 tested). Git and Apache Ant are **not** required
for installed toolchains.

```sh
ai2cli toolchain install --sdk /path/to/android-sdk
```

`toolchain install` downloads the pinned OSS buildserver archive (verified against
`scripts/toolchain-release.json`), validates its manifest, and atomically extracts it into the
user cache (`~/.cache/ai2cli` on Linux, `~/Library/Caches/ai2cli` on macOS,
`%LOCALAPPDATA%\ai2cli\cache` on Windows). If `scripts/toolchain-release.json` has no published
entry for your platform yet, the command fails with an actionable message; install offline with
`--from` using a release archive or one built by a maintainer with
`scripts/package-toolchain.js`. The default variant is `apk` (APK-only) when an `apk` archive
is published for your platform; `--aab` or `--variant full` installs the full APK+AAB variant.

The `Toolchain release` GitHub Actions workflow (`.github/workflows/toolchain-release.yml`,
`workflow_dispatch`) packages and verifies the OSS archives, uploads them to a GitHub Release
under `release_tag` (default `toolchain-latest`), and commits the matching
`archives.<variant>.<platform>` URLs and SHA-256 checksums to `scripts/toolchain-release.json`.
Pull that metadata commit, then a plain `ai2cli toolchain install --sdk <dir>` downloads and
installs the published archive automatically for your platform.

Offline install from a pre-downloaded archive (the archive's own variant is used unless
`--variant` is given):

```sh
ai2cli toolchain install --from ai2cli-toolchain-apk-linux-x64.zip --sdk /path/to/payload
ai2cli toolchain install --from ai2cli-toolchain-full-linux-x64.zip --aab --sdk /path/to/payload
```

**Variants and supported hosts.** Supported host platforms for the `apk` variant are
`linux-x64`, `darwin-x64`, `darwin-arm64`, and `win32-x64`; unsupported hosts stay on the
`full` variant (packaging rejects an unsupported `apk` host with an actionable message, and
install falls back to a published `full` archive when no `apk` archive exists for the
platform). The `apk` variant's external SDK payload keeps only `files/android.jar`,
`tools/d8.jar`, `tools/apksigner.jar`, `tools/org.apache.http.legacy.jar`, and the host
`tools/<host>/` aapt/aapt2/zipalign binaries plus native libraries; it drops `bundletool.jar`,
legacy `dx.jar`, and non-host platform tools. The `full` variant keeps the complete SDK
payload and is required for `--aab`. Manifest capabilities are authoritative: `apk` declares
`["apk"]`, `full` declares `["apk", "aab"]`; `--aab` against an `apk`-only install fails
before starting Java with `ai2cli toolchain install --aab` / `--variant full`. Measured on
linux-x64 against the pinned commit: OSS archive 40,791,774 bytes (`apk`) / 40,791,601 bytes
(`full`), unpacked toolchain 42,188,884 / 42,188,307 bytes (62 files, 20 `run/lib` jars);
external SDK payload 59,532,160 bytes / 8 files (`apk`) and 108,204,211 bytes / 17 files
(`full`), so toolchain plus copied SDK payload is about 101.7 MB (`apk`) or 150.4 MB (`full`)
before the DEX cache. Archive byte counts vary slightly between packaging runs.

ai2cli does **not** redistribute Android SDK binaries. The SDK payload must come from one of:

- an existing local Android SDK root (`--sdk <dir>`, or `ANDROID_HOME`/`ANDROID_SDK_ROOT`),
- a prepared payload directory/zip containing `files/android.jar` and `tools/**`,
- Google's official SDK repository after accepting the Android SDK License:
  `ai2cli toolchain install --accept-android-sdk-license` (runs `sdkmanager`; a stock SDK does
  not include `bundletool.jar`, which only the `full` variant requires).

When `toolchain install` needs SDK components and no `--sdk`/`ANDROID_HOME` is available, an
interactive terminal shows the Android SDK License notice and asks
`Accept Android SDK License? [y/N]` (default **No**). Only an explicit `y` runs `sdkmanager`
and downloads from Google's official repository. Use `--accept-android-sdk-license` for
non-interactive/CI installs; without it (or `--sdk`), a non-TTY install fails with the
actionable SDK message. ai2cli never bundles or mirrors SDK binaries.

The installer records the SDK source and verified checksums in the user cache. After install,
the build invocation is fully offline; do not commit the toolchain, SDK payload, or keystores.

Maintainers can still reproduce the toolchain from source with
`scripts/provision-buildserver.sh` (requires git + Ant) and package an OSS archive with
`scripts/package-toolchain.js`. Existing `.toolchain/buildserver` source-provisioned installs
remain a legacy fallback.

### Staying offline: export + hosted/CI fallback

If no JDK is available (or you only need a shipped artifact), use `ai2cli export` to produce a
`.aia` and build it with a hosted or CI service that has the App Inventor toolchain:

```sh
ai2cli export <project-dir> --out /tmp/MyApp.aia
# upload /tmp/MyApp.aia to the hosted/CI build path and download the artifact
```

`build` never accesses the network and never falls back to a hosted service; it fails with an
actionable message instead.

### Build

```sh
ai2cli build <project-dir | .aia> --apk --out /tmp/MyApp.apk
ai2cli build <project-dir | .aia> --aab --out /tmp/MyApp.aab
```

- Project-directory input is validated first, then exported to a temporary `.aia` with fresh
  app-mode YAIL. A prepacked `.aia` input must already contain `.yail`.
- Output defaults to `./<ProjectName>.apk` or `./<ProjectName>.aab`.
- Flags: `--apk` (default) or `--aab` (mutually exclusive), `--out <file>`, `--dex-cache <dir>`,
  `--keystore <file>`, `--toolchain <dir>`, `--user-name <name>`, plus validation runtime flags.
- Toolchain resolution: explicit `--toolchain`/`AI2CLI_TOOLCHAIN` → user-cache install → legacy
  `<repo>/.toolchain/buildserver`. `--aab` fails before starting Java when the installed variant
  lacks the `aab` capability, with the install command to fix it.
- The `apk` variant is sufficient for `--apk`; `--aab` needs the `full` variant
  (`ai2cli toolchain install --aab` or `--variant full`).
- DEX cache: defaults to `<user-cache>/dex/<toolchain-fingerprint>` (see below), is created
  lazily on the first build, and can be overridden with `--dex-cache <dir>` or
  `AI2CLI_DEX_CACHE`.
- `--keystore <file>` injects the keystore as `android.keystore` into the temporary `.aia`
  (upstream alias `AndroidKey`; password `android`). Do not commit keystores.
- Temporary input/output/work directories are cleaned up. AAB uses the pinned `bundletool.jar`.
  The OSS toolchain omits 21 `run/lib` JARs proven unused by the CLI APK/AAB build paths
  (buildserver HTTP-server, iOS, and mail stacks); their source hashes are recorded in the
  archive manifest's `excludedJars`.

### DEX cache lifecycle

Warm rebuilds reuse a persistent DEX cache stored under the same user cache root as the
toolchain:

```
~/.cache/ai2cli/dex/<toolchain-fingerprint>/            # Linux (or $XDG_CACHE_HOME/ai2cli)
~/Library/Caches/ai2cli/dex/<toolchain-fingerprint>/    # macOS
%LOCALAPPDATA%\ai2cli\cache\dex\<toolchain-fingerprint>\ # Windows
```

The fingerprint is a stable hash of the toolchain identity: upstream commit, variant, platform,
the buildserver and bundled file checksums, and the required Android SDK payload checksums.
Legacy/source-provisioned `.toolchain/buildserver` toolchains without a manifest are keyed by the
pinned upstream commit plus the actual `BuildServer.jar` content. A buildserver, tool, or SDK
payload upgrade therefore lands in a new cache directory instead of reusing stale entries.

- The cache is safe to delete at any time; the next build recreates it and repopulates it.
- No cleanup command is needed. To remove it, delete the `dex/` directory (or just the
  fingerprint subdirectory for a specific toolchain).
- To opt out for one build and force a cold rebuild, pass a fresh directory:
  `ai2cli build <project> --dex-cache /tmp/ai2cli-dex-fresh`. `--dex-cache` and
  `AI2CLI_DEX_CACHE` are used as exact overrides and are not scoped by the toolchain
  fingerprint; managing their contents is up to the caller.
- The cache is content-addressed by the upstream buildserver; no project source, keystore, or
  signing material is stored in it.

## Diagnostics

```sh
ai2cli doctor
ai2cli doctor --adb <path> --toolchain <dir> --java <path> --ant <path>
```

Core checks: Node.js 18+, vendored Blockly runtime files, `simple_components.json`,
`simple_components_build_info.json`, and `YaVersion` metadata. Optional checks: `adb` devices and
installed MIT AI2 Companion version, JDK availability, and the resolved buildserver toolchain
(path, source, variant, capabilities, SDK payload). Ant is reported for source provisioning only
(`scripts/provision-buildserver.sh`), not for installed toolchains.
When `JAVA_HOME`/`ANT_HOME` and `PATH` do not expose Java/Ant, `doctor` and `build --apk` also
check standard Linux JDK/Ant install locations. `doctor` is read-only and never connects to the
network or performs UI automation.

## Environment variables

| Variable | Purpose |
| --- | --- |
| `AI2CLI_CHROME` | Chrome/Chromium executable for the optional Chromium fallback runtime |
| `AI2CLI_TOOLCHAIN` | Staged buildserver toolchain directory |
| `AI2CLI_JAVA` | Java executable for the buildserver (else `JAVA_HOME`/PATH/auto-detected JDK) |
| `AI2CLI_ANT` | Ant executable for doctor/provisioning (else `ANT_HOME`/PATH/auto-detected Ant) |
| `AI2CLI_DEX_CACHE` | Exact dex cache directory override (default: `<user-cache>/dex/<toolchain-fingerprint>`) |
| `AI2CLI_SDK_CLASSPATH` | Explicit external Android SDK payload directory for split toolchains |
| `AI2CLI_ADB` | adb executable for preview `--usb` and doctor |

## Supported features and limits

Supported: multi-screen validation and preview switching, offline semantic linting, headless app/REPL YAIL generation, component schema lookup,
scaffolding/inspection, deterministic `.aia` export and safe import, USB direct-mode Companion
preview, opt-in LAN rendezvous preview with session-code gating, `.aix` extension installation
with descriptor hydration and Companion loading, and live reload.

Current limits:

- No emulator/device UI automation, install, or screenshot wrapper; device verification remains a
  separate ADB/release step.
- No WebRTC Companion mode; LAN/QR flow requires **Use Legacy Connection**.
- No live browser preview runtime; desktop generation uses linkedom with jsdom/Chromium fallbacks.
- `.scm` files are read-only input for validation/generation; version upgrades happen in memory
  during Blockly loading, not written back to disk.
- Build exposes `--apk`/`--aab`, `--dex-cache`, `--keystore`, `--toolchain`, and `--user-name`,
  but not upstream flags such as `--enable-r8`, `--extensions`, or `--isForCompanion`. Custom
  release/Play signing is limited to keystore injection.

## Documentation

- [`docs/AUTHORING_GUIDE.md`](https://github.com/jcat-github/ai2cli/blob/main/docs/AUTHORING_GUIDE.md) — `.scm`/`.bky` formats, mutation schemas,
  and verified templates for authors and AI agents.
- [`docs/COMPANION_PROTOCOL.md`](https://github.com/jcat-github/ai2cli/blob/main/docs/COMPANION_PROTOCOL.md) — pinned Companion/REPL protocol and
  bridge details.
- [`SKILL.md`](https://github.com/jcat-github/ai2cli/blob/main/SKILL.md) — reusable agent workflow for local-file App Inventor work.
- [`THIRD_PARTY_NOTICES.md`](https://github.com/jcat-github/ai2cli/blob/main/THIRD_PARTY_NOTICES.md) — upstream App Inventor and Android tool
  notices.

## License

`ai2cli` is Apache-2.0 (see [`LICENSE`](https://github.com/jcat-github/ai2cli/blob/main/LICENSE)). Vendored upstream App Inventor/Blockly sources
are Apache-2.0 (see [`vendor/appinventor/LICENSE`](https://github.com/jcat-github/ai2cli/blob/main/vendor/appinventor/LICENSE) and
[`vendor/UPSTREAM.md`](https://github.com/jcat-github/ai2cli/blob/main/vendor/UPSTREAM.md)). The MIT AI2 Companion APK, MIT branding, and the
non-public Test-in-Web runtime are not redistributed by this package.

[![](https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white)](https://github.com/deepseek-ai/deepseek-harness)
