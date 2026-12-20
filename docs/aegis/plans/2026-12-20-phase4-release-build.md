# Phase 4 — Release Build Path (`ai2cli build`)

## Aegis Visibility

This plan owns a new public CLI surface (`ai2cli build`), a new ignored local toolchain
(`.toolchain/buildserver`), and an offline subprocess boundary to the upstream Java
buildserver. The toolchain owner, license notices, keystore handling, and verification
evidence are kept explicit before implementation.

## Goal

Add `ai2cli build <project-dir | .aia> [--apk | --aab] [--out <file>]` so the pinned
upstream App Inventor buildserver can compile a local project into a signed `.apk` or
`.aab` fully offline. Builds stay explicit/release-only and never run from `preview` or
`validate`.

## Architecture

- `scripts/provision-buildserver.sh` is the single provisioning owner. It sparse-checks
  out the pinned `mit-cml/appinventor-sources` commit, runs the upstream
  `ant -f appinventor/buildserver/build.xml BuildServer` target, and stages
  `run/lib/*.jar`, Linux builder tools, license notices, and `manifest.json` under the
  gitignored `.toolchain/buildserver/`. The source checkout/work directory is ignored too.
- `src/build.js` is the single build orchestration owner: input validation/preparation
  (project directory → validate → deterministic `.aia` with fresh app-mode `.yail`,
  or prepacked `.aia` preflight), optional `--keystore` injection as `android.keystore`,
  toolchain/JDK preflight with actionable errors, `Main` argument construction, offline
  spawn, artifact move to `--out`, and temp cleanup.
- `src/cli.js` dispatches `build`, parses `--apk`/`--aab`, `--out`, `--dex-cache`,
  `--keystore`, `--toolchain`, `--user-name`, and prints the result summary.
- `test/build.test.js` uses a mock runner and a fake staged toolchain so `npm test`
  stays fast and passes without a JVM. Real end-to-end APK verification is a separate
  explicit command, not part of `npm test`.
- `README.md` documents Phase 4 setup, invocation, cold vs. warm timings, license
  notices, and the release-only policy.

## Tech Stack

Node.js CommonJS, `node:test`, existing ZIP writer/reader (`src/zip.js`), existing
`validateProject`/`exportAia`, upstream Java buildserver (`Main`), bash provisioning,
JDK 17 + Ant 1.10.15 for provisioning/execution, upstream bundled Android tools.

## Baseline / Authority Refs

- `LOCAL_FILE_PIPELINE.md` §3 (routine vs. release), §7.3 layering, §8 build server,
  §9 Phase 4, §10 priorities, §12 licensing/safety.
- Pinned upstream commit `7109052d8fd0dac78c54d3bf711e00d787ea04ce`:
  `appinventor/buildserver/build.xml` (`BuildServer` target, `build/run/lib/BuildServer.jar`),
  `appinventor/buildserver/src/com/google/appinventor/buildserver/Main.java`
  (`--inputZipFile`, `--userName`, `--outputDir`, `--ext`, `--dexCacheDir`,
  `--outputFileName`, `--childProcessRamMb`, `--extensions`; no `--keystore` flag),
  `context/Resources.java` (`/files/*` and `/tools/*` resources extracted from the JAR;
  Main must run with `java` on PATH for child d8/keytool/apksigner processes),
  `ProjectBuilder.java` (uses project-root `android.keystore` if present, otherwise
  generates an ephemeral debug keystore and copies it to `outputDir`).
- Existing owners: `src/archive.js` (`exportAia`), `src/validate.js`,
  `src/properties.js`, `src/zip.js`, `src/cli.js`.

## Compatibility Boundary

- Existing `generate-yail`, `preview`, validate/check, export, import, and describe
  behavior must not change.
- `build` is explicit and never called by `preview` or `validate`.
- Default output path is `./<ProjectName>.<ext>` using `project.properties` `name`.
- No keystore or generated toolchain binary is committed: `.toolchain/`, `*.keystore`,
  and `*.jks` are gitignored; buildserver's generated `android.keystore` stays in the
  temporary output directory and is deleted with it.
- Upstream Apache-2.0 and Android SDK license notices are staged with the toolchain.

## Change Necessity

- User-visible need: release/final packaging requires an APK/AAB built offline from
  local project files without the hosted editor or build server.
