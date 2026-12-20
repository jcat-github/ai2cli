---
name: ai2cli
description: Local-file MIT App Inventor workflow with the ai2cli CLI. Use when creating, inspecting, diagnosing, editing, validating, linting, live-previewing, exporting, importing, or release-building App Inventor projects (.scm, .bky, .aia) with ai2cli, including scaffolding projects/screens/assets, fixing validation/YAIL errors and semantic lint warnings, testing on an Android Companion over USB or LAN, and producing offline release APK/AAB artifacts.
---

# ai2cli — local-file App Inventor workflow

Run commands from the `ai2cli` repository root. The CLI entry point is `node bin/ai2cli.js`
(installed as `ai2cli`). Use `docs/AUTHORING_GUIDE.md` for exact `.scm`/`.bky` schemas and
templates, and `docs/COMPANION_PROTOCOL.md` for Companion/REPL protocol details.

## Core Workflow Loop

Follow this sequence for every app change. Builds are release-only; routine iteration stops at
preview/validation/lint.

### 1. Scaffold or inspect the project

Start a new project with `init` (new/empty directory only):

```sh
node bin/ai2cli.js init <new-project-dir> --name <AppName> [--package <com.example.app>]
```

- `--name` accepts letters/digits/spaces/underscores/hyphens starting with a letter; `--package`
  must be a valid Java package identifier with no Java keywords, and defaults to
  `com.example.<sanitized-name>`.
- `init` writes `youngandroidproject/project.properties`,
  `src/<package-path>/Screen1.scm` + `Screen1.bky`, and `assets/`, deriving `YaVersion` and the
  Form `$Version` from vendored upstream metadata, then runs `validate`.
- Add screens and assets with:

  ```sh
  node bin/ai2cli.js add-screen SettingsScreen --root <project-dir>
  node bin/ai2cli.js add-asset ./logo.png --root <project-dir> [--name logo.png]
  ```

  Screen names use letters/digits/underscores starting with a letter and must not already exist;
  assets must be regular files copied under the project's `assets/` directory with a safe
  `aapt2`-compatible filename (no spaces, path separators, `..`, or leading dots).
- Inspect a project or one screen quickly without reading raw JSON/XML:

  ```sh
  node bin/ai2cli.js tree <project-dir | path/to/Screen1.scm>
  node bin/ai2cli.js inspect <project-dir | path/to/Screen1.scm>
  ```

  `tree` prints each screen's component hierarchy (`$Name`, `$Type`, and identifying properties
  such as `Title`/`Text`) plus top-level `.bky` block summaries (events like `Button1.Click`,
  procedures, global variables). It is read-only.
- Check the environment (Node, vendored metadata, optional `adb`/Companion, JDK/Ant, and
  `.toolchain/buildserver`) with:

  ```sh
  node bin/ai2cli.js doctor
  node bin/ai2cli.js doctor --adb <path> --toolchain <dir> --java <path> --ant <path>
  ```

  Core Node/vendor checks determine the exit code; optional `adb`/JDK/Ant/buildserver items are
  labeled `READY` or `MISSING`. `doctor` is read-only and never runs device UI automation.

Standard layout:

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

`youngandroidproject/project.properties` needs at least:

```properties
main=com.example.app.Screen1
name=my-app
source=../src
assets=../assets
build=../build
```

- `main` is the qualified main form name; the `.scm` filename stem and `$Name` must match its
  screen (`Screen1.scm` ↔ `Screen1`).
- Assets referenced by component properties are relative paths under `assets/`.
- To start from an `.aia`, unpack into a new/empty directory and validate it in one step:

  ```sh
  node bin/ai2cli.js import <file.aia> --out <new-project-dir>
  ```

  Import refuses non-empty output directories and rejects zip-slip/absolute/drive/backslash paths,
  symlinks, unsafe or malformed archives, and missing required project files.
- Inspect existing `project.properties`, `src/**/*.scm`, `src/**/*.bky`, and `assets/` before
  editing. Do not modify `examples/sample-project` when testing; copy it to a temp location.

### 2. Look up exact schemas before writing `.scm` or `.bky`

```sh
node bin/ai2cli.js describe
node bin/ai2cli.js describe Form
node bin/ai2cli.js describe Button
node bin/ai2cli.js describe Clock
```