- No-change / non-code option: `export` only produces an `.aia`; it cannot compile
  `.yail` to an APK and does not invoke the upstream Java buildserver.
- Why code change is necessary: a provisioning script, an orchestrator that prepares
  the `.aia`, validates inputs, handles keys/toolchain errors and moves the artifact,
  plus CLI parsing are required.
- Minimum change boundary: new `scripts/provision-buildserver.sh`, new `src/build.js`,
  `src/cli.js` dispatch/usage/flags, new `test/build.test.js`, `README.md`, `.gitignore`.
- Decision: code-change + docs.

## Ripple Signal Triage

The new command introduces a public CLI contract and a subprocess/filesystem boundary
with the upstream buildserver. Existing export/validate contracts remain unchanged;
the new module consumes them as-is (`validateProject`, `exportAia`). The affected
consumers are `src/cli.js` usage/parsing and `README.md`; tests cover both the
mocked argument/input path and a real build.

## TDD Route

- Mode: off (default)
- Decision: strict
- Strict authority: explicit project request in `LOCAL_FILE_PIPELINE.md` §3
  ("routine development is test-first")
- Test posture: strict RED test
- Reason: the new CLI contract, `.aia` preparation, toolchain preflight, and Main
  argument shape need executable acceptance checks before implementation.
- Verification: add `test/build.test.js` first and observe it fail; implement
  `src/build.js` and `src/cli.js`; run targeted tests, `npm test`, then a real
  offline APK build verified with `unzip -l` and `apksigner verify`.

## Tasks

1. **Write failing tests** (`test/build.test.js`): CLI flag parsing/dispatch, invalid
   project refusal before runner invocation, project-directory `.aia` preparation with
   fresh app-mode `.yail`, prepacked `.aia` handling and missing-`.yail` refusal,
   missing-toolchain and missing-Java actionable errors, keystore injection, Main
   argument construction, output move/default name, and temp cleanup.
2. **Create provisioning script** (`scripts/provision-buildserver.sh`): pinned sparse
   checkout, upstream `BuildServer` Ant target, stage run/lib jars + Linux tools +
   licenses + manifest, actionable missing JDK/Ant errors, idempotent already-provisioned
   fast path.
3. **Implement build orchestrator** (`src/build.js`): input preparation, toolchain
   preflight, Main invocation, output handling, cleanup, error translation.
4. **Wire CLI** (`src/cli.js`): parse `--apk`/`--aab` (conflict error), `--out`,
   `--dex-cache`, `--keystore`, `--toolchain`, `--user-name`; dispatch `build`; print
   summary; usage text.
5. **Run real offline build**: provision `.toolchain`, build `examples/sample-project`
   to a `.apk`, verify `AndroidManifest.xml`, `classes.dex`, and `apksigner verify`;
   record cold vs. warm build timing.
6. **Document** (`README.md`, `.gitignore`): toolchain setup, invocation, release-only
   policy, license notices, limits, and timings. Run full `npm test` and final review.

## Verification

- `npm test`
- `node bin/ai2cli.js build examples/sample-project --apk --out <tmp>/clock.apk`
- `unzip -l <tmp>/clock.apk` contains `AndroidManifest.xml` and `classes.dex`
- `apksigner verify --verbose <tmp>/clock.apk` reports `Verifies`
- `node bin/ai2cli.js build examples/sample-project --aab --out <tmp>/clock.aab`
  (if bundletool succeeds offline) or documented limit if it does not.
- `node bin/ai2cli.js build <file.aia> --apk --out <tmp>/x.apk`
- `node bin/ai2cli.js build <invalid-project>` fails with validation error before build.
- `node bin/ai2cli.js build examples/sample-project --toolchain <empty>` fails with
  the provisioning instruction.

## Risks

- The buildserver expects `java` on PATH for child processes; the runner must prepend
  the resolved JDK `bin` directory to `PATH`.
- `BuildServer.jar` is ~110 MB and run/lib has ~41 jars; the toolchain is gitignored
  under `.toolchain/` and never committed.
- `Main` has no `--keystore` flag; `--keystore` is implemented by injecting
  `android.keystore` into the temporary `.aia` input (upstream project-root convention),
  and the temporary output dir (including any generated `android.keystore`) is deleted.
- `aab` depends on upstream `bundletool.jar`; verification covers APK unless AAB
  succeeds offline, in which case it is verified structurally.