Use the names, `$Version` numbers, properties, events, methods, and mutation snippets printed by
`describe` (or read `docs/AUTHORING_GUIDE.md` for complete verified templates). Never guess
component versions or copy stale `$Version` values from older fixtures.

### 3. Validate after every edit

```sh
node bin/ai2cli.js validate <project-dir>
node bin/ai2cli.js lint <project-dir>
# alias:
node bin/ai2cli.js check <project-dir>
```

- `validate` checks project metadata, every screen's `.scm` wrapper/version/component invariants,
  matching `.bky` files and block/mutation/component bindings, referenced assets, and dry-run
  YAIL generation. It also prints semantic `lint` warnings. It writes no files to disk.
- Exit code `0` means validation passed; exit code `1` means errors were reported on stderr.
  Read the per-file errors and fix them before continuing. Semantic lint warnings are printed as
  `warning: <file>: [rule] <message>` and do not fail by default; pass `--strict` to make
  warnings exit `1` (also works for `validate --strict`).
- `lint` runs only the fast, offline static analysis (no YAIL generation, network, or device) and
  accepts `--strict` (exit `1` on warnings) and `--json` (structured `warnings`/`errors`).
  Fix semantic warnings before launching `preview`:
  - `text-coercion`: `logic_compare` (`EQ`/`NEQ`) with a `text` literal or `.Text` property getter
    operand; use `text_compare` for exact string comparison.
  - `orphan-block`: top-level blocks that are not component events, procedures, or global
    declarations; connect or remove dead blocks.
  - `unused-symbol`: globals/procedures never referenced by `lexical_variable_get`/`set` or
    `procedures_call*`; remove or wire them up.
  - `stacked-blocks`: multiple top-level blocks missing `x`/`y` or sharing identical coordinates;
    give each a distinct editor position.
  - `crowded-layout`: `Form` or `VerticalArrangement` with 3+ consecutive `Button`/
    `HorizontalArrangement` children and no spacer; insert spacer rows (for example an empty
    `Label` with `Height="8"`).
- To inspect generated YAIL (this does write `.yail`):

  ```sh
  node bin/ai2cli.js generate-yail <project-dir>
  node bin/ai2cli.js generate-yail <project-dir> --repl --out /tmp/Screen1.repl.yail
  node bin/ai2cli.js generate-yail path/to/Screen1.scm --package com.example.app.Screen1
  node bin/ai2cli.js generate-yail Screen1 --root <project-dir> --bky path/to/Screen1.bky
  ```

  Useful flags: `--screen <name>`, `--root <dir>`, `--bky <path>`, `--package <name>`,
  `--out <path>`, `--repl`, `--runtime auto|linkedom|jsdom|chromium`, `--verbose`.

### 4. Live-preview and test on an Android Companion device

`preview` first validates and generates `--repl` YAIL; an invalid project fails immediately
without opening a port. It serves a local bridge, pushes project assets and YAIL to a real Android
device running MIT AI2 Companion, watches `.scm`/`.bky`/`assets/` for live reload, and polls the
Companion for runtime logs/errors.

USB direct mode (recommended when a phone/emulator with USB debugging and Companion is attached):

```sh
node bin/ai2cli.js preview <project-dir> --usb --port 8000 > /tmp/ai2cli-preview.log 2>&1 &
```

- Start this as a background process and do not wait for its output; see “Preview is a
  long-running server” below before starting it.
- Requires `adb` and one authorized device (MIT AI2 Companion installed as
  `edu.mit.appinventor.aicompanion3`). Use `--device <serial>` when multiple devices are attached,
  or `--adb <path>` if `adb` is not on PATH.
- `--usb` runs `adb reverse tcp:<bridgePort> tcp:<bridgePort>`, `adb forward tcp:8001 tcp:8001`,
  and launches the Companion activity `edu.mit.appinventor.aicompanion3/.Screen1` with the
  `rundirect true` intent extra (see `README.md` for the exact `am start` invocation).
- Direct mode uses HMAC key `emulator`, needs no session code, and `GET /_getversion` resets the
  phone sequence counter and clears the current form. The bridge removes its `adb reverse`/
  `adb forward` mappings on exit.
- Manual equivalent if you do not use `--usb`:

  ```sh
  adb -s <serial> reverse tcp:8000 tcp:8000
  adb -s <serial> forward tcp:8001 tcp:8001
  ```

  Then launch the Companion activity with the `rundirect true` intent extra (the exact
  `am start` command is in `README.md`).

LAN / rendezvous mode:

```sh
node bin/ai2cli.js preview <project-dir> --lan --code ABCDEF --port 8000 > /tmp/ai2cli-preview-lan.log 2>&1 &
```

- Start this in the background and poll `/preview/state`; do not wait for the preview job output.
- `--lan` binds all interfaces and prints the session code (or uses `--code <code>`, default is a
  random six-letter code).
- In Companion, set **Settings → Set Rendezvous Server** to `<host-ip>:<port>` and enable
  **Use Legacy Connection**. Enter the six-letter code or scan the printed QR payload
  `<host-ip>:<port>;<code>`.
- The bridge does not implement WebRTC. Legacy mode uses the raw session code as the Companion
  HTTPD HMAC key and `SHA1(code)` as the rendezvous lookup key.
- Non-loopback bridge requests require the session code (`?code=<code>` or header
  `x-ai2cli-code`). Loopback-only operation is the default without `--lan`/`--usb`.

Other preview flags: `--port <n>` (default 8000), `--no-watch` (disable live reload),
`--no-push` (serve without pushing to a Companion), `--companion-url <u>` (default
`127.0.0.1:8001`), `--runtime <mode>`, and `--verbose`.

**Preview is a long-running server — do not wait for its job output**

`ai2cli preview` serves until it is stopped; it does not exit after startup. Launch it as a
background job/process (via the host's background-job or terminal mechanism, redirecting
stdout/stderr to a log file so the launching shell returns), then continue with other work.
**Never call job-output/wait/poll-for-completion on the preview job and never block waiting for
its stdout** — that waits forever and stalls the agent. Use a concrete port so the URL is known
without reading the process output (the default is 8000):

```sh
node bin/ai2cli.js preview <project-dir> --usb --port 8000 > /tmp/ai2cli-preview.log 2>&1 &
```

Check readiness by polling the HTTP endpoint with a bounded retry loop instead:

```sh
curl -sf http://127.0.0.1:8000/preview/state
```

Only inspect `/tmp/ai2cli-preview.log` if the state endpoint does not come up. When finished,
stop the background process cleanly (and let `--usb` cleanup run) rather than waiting for it to
exit on its own.

Live reload and verification:

- After a valid edit, the bridge increments its revision, re-uploads changed assets, and pushes
  the full REPL form (starting with `(clear-current-form)`) to the Companion.
- The bridge keeps the initialized Blockly/YAIL runtime warm across watch reloads and calls
  `workspace.clear()` between runs, so saving files does not re-evaluate `blockly-all.js`.
- Check the bridge state and latest YAIL with `GET http://127.0.0.1:<port>/preview/state`
  (alias `/preview/status`) and `GET http://127.0.0.1:<port>/preview/yail`. On a validation
  failure the bridge keeps the last good YAIL/revision, records `generationError` in
  `/preview/state`, and does not push; the next valid edit recovers automatically.
- Do not assume a change succeeded just because the file was saved or the bridge is running.
  Check Companion return values from `/_newblocks` and `/_values`: `{type:"return", status:"BAD",
  value:...}` indicates a Scheme/runtime error, `{type:"error", ...}` a fatal/alert error,
  `{type:"log", ...}` runtime log lines, and non-`OK` `/_newblocks` responses report security or
  sequence errors (for example `Invalid MAC` or `Invalid Seq`).
- When USB-connected, you can also inspect the device UI/screenshot manually (these are `adb`
  commands, not ai2cli flags):

  ```sh
  adb -s <serial> exec-out screencap -p > /tmp/ai2cli-screen.png
  adb -s <serial> shell uiautomator dump /sdcard/window.xml
  adb -s <serial> pull /sdcard/window.xml /tmp/ai2cli-window.xml
  ```

### 5. Package or release-build only when needed

Export/import archives for sharing or buildserver input:

```sh
node bin/ai2cli.js export <project-dir> --out <file.aia>
node bin/ai2cli.js import <file.aia> --out <new-project-dir>
```

- `export` validates first and packages a deterministic `.aia` containing
  `youngandroidproject/project.properties`, `src/**/*.scm`, `src/**/*.bky`, fresh app-mode
  (`forRepl=false`) `.yail` for every screen, and `assets/**`. Stale on-disk `.yail` is ignored;
  project files are not modified. `--no-yail` omits `.yail`; `--aia` is explicit format; default
  output is `<project-dir>.aia`.
- Release-only APK/AAB build (never part of the routine edit/preview loop):

  ```sh
  bash scripts/provision-buildserver.sh
  node bin/ai2cli.js build <project-dir | .aia> --apk --out <file.apk>
  node bin/ai2cli.js build <project-dir | .aia> --aab --out <file.aab>
  ```

  - Provisioning is one-time and needs `git`, a JDK (17 tested), Apache Ant 1.10+, and network. It
    stages the pinned upstream buildserver into ignored `.toolchain/buildserver/` (JARs, Android
    tools, license notices, `manifest.json`). The build itself is offline.
  - For a project directory, `build` validates and exports a temporary deterministic `.aia` with
    fresh app-mode `.yail`. A prepacked `.aia` must contain `youngandroidproject/project.properties`
    (`name`, `main`) and `.yail` under `src/`; an `.aia` without `.yail` is rejected (create one
    with `export`).
  - `--apk` (default) and `--aab` are mutually exclusive. Default output is
    `./<ProjectName>.apk` or `./<ProjectName>.aab` from `project.properties` `name`. Other build
    flags: `--dex-cache <dir>` (default `.toolchain/dex-cache` for warm rebuilds), `--keystore
    <file>` (injected as `android.keystore` into the temporary `.aia`; upstream alias `AndroidKey`,
    password `android`), `--toolchain <dir>` (or `AI2CLI_TOOLCHAIN`), and `--user-name <name>`.
    `AI2CLI_JAVA` and `AI2CLI_DEX_CACHE` are also supported.
  - `src/build.js` invokes the upstream buildserver `Main` offline with the project `.aia`, user
    name, output directory, APK/AAB format, and dex cache; temporary input/output directories and
    any generated ephemeral debug keystore are always deleted. Never commit keystores or secrets.
  - The buildserver is a full pipeline: measured times on the sample project were about 106 s for
    a cold APK and about 19 s for a warm APK (and about 22 s for a warm AAB). Keep builds for
    release/final verification, not per-change iterations.

## Critical Rules & Gotchas

### `.scm` format

- `.scm` is **not plain JSON**. It must be wrapped by the exact markers `#|\n$JSON\n` before the
  JSON object and `\n|#` after it:

  ```scm
  #|
  $JSON
  {
    "YaVersion": "240",
    "Source": "Form",
    "Properties": {
      "$Name": "Screen1",
      "$Type": "Form",
      "$Version": "32",
      "Uuid": "0",
      "Title": "Screen1"
    }
  }
  |#
  ```

  The parser normalizes CRLF and uses the last wrapper markers; for new files use `\n` line
  endings and exactly one wrapper.
- Required/important invariants: top-level `YaVersion`, `Source` (recommended, normally `"Form"`),
  and `Properties`; `Properties.$Name` must equal the `.scm` filename stem; `$Type` must be
  `"Form"`; `$Version` must be the current version from `node bin/ai2cli.js describe Form`.
  `YaVersion` and `$Version` are derived from vendored upstream metadata (never hardcode or copy
  stale values); scaffolded forms use a unique signed 32-bit `Uuid`, while older fixtures often
  use `"0"`.
- Each component object needs unique `$Name`, exact `$Type`, `$Version` from `describe <Component>`,
  and a unique signed 32-bit integer string `Uuid` (for example `"1000000001"`). Nested layout
  components hold children in nested `$Components` arrays.
- Property values in `.scm` are JSON strings even for non-string types: booleans `"True"`/
  `"False"`, integers/floats decimal strings, colors `&HAARRGGBB`, assets relative paths under
  `assets/`, and component references as instance names. Use the `editorType`/defaults printed by
  `describe`.
- `YaVersion` is the aggregate project/blocks version, not a component `$Version`. Version
  upgrades happen in memory while blocks load; `.scm` files are not rewritten by `validate`.

### `.bky` format and block mutations

- Use the current Blockly XML namespace at the root:

  ```xml
  <xml xmlns="https://developers.google.com/blockly/xml">
  ```

  Older vendored fixtures may use `xmlns="http://www.w3.org/1999/xhtml"` or bare `<xml>`. The
  actual Blockly namespace is **`https://developers.google.com/blockly/xml`**. `ai2cli init` scaffolding
  emits an empty workspace as `<xml xmlns="https://google.com"></xml>`; that namespace is
  tolerated by validation/YAIL generation but is not the Blockly namespace—use the current
  namespace when authoring real blocks.
- Every `<block>` needs a unique `id` within the `.bky` file. Use `<field name="...">` in new
  files (`<title>` exists only in older fixtures). Top-level `x`/`y` layout coordinates do not
  affect validation.
- Component blocks bind through `<mutation>` attributes:
  - `component_event`: `component_type`, `is_generic="false"`, `instance_name`, `event_name`;
    selector field `COMPONENT_SELECTOR`; event body in `<statement name="DO">`. Optional
    `vertical_parameters="true"` and `param_name0`, ... only for custom parameter labels.
  - `component_method`: `component_type`, `is_generic`, `instance_name`, `method_name`; arguments
    are `<value name="ARG0">`, `ARG1`, ... in parameter order. Methods with a return type are value
    blocks; methods without one are statement blocks. For Clock `Add*` methods, the runtime also
    recognizes `timeUnit`; prefer the exact method names from `describe Clock`.
  - `component_set_get`: `component_type`, `set_or_get="get"` or `"set"`, `property_name`,
    `is_generic`, `instance_name`; fields `COMPONENT_SELECTOR` and `PROP`; setter value input is
    `<value name="VALUE">`.
  - `component_component_block`: `component_type`, `instance_name`; selector field
    `COMPONENT_SELECTOR`.
  - Generic variants of `component_method`/`component_set_get` use `is_generic="true"`, omit
    `instance_name`, and take a `COMPONENT` input containing a `component_component_block`. Prefer
    specific `is_generic="false"` blocks unless generic access is required. Legacy
    `<Type>_setproperty`/`<Type>_getproperty` forms are not needed for new files.
- `component_type`, `instance_name`/`COMPONENT_SELECTOR`, `event_name`, `method_name`, and
  `property_name` must match the `.scm` component instance and the names printed by `describe`;
  unknown mutations or instances fail validation.
- Control/expression inputs: statement chains use `<next>`; `controls_if` uses `IF0`/`DO0`, with
  `<mutation else="1">` for `ELSE` and `elseif="N"` for else-if branches. `controls_while` uses
  `TEST`/`DO`; `controls_forRange` uses field `VAR` and `START`, `END`, `STEP`, `DO`.
- Mutator counts: `math_add` and `math_multiply` need `<mutation items="N">` and `NUM0` ...
  `NUM<N-1>`; `text_join` needs `items="N"` and `ADD0` ...; `logic_operation` needs `items="N"`
  and `A`/`B` (plus `BOOL2`, ...). `math_subtract`/`math_division` use `A`/`B`; `math_compare`
  uses field `OP` (`EQ`, `NEQ`, `LT`, `LTE`, `GT`, `GTE`); `text_compare` uses
  `LT`/`EQUAL`/`NEQ`/`GT` and `TEXT1`/`TEXT2`; `logic_compare` uses `EQ`/`NEQ` and `A`/`B`.
- Required `<mutation>` tags: `text_contains`/`text_split` need `<mutation mode="..." />`
  (`CONTAINS`/`CONTAINS_ANY`/`CONTAINS_ALL`; `SPLIT`/`SPLITATFIRST`/`SPLITATANY`/
  `SPLITATFIRSTOFANY`) matching field `OP`; procedure blocks and component blocks need
  `<mutation>` (empty `<mutation />` is valid for zero-argument procedures). `validate` has a
  fast XML preflight that rejects missing/malformed mutation tags immediately.
- Variables: `global_declaration` declares `field NAME` as the plain name (for example `count`);
  `lexical_variable_get`/`lexical_variable_set` reference it as `field VAR` = `global count`.
- Colors: `.scm` uses `&HAARRGGBB`; `.bky` color picker blocks (for example `color_red`) use CSS
  `#rrggbb` in `<field name="COLOR">`, not `&H...`. Color blocks output numbers; connect color or
  number blocks where the setter expects a number.
- Run `node bin/ai2cli.js validate <project-dir>` after every `.scm`/`.bky` edit; use
  `generate-yail` only when you need to inspect the generated YAIL.

### Calculator post-mortem lessons

- **Extract shared logic into procedures.** When multiple button/event handlers do the same work
  (e.g., calculator digit entry or operator handling), define it once with
  `procedures_defnoreturn` (or `procedures_defreturn` for a value) and call it with
  `procedures_callnoreturn` (or `procedures_callreturn`). Definitions use
  `<mutation><arg name="..." /></mutation>`, field `NAME`, fields `VAR0`, `VAR1`, ... for
  parameters, and the body/return in `STACK`/`RETURN`; calls use
  `<mutation name="..."><arg name="..." /></mutation>`, field `PROCNAME`, and `ARG0`, ... inputs.
- **Use `text_compare` for string/decimal-buffer equality.** Do not use `logic_compare`
  (`EQ`/`NEQ`) to compare calculator display buffers or decimal strings: numeric coercion can
  treat `"0."` and `"0"` as equal. Use `text_compare` with `TEXT1`/`TEXT2` and `OP` =
  `EQUAL`/`NEQ`/`LT`/`GT` for exact string semantics.
- **Add 8dp spacer rows in `VerticalArrangement`.** Separate rows/panels with empty transparent
  `Label` components (`Text=""`, `Height="8"`, `HasMargins="False"`,
  `BackgroundColor="&H00FFFFFF"`, `FontSize="1.0"`; `RowGap1`, `RowGap2`, ... in `.scm`).
- **Stagger top-level block `x`/`y` coordinates.** Give every top-level event, procedure, and
  variable declaration a distinct position (e.g., `x="40"`/`x="420"` columns with `y` steps of
  about 300). Omitted or identical coordinates make the `.bky` open as an overlapping pile in
  the editor, although coordinates do not affect validation or YAIL.

### Companion connection rules

- USB direct mode: pass `--usb`; the bridge launches Companion with the **`rundirect`** intent
  extra, maps the bridge port with `adb reverse` and the Companion HTTPD with `adb forward`, uses
  HMAC key `emulator`, and needs no session code. `/_getversion` in secure direct mode resets the
  sequence counter and clears the form before the first push.
- LAN mode: pass `--lan`; Companion must use **Settings → Set Rendezvous Server** with your
  `<host-ip>:<port>`, must enable **Use Legacy Connection**, and must receive the six-letter code
  (typed or via QR `<host-ip>:<port>;<code>`). Without **Use Legacy Connection** Companion uses
  WebRTC, which the bridge does not implement.
- Never assume a preview push succeeded: check `/preview/state` (`generationError`, revision,
  Companion status, last push) and Companion return values (`/_newblocks`, `/_values`) before
  claiming the UI or logic works. Fix validation/runtime errors and let live reload or a fresh
  `preview` push the next valid form.

### Errors, setup, and safety

- `doctor` distinguishes core Node/vendor integrity failures (non-zero exit) from optional
  `adb`/JDK/Ant/buildserver items (reported as `MISSING` but still exit `0`). Run it before
  assuming preview/device or release-build tooling is available.
- JDK and Ant resolution checks `AI2CLI_JAVA`/`AI2CLI_ANT`, `JAVA_HOME`/`ANT_HOME`, `PATH`, and
  standard Linux install locations (for example `/usr/lib/jvm`, `/usr/share/ant`, `/opt`,
  `/usr/local`, `/tmp/toolchain`, SDKMAN), so `doctor` and `build --apk` find locally installed
  tools even when they are not exported on `PATH`.
- Missing toolchain/JDK during `build` fails with setup guidance (run
  `scripts/provision-buildserver.sh`, set `JAVA_HOME`/`PATH` or `AI2CLI_JAVA`, or pass
  `--toolchain <dir>`). Missing `adb`/device during `preview --usb` prints the manual USB steps.
- Do not commit keystores, secrets, or large toolchain binaries. `.toolchain/`, `*.keystore`,
  `*.jks`, `*.apk`, and `*.aab` are gitignored; do not vendor the MIT AI2 Companion APK, MIT
  branding, or the non-public Test-in-Web runtime.
- Verify release artifacts exist and are valid (for example `unzip -l <file.apk>` shows
  `AndroidManifest.xml`/`classes.dex`, and `apksigner verify <file.apk>` passes) before reporting a
  successful release build.
