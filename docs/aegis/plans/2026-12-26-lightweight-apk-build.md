# Lightweight APK Build — Implementation Plan

Date: 2026-12-26
Status: Phases 0–3 complete (2026-12-26); Phase 4 retired (no-go, decision recorded below); release/cross-platform verification and public counsel sign-off remain open

Aegis Visibility: this plan exists because the toolchain is a distribution and compatibility
surface owned by several files; the prebuilt-install, cache, and variant work must keep the
legacy toolchain path and `--aab` behavior compatible while changing where binaries come from.

## Goal

Make `ai2cli build --apk` cheap to install, cheap to store, and fast on rebuilds while keeping the
upstream MIT App Inventor buildserver as the semantic authority for produced APKs.

The target end state:

- A user needs only Node.js 18+ and a JDK (17 tested). Git, Apache Ant, and an `ai2cli`
  source checkout are not required to install or run a release build. A JRE alone is not
  enough today because upstream `ProjectBuilder.createKeyStore` calls
  `$JAVA_HOME/bin/keytool`; reducing the runtime to a JRE is a possible later enhancement, not
  part of this plan.
- A first-time toolchain acquisition is a verified download, not a repository checkout plus Ant
  build. After acquisition, builds stay fully offline.
- The default toolchain ships only what a host needs to build an APK; AAB support is a separate
  opt-in payload.
- Rebuilds reuse a persistent, correctly scoped DEX cache by default.
- An `ai2cli export` → hosted/CI build path is documented as the no-JDK fallback.
- Replacing the upstream packager is evaluated only after the lower-risk packaging work is
  measured.

## Success Criteria

| Criterion | Baseline (2026-12-26) | Target |
| --- | --- | --- |
| APK build prerequisites | Node 18+, JDK 17, git, Ant 1.10+, network for provisioning | Node 18+, JDK 17, network only for one-time toolchain install; Android SDK payload comes from an existing local SDK or an official SDK source with the user accepting its license |
| Toolchain on disk | 226 MB in `.toolchain/buildserver` (`run/` 122 MB + duplicate staged `tools/` 104 MB) | APK variant ≤ 80 MB unpacked on linux-x64; full APK+AAB variant ≤ 130 MB |
| Toolchain acquisition | Sparse git checkout + `ant -f appinventor/buildserver/build.xml BuildServer` | Pinned release archive download + SHA-256 verification + atomic extract |
| Warm rebuild | `--dex-cache` supported and defaults to repo-local `.toolchain/dex-cache`; cache 7.1 MB locally | User-cache default, toolchain-scoped, optionally seeded with a release-warmed cache; warm rebuild measurably faster than cold |
| APK parity | Upstream `BuildServer.jar` is invoked directly | Same upstream `Main` / `ProjectBuilder` for both legacy and installed toolchains; manifest, entry layout, permissions/components, and signing verification match |
| AAB parity | `--aab` works with the provisioned toolchain | `--aab` still works; requires the full/AAB capability and fails with an actionable install command when absent |
| Offline build | Build invocation offline after provisioning | Unchanged, and explicitly tested |

Exact time targets are set from the Phase 0 benchmark rather than guessed here. A warm rebuild
must be at least 25% faster than a cold rebuild of the same sample project, or the cache work is
not considered successful and must be investigated before continuing.

## Scope

In scope:

- Release packaging and installation of the pinned upstream buildserver toolchain.
- Toolchain resolution, validation, capability checks, and `doctor` reporting.
- Removing duplicated staged Android tools and, in a later phase, host-only/APK-only trimming.
- Default DEX-cache location and pre-warmed cache distribution.
- Documentation of the export + hosted/CI fallback.
- CI release workflow and checksum pinning.

Out of scope:

- Reimplementing YAIL/Kawa compilation or Android packaging in Node.js during Phases 1–3.
- A hosted build service owned by `ai2cli`.
- Changing APK signing semantics, keystore injection, component behavior, or YAIL generation.
- iOS, Companion, or preview workflows.
- Modifying `examples/sample-project`.

## Architecture

### Current path

`ai2cli build` validates the project, exports a temporary `.aia` with fresh YAIL, then runs:

```
java -cp <toolchain>/run/lib/* \
  com.google.appinventor.buildserver.Main \
  --inputZipFile ... --outputDir ... --ext apk|aab --dexCacheDir <dir>
```

`scripts/provision-buildserver.sh` sparse-checks out the pinned upstream commit, runs Ant, and
stages `run/lib/` plus a second copy of Android tools under `tools/`. `src/build.js` requires
`run/lib/BuildServer.jar` and passes the DEX-cache directory to `Main`. `src/inspect.js`
independently repeats toolchain presence checks for `doctor`.

The `tools/` directory is provenance/staging only; the build invocation classpath is
`run/lib/*`. `BuildServer.jar` already embeds the files/tools it extracts at runtime.

### Target path

1. **Release factory.** CI builds the pinned upstream commit with JDK + Ant, then packages an
   OSS-licensed toolchain archive from the App Inventor code, OSS runtime JARs, licenses, and a
   new manifest. Per the license gate in `docs/TOOLCHAIN_LICENSE_REVIEW.md`, Android SDK
   components (`android.jar`, `d8`, `apksigner`, `bundletool`, `aapt`/`aapt2`/`zipalign`, and
   supported platform libraries) are not redistributed in ai2cli release assets. The archive
   also excludes the duplicate `tools/` staging tree. Maintainers can still produce the same
   toolchain from source with the existing provisioning script.
2. **Installer.** `ai2cli toolchain install` downloads the pinned OSS archive, verifies its
   SHA-256 against tracked release metadata, validates the manifest, extracts to a temporary
   sibling directory, and atomically renames it into the user cache. The SDK payload is then
   linked or obtained from an existing local Android SDK, from Google's official SDK
   repository after the user accepts the Android SDK License, or from a user-provided archive;
   it is not mirrored by ai2cli. `--from <zip>` supports offline installation from a
   pre-downloaded archive. `build` never downloads anything.
3. **Resolver.** `build` and `doctor` share one resolver. Resolution order:
   explicit `--toolchain` / `AI2CLI_TOOLCHAIN` → user-cache install → legacy
   `<repo>/.toolchain/buildserver`. The resolver validates `run/lib/BuildServer.jar`, the
   manifest, the SDK payload source, and the capability required by `--apk` or `--aab`.
4. **Variants.** Phase 1 ships `full`, supporting APK + AAB with the SDK payload supplied
   separately. Phase 3 adds an `apk` variant: a host-specific SDK payload with only the host
   build tools needed for APK and no `bundletool`, declaring only the `apk` capability. The
   default install becomes `apk` for the common case; `ai2cli toolchain install --aab` (or
   `--variant full`) installs the full SDK payload.
5. **Cache.** The default DEX cache moves out of the repository into the user cache, scoped by
   a toolchain fingerprint so a buildserver/d8 upgrade cannot reuse a stale entry. Explicit
   `--dex-cache` / `AI2CLI_DEX_CACHE` behavior is unchanged.
6. **Fallback.** When no JDK/toolchain is available, `build` retains its actionable error and
   points to `ai2cli export` plus the hosted/CI instructions.

### Layout

User cache root (OS-appropriate, XDG on Linux, `~/Library/Caches` on macOS,
`%LOCALAPPDATA%` on Windows):

```
ai2cli/
  toolchain/<upstream-commit>/<variant>/<os>-<arch>/
    manifest.json
    run/lib/*.jar
    licenses/
  sdk/<sdk-source-or-version>/<os>-<arch>/   # external SDK payload, not redistributed
    android.jar
    build-tools/
  dex/<toolchain-fingerprint>/
```

The repository-local `.toolchain/` directory remains a legacy/source-provisioning location and
is not required by installed users.

## Baseline And Authority Refs

- `src/build.js` — build orchestration, toolchain resolution, Java command construction, DEX
  cache argument, artifact handling.
- `src/tool-detect.js` — Java/Ant detection conventions and precedence.
- `src/inspect.js` — `doctor` readiness checks (JDK, Ant, buildserver toolchain).
- `src/cli.js` — `build` flags and help text.
- `scripts/provision-buildserver.sh` — pinned commit, Ant build, manifest/tool staging.
- `test/build.test.js` — build orchestration tests; currently uses a mock runner and fake
  toolchain. `npm test` on 2026-12-26: 150 passed, 1 skipped (Chromium unavailable), 0 failed.
- `README.md` — Release builds and environment-variable contract.
- `THIRD_PARTY_NOTICES.md` — upstream App Inventor and Android SDK notices.
- Pinned upstream commit: `7109052d8fd0dac78c54d3bf711e00d787ea04ce`.
- Observed toolchain footprint: `.toolchain/buildserver` 226 MB; 41 JARs; `BuildServer.jar`
  106 MB; staged `tools/` 104 MB including android.jar, bundletool, d8, and three host
  platforms of aapt/aapt2/zipalign.
- Upstream `DexTask.getDexFileName` keys cache entries by input-file content hash
  (`dex-cached-<hash>.dex`); `RunD8.preDexLibrary` reuses an existing entry.

## Compatibility Boundary

- `build` continues to invoke `com.google.appinventor.buildserver.Main` with the same argument
  shape and the same upstream `ProjectBuilder` semantics. No APK content is produced by a
  different compiler in Phases 1–3.
- Existing `--toolchain`, `AI2CLI_TOOLCHAIN`, `--dex-cache`, `AI2CLI_DEX_CACHE`, `--keystore`,
  `--user-name`, `--apk`, and `--aab` flags keep their meanings.
- Existing provisioned `.toolchain/buildserver` installs continue to work as a fallback.
- `--aab` remains supported. Choosing the `apk` variant is additive; running `--aab` against an
  APK-only install fails before spawning Java with a command that installs the full variant.
- No repository-level `.toolchain/` artifacts, keystores, APKs, or AABs become committed.
- Redistribution of the toolchain is gated on a license check (see Risks). If redistribution is
  not permitted, the installer downloads upstream assets directly or requires a local archive;
  the architecture does not depend on publishing binaries.

## Requirement Ready Check

Approved source: the task request to create a plan for lighter `ai2cli` APK building, using the
provided analysis of provisioning overhead, prebuilt binaries, DEX cache, hosted builds, and a
custom packager. The plan reduces that analysis to four phases and one conditional investigation.
Acceptance evidence is listed in Success Criteria and Verification. No unresolved product
decision blocks writing the plan; the open licensing and metrics questions are explicit gates.

## Change Necessity

Code and distribution changes are required. Documentation alone cannot remove the git/Ant
provisioning prerequisite, move the default toolchain and DEX cache out of the repository, add
capability-checked variants, or make the toolchain payload smaller. The minimum code boundary is
the toolchain owner (new shared resolver/installer), `src/build.js`, `src/inspect.js`,
`src/cli.js`, and the provisioning/packaging scripts; the upstream compiler source is untouched
in Phases 1–3.

## Ripple Signal Triage

This work touches a compatibility surface (toolchain location/variants), a cache
(default DEX-cache path), and a distribution surface (release archive). Canonical owners:

- Toolchain location, manifest validation, install: `src/toolchain.js` (new shared owner;
  replaces duplicated path checks in `src/build.js` and `src/inspect.js`).
- CLI flags/help and `doctor` output: `src/cli.js`, `src/inspect.js`.
- Build invocation and cap checks: `src/build.js`.
- Toolchain production/packaging: `scripts/provision-buildserver.sh` plus a new packaging
  script/workflow; release metadata is the tracked checksum file.
- Fallback path: legacy `.toolchain/buildserver` remains read-only; no second provisioning
  implementation is added. The source-build shell script stays the only source-provisioning
  path and is retired from user-facing instructions once the installer is the documented path.

## TDD Route

Mode: `off` (default for this session). Decision: `skipped`. Authority: the active Aegis mode
configuration and the requested planning-only task. Test posture: unit tests with local
fixtures/mock runners plus gated real-build integration; no strict RED/GREEN cycle is
prescribed. Reason: planning-only request and default mode. Verification: each implementation
task states its focused check or regression test; verification before completion still
applies. New scripts get unit tests, and real buildserver checks stay gated behind an explicit
integration environment variable so `npm test` remains offline and fast.

## Files And Owners

| Area | Canonical owner |
| --- | --- |
| Toolchain resolution, manifest/capability validation, cache paths, install | `src/toolchain.js` (new), consumed by `src/build.js`, `src/inspect.js` |
| CLI command surface and help | `src/cli.js` |
| Build invocation and artifact handling | `src/build.js` |
| Doctor reporting | `src/inspect.js` |
| Release packaging and source provisioning | `scripts/provision-buildserver.sh`, new packaging/verification scripts |
| Release archive workflow | `.github/workflows/toolchain-release.yml` (new) |
| Pinned checksums/URLs | `scripts/toolchain-release.json` (new) |
| User/agent docs | `README.md`, `SKILL.md`, `THIRD_PARTY_NOTICES.md` |
| Tests | `test/build.test.js`, new `test/toolchain.test.js`, gated real-build integration test |

## Phase 0 — Baseline And Acceptance Harness

Purpose: make every later size and timing claim measurable against the same fixture.

### Task 0.1 — Add a repeatable real-build verifier

- Files: new `scripts/verify-build.js`; optional gated test `test/real-build.test.js`.
- Behavior: copy `examples/sample-project` to a temp directory, run a real build through
  `buildProject`, then record and print JSON with toolchain path/size, APK bytes, build
  duration, and artifact entries. When Android tools are available, invoke `apksigner verify`,
  `zipalign -c`, and `aapt2 dump badging` and include their results. Exit non-zero on failure.
- Check: run once against the existing `.toolchain/buildserver` for `--apk` and `--aab`; record
  cold and warm durations and on-disk sizes in the plan/PR notes. Without a toolchain, the
  script prints a skip reason and exits 0 only when explicitly asked to skip.

Status: complete (2026-12-26). Added `scripts/verify-build.js`,
`test/verify-build.test.js`, and the gated `test/real-build.test.js`.
Verification: `npm test` reports 155 passing, 2 skipped, 0 failing; the gated real-build test
passes with `AI2CLI_BUILD_INTEGRATION=1` (16.9 s on the warm sample build).

### Phase 0 Baseline Results

Commands used (same command repeated for the warm run; `--ext aab` for the AAB pair):

```sh
rm -rf /tmp/ai2cli-phase0-dex-cache
node scripts/verify-build.js --toolchain .toolchain/buildserver \
  --dex-cache /tmp/ai2cli-phase0-dex-cache --ext apk
```

| Format | Run | Build duration | Artifact bytes | Entries | Optional checks |
| --- | --- | ---: | ---: | ---: | --- |
| APK | cold cache | 88,368 ms | 3,773,982 | 442 | apksigner verify, zipalign -c, aapt2 dump badging all pass |
| APK | warm cache | 16,283 ms | 3,773,982 | 442 | all pass |
| AAB | cold cache | 85,533 ms | 3,524,023 | 425 | bundletool validate passes; APK-only checks skipped |
| AAB | warm cache | 16,622 ms | 3,524,052 | 425 | bundletool validate passes; APK-only checks skipped |

- Warm versus cold with a fresh cache directory: APK 5.43x faster (81.6% less time), AAB
  5.15x faster (80.6% less time).
- Toolchain measured at 235,900,193 bytes (225.0 MiB), 61 files: `run/lib` 127,665,011 bytes
  (121.8 MiB), 41 files; staged `tools/` 108,204,211 bytes (103.2 MiB), 17 files. The DEX cache
  populated by the runs is 6.7 MB.
- Environment: Java `openjdk 17.0.20.1` (auto-detected), `examples/sample-project`, one screen.
- Artifact SHA-256 differs between cold and warm builds because the upstream buildserver
  generates an ephemeral debug keystore per build; the AAB also differed by 29 bytes. Future
  parity checks must compare entry layout, badging, permissions/components, DEX classes, and
  signature verification rather than raw artifact hashes.
- This script becomes the parity comparator for Phases 1–3.

## Phase 1 — Prebuilt Toolchain Distribution (largest user-facing win)

Purpose: remove git and Ant from the release-build prerequisite path.

### Task 1.1 — Produce a clean, pinned toolchain archive

- Files: `scripts/provision-buildserver.sh` (keep source build; extract/package responsibility),
  new `scripts/package-toolchain.js`, new `.github/workflows/toolchain-release.yml`.
- Change: package only OSS-licensed content: repackaged `BuildServer.jar` without the Android
  SDK resources, OSS `run/lib/*.jar`, `licenses/`, and `manifest.json`. Do not include the
  provider-only `tools/` staging copy or any SDK binary. Manifest schema gains `variant`,
  `platform`, `capabilities`, file list + SHA-256, upstream commit, the source
  `BuildServer.jar` hash, and the required SDK payload description. Keep the existing
  is-already-provisioned short-circuit for source installs.
- Check: package from the current provisioned checkout, extract to a temp dir, and run a real
  APK build with the SDK payload supplied from an external classpath directory.
  `run/lib/BuildServer.jar` must exist, and the archive must contain no Android SDK binaries.
  Unit-test archive layout/manifest generation with fixtures.

Status: complete (2026-12-26). `scripts/package-toolchain.js` repackages `BuildServer.jar`
without `files/android.jar` or `tools/**`, writes the stripped resources only to the external
`--sdk-out` overlay, and emits a schema-2 manifest with variant/platform/capabilities, the full
file list with SHA-256, upstream commit, source and repackaged `BuildServer.jar` hashes, license
gate status, and the required SDK payload entries. `scripts/toolchain-licenses.json` plus
`scripts/toolchain-licenses/**` provide the per-JAR license/notice catalog and the SDK component
notices. `.github/workflows/toolchain-release.yml` runs the package gate and refuses upload on
SDK leaks or missing notices. `test/package-toolchain.test.js` covers layout, manifest/SBOM,
license failures, and SDK-leak rejection.

### Task 1.2 — Add toolchain resolution, validation, and installation

- Files: new `src/toolchain.js`; `src/build.js`, `src/inspect.js`, `src/cli.js`,
  `scripts/toolchain-release.json`.
- Change: implement cache-root resolution, toolchain path resolution in the order declared in
  Architecture, manifest/capability validation, SHA-256 verification, zip-slip-safe extraction
  (reuse the existing ZIP reader), and atomic install. Add:
  `ai2cli toolchain install [--sdk <dir> | --from <archive>] [--dir <cache>]`, plus the
  explicit Android SDK license acceptance path or `sdkmanager` invocation for SDK components.
  Extend the Java command classpath with the external SDK resource directory so
  `Compiler.class.getResource("/files/android.jar")` and `/tools/...` resolve there.
  `build` and `doctor` use the shared resolver; no implicit network access from `build`.
- Check: tests cover precedence, legacy fallback, corrupt/missing manifest, checksum mismatch,
  missing SDK payload, unsafe archive paths, and install failure leaving the previous install
  intact. Run `ai2cli toolchain install --from <local-archive> --sdk <local-sdk>` on a clean
  cache and then `doctor`. A real APK build must prove the external SDK classpath fallback.

Status: complete (2026-12-26). `src/toolchain.js` implements the cache root, resolution order
(explicit `--toolchain`/`AI2CLI_TOOLCHAIN` → user-cache → legacy `.toolchain/buildserver`),
schema-2 manifest and capability validation, archive checksum verification, zip-slip-safe
extraction, atomic replace with rollback, and SDK payload install from a prepared directory,
Android SDK root, payload `.zip`, or `sdkmanager` after license acceptance. The installer records
the SDK source and per-file checksums in `install.json`; `build` and `doctor` use the shared
resolver, and `buildJavaCommand` appends the external SDK classpath directory after `run/lib/*`.
`build` never downloads. `scripts/toolchain-release.json` tracks release archive URLs/checksums;
`--from` accepts local archives and verifies them when a published checksum exists.

Interactive license acceptance (added after user feedback): when SDK components are needed and
no `--sdk`/`ANDROID_HOME` source exists, a TTY install prints the Android SDK License notice and
asks `Accept Android SDK License? [y/N]` (default No); only an explicit `y` runs `sdkmanager`.
`--accept-android-sdk-license` remains the non-interactive/CI path, and a non-TTY install without
the flag fails with the existing actionable SDK message. No SDK binary is bundled or mirrored.
`test/toolchain.test.js` covers precedence, legacy fallback, corrupt/invalid/missing manifests,
archive checksum mismatch, missing SDK payload, unsafe archive paths, non-atomic failure leaving
the previous install intact, SDK source types, the prompt default/accept paths, and the
non-TTY failure.

### Task 1.3 — Make missing-Java/missing-toolchain errors point at the new path

- Files: `src/build.js`, `src/cli.js`, `src/inspect.js`; `README.md`, `SKILL.md`.
- Change: replace `provision-buildserver.sh` user instructions with
  `ai2cli toolchain install` (source provisioning only mentioned as a maintainer option).
  `doctor` reports JDK, toolchain path/source/variant, and marks Ant as source-provisioning
  only. Add the export + hosted/CI fallback section when no JDK is available. Do not add a
  hosted build client.
- Check: update `test/build.test.js` expectation for the actionable error and `doctor` tests.
  `README.md` release-build instructions must be reproducible on a machine with only Node+JDK.

Status: complete (2026-12-26). Missing-toolchain, missing-SDK, and missing-Java messages point to
`ai2cli toolchain install` and the `ai2cli export` + hosted/CI fallback; legacy source
provisioning is described only as a maintainer option. `doctor` reports the JDK, the resolved
toolchain path/source/variant/capabilities (and SDK payload), and labels Ant as source
provisioning only; a missing JDK points at the export + hosted/CI fallback. CLI global and
command help document `toolchain install`, `--sdk`, `--from`, `--dir`, `--variant`,
`--accept-android-sdk-license`, and `--sdkmanager`. README and SKILL.md describe the installed
toolchain path, SDK sources, offline builds, and the no-JDK fallback.

### Task 1.4 — Apply the license gate and assemble the notice bundle

- Files: `docs/TOOLCHAIN_LICENSE_REVIEW.md` (complete), `THIRD_PARTY_NOTICES.md`,
  `scripts/package-toolchain.js` manifest/licenses, release workflow.
- Gate result: the upstream-built toolchain archive is **not cleared** for redistribution
  because it contains Android SDK components, including `android.jar` embedded in
  `BuildServer.jar`. The SDK license (§3.3) prohibits redistribution except for components
  governed by their own open-source licenses (§3.4).
- Change: implement the split described in the review: OSS-only toolchain archive plus an
  external SDK payload obtained from an existing local SDK or an official SDK source with
  license acceptance. Assemble a per-JAR license/notice bundle for all OSS artifacts; fail
  packaging when a notice is missing. Include the needed Apache-2.0/BSD/MIT notices for
  `d8`, `bundletool`, `apksigner`, and the native SDK tools when they are supplied separately.
  Keep `THIRD_PARTY_NOTICES.md` synchronized with both sources and record provenance/commit.
- Check: release workflow refuses to upload if any SDK binary is inside the published OSS
  archive or if the notice bundle is incomplete. A recorded sign-off confirms the split
  before any upload.

Status: complete (2026-12-26). `docs/TOOLCHAIN_LICENSE_REVIEW.md` records the gate decision, the
split design, the post-split packaging/real-build evidence, and the residual note on native SDK
tool provenance; `THIRD_PARTY_NOTICES.md` is synchronized with the OSS archive, the externally
supplied SDK payload, the interactive license prompt, and the per-component notices under
`scripts/toolchain-licenses/sdk/`. Packaging and the release workflow fail on any SDK leak or
missing per-JAR license/notice coverage. Review sign-off is recorded as compliance engineering
evidence; a public release should still receive counsel sign-off.

### Phase 1 Results

Commands run on 2026-12-26 (Node v26.13.1, JDK 17.0.20.1 auto-detected, linux-x64):

```sh
TMP=$(mktemp -d /tmp/ai2cli-phase1-verify-XXXXXX)
node scripts/package-toolchain.js --source .toolchain/buildserver \
  --out "$TMP/ai2cli-toolchain.zip" --sdk-out "$TMP/sdk-overlay"
XDG_CACHE_HOME="$TMP/xdg" node bin/ai2cli.js toolchain install \
  --from "$TMP/ai2cli-toolchain.zip" --sdk "$TMP/sdk-overlay" --dir "$TMP/xdg/ai2cli"
XDG_CACHE_HOME="$TMP/xdg" node bin/ai2cli.js doctor
cp -r examples/sample-project "$TMP/sample-project"
XDG_CACHE_HOME="$TMP/xdg" node bin/ai2cli.js build "$TMP/sample-project" \
  --apk --out "$TMP/artifact.apk" --dex-cache "$TMP/dex-cache"
node scripts/verify-build.js --toolchain \
  "$TMP/xdg/ai2cli/toolchain/7109052d8fd0dac78c54d3bf711e00d787ea04ce/full/linux-x64" \
  --sdk-classpath "$TMP/xdg/ai2cli/sdk/directory-<hash>" \
  --android-tools "$TMP/xdg/ai2cli/sdk/directory-<hash>/tools" \
  --dex-cache "$TMP/dex-cache" --ext aab
```

| Check | Result |
| --- | --- |
| OSS archive | 46,044,845 bytes; 135 file entries; 41 `run/lib/*.jar`; 93 `licenses/` files; 17 SDK resources (108,204,211 bytes) moved to the external overlay |
| SDK leak scan | No `tools/`, `android.jar`, `d8`/`apksigner`/`bundletool`/`dx` JARs, `aapt`/`aapt2`/`zipalign`, or native SDK libraries in the archive or any archived JAR |
| License gate | 41/41 JARs covered; `manifest.licenseGate.passed === true`; SBOM lists every JAR |
| Install | `toolchain install --from --sdk --dir` installed `full/linux-x64`; `doctor` reports `[READY] buildserver toolchain ... (variant full, source user-cache, capabilities apk+aab; SDK payload: ...)` |
| Real APK | 3,773,982 bytes, 442 entries; `apksigner verify`, `zipalign -c`, and `aapt2 dump badging` pass (cold build 139.7 s) |
| Real AAB | 3,524,020 bytes, 425 entries; `bundletool validate` passes (26.7 s with the warmed DEX cache) |
| `npm test` | 184 tests, 182 passed, 2 skipped (Chromium and gated real-build integration), 0 failed |

The archive is built from the provisioned source toolchain; no Android SDK binary is published.
Temporary verification directories were under `/tmp` and were removed after recording results.
The default online download path is still gated on publishing a release archive and recording
its URL/SHA-256 in `scripts/toolchain-release.json`; `--from <archive>` is the working install
path until that release step is performed.

## Phase 2 — Cache And Rebuild Efficiency

Purpose: make repeat builds fast without changing artifact semantics.

### Task 2.1 — Move the default DEX cache to a toolchain-scoped user cache

- Files: `src/toolchain.js`, `src/build.js`, `src/cli.js`; `README.md`, `SKILL.md`.
- Change: default cache becomes `<user-cache>/dex/<toolchain-fingerprint>` where the
  fingerprint covers the upstream commit plus buildserver/tool variant (e.g. manifest hash).
  Keep `--dex-cache` and `AI2CLI_DEX_CACHE` as exact overrides. The cache is created lazily.
- Check: unit tests assert default path, override precedence, and that two toolchain
  fingerprints do not share a default cache dir. Real build twice from the same project and
  compare cold/warm durations; record results.

Status: complete (2026-12-26). `src/toolchain.js` now owns `toolchainFingerprint`,
`defaultDexCacheDir`, and `resolveDexCacheDir` on top of the existing `resolveCacheRoot` API;
`src/build.js` resolves `--dex-cache` → `AI2CLI_DEX_CACHE` → the toolchain-scoped default and
creates the chosen directory only when a build runs. Schema-2 fingerprints cover the upstream
commit, variant, platform, capabilities, buildserver/bundled file checksums, and the actual SDK
payload checksums; legacy/source toolchains without a manifest are keyed by the pinned upstream
commit plus the actual `BuildServer.jar` content hash. Unit tests cover default path, override
precedence, distinct fingerprints (commit, variant, buildserver, manifest and actual SDK
payload), lazy creation, and legacy fallback. Real-build cold/warm results are in Phase 2
Results.

### Task 2.2 — Optionally pre-seed the release cache with fixed-runtime entries

- Files: release workflow, `scripts/package-toolchain.js`, `src/toolchain.js`.
- Change: during release packaging, build a public sample project with the release toolchain
  and include a `dex-cache/` containing entries for the fixed runtime/component libraries.
  The installer merges missing entries into the toolchain-scoped cache with exclusive-create
  semantics and never overwrites a local entry. Cache entries are content-addressed by upstream
  `DexTask`, so they do not encode project-specific settings beyond the public sample.
- Check: install into an empty cache and build a different project; assert the fixed library
  cache entries are reused (buildserver log "Using pre-dexed" or timing/count check) and that a
  new project still produces a valid APK. If the cache provides no measurable improvement,
  drop this task and keep only Task 2.1.
- Concurrency check: run two builds against one empty cache; if the upstream pre-dex write is
  not safe across processes, either pre-seed entries before first use or scope locks/fallback
  caches so parallel builds cannot observe partially written `.dex` files.

Status: dropped after evaluation (2026-12-26). Pre-seeding showed a large measured benefit
(Phase 2 Results), but it is not feasible to ship safely in this phase: the entries are produced
by the `d8` in the user-supplied external Android SDK payload, and upstream cache keys depend
only on input content, so shipping a fixed preseed cannot be verified against the user's
build-tools version; publishing opaque `.dex` blobs derived from runtime/support libraries would
require extending the license review/SBOM gate beyond the current per-JAR coverage; and
enabling preseed would still require cross-process cache locking or fallback caches for
concurrent first builds. Packaging would also require running a full sample build inside the
release workflow. The measured evidence is recorded below as follow-up input, and only Task 2.1
is kept.

### Task 2.3 — Document cache lifecycle

- Files: `README.md`, `SKILL.md`.
- Change: document cache location, that it is safe to delete, that it is keyed by toolchain,
  and how to opt out with a fresh `--dex-cache` directory. No new cleanup command is required.
- Check: docs match actual defaults and CLI help.

Status: complete (2026-12-26). README now has a "DEX cache lifecycle" section covering the OS
cache paths, fingerprint inputs (including legacy fallback), safe deletion, toolchain keying,
and exact `--dex-cache`/`AI2CLI_DEX_CACHE` opt-out/override behavior. SKILL.md documents the same
default and override. Global, build-command, and environment-variable CLI help describe the
user-cache default instead of the retired `.toolchain/dex-cache`.

### Phase 2 Results

Commands run on 2026-12-26 (Node v26.13.1, JDK 17.0.20.1 auto-detected, linux-x64, legacy
`.toolchain/buildserver`):

```sh
TMP=$(mktemp -d /tmp/ai2cli-phase2-verify-XXXXXX)
cp -r examples/sample-project "$TMP/sample-project"
XDG_CACHE_HOME="$TMP/xdg" node bin/ai2cli.js build "$TMP/sample-project" \
  --apk --out "$TMP/cold.apk" --toolchain .toolchain/buildserver
XDG_CACHE_HOME="$TMP/xdg" node bin/ai2cli.js build "$TMP/sample-project" \
  --apk --out "$TMP/warm.apk" --toolchain .toolchain/buildserver
XDG_CACHE_HOME="$TMP/xdg2" node bin/ai2cli.js build "$TMP/sample-project" \
  --apk --out "$TMP/override.apk" --toolchain .toolchain/buildserver \
  --dex-cache "$TMP/explicit-dex"

# Task 2.2 evaluation (different project, fresh cache vs sample-build cache copy):
node scripts/verify-build.js --project examples/simple-clicker \
  --toolchain .toolchain/buildserver --dex-cache /tmp/ai2cli-phase2-dex-fresh --ext apk
cp -a /tmp/ai2cli-phase0-dex-cache /tmp/ai2cli-phase2-dex-seeded
node scripts/verify-build.js --project examples/simple-clicker \
  --toolchain .toolchain/buildserver --dex-cache /tmp/ai2cli-phase2-dex-seeded --ext apk
```

| Check | Result |
| --- | --- |
| Default cache location | `<xdg>/ai2cli/dex/b91a459fd933f4cb014d6383d74c1b74f065d9b57c14b967029fca79494d5c21/` for the provisioned legacy toolchain; 35 cache files, 6,849,836 bytes |
| Cold APK (empty default cache) | 111.3 s, 3,773,982 bytes, exit 0 |
| Warm APK (same default cache) | 20.3 s, 3,773,982 bytes, exit 0; 5.48x faster (81.8% less time) |
| Explicit `--dex-cache` override | 35 cache files written to the explicit directory (cold 110.6 s, exit 0); the XDG default `dex/` directory was not created |
| Task 2.2 fresh project cache | `examples/simple-clicker` cold: 110,677 ms, 442 entries, verification ok |
| Task 2.2 sample-preseeded cache | Same project with the sample-build cache copied in: 21,265 ms, 442 entries, verification ok; all 35 entries reused with no new files (5.20x faster, 80.8% less time) |
| `npm test` | 189 tests, 187 passed, 2 skipped (Chromium and gated real-build integration), 0 failed |

Task 2.2 was evaluated as beneficial in timing but dropped from this phase for the shipping,
license-gate, and concurrency reasons recorded above. Temporary verification directories were
under `/tmp` and were removed after recording results.

## Phase 3 — Trim The Payload For APK-Only Installs

Purpose: reduce disk/download size beyond removing the duplicate `tools/` tree.

### Task 3.1 — Build a host-specific APK variant

- Files: `scripts/package-toolchain.js`, release workflow, `src/toolchain.js`, `manifest.json`.
- Change: support a `full` variant (host SDK payload includes APK + AAB tools) and an `apk`
  variant whose SDK payload retains only the host platform's aapt/aapt2/zipalign native
  libraries and drops `bundletool.jar`, legacy `dx.jar`, and iOS/PlayerApp resources. The
  OSS `BuildServer.jar` remains a single common artifact. Record the SDK source hashes and
  the exact removed entries in the manifest. Add `ai2cli toolchain install --aab` /
  `--variant full`, make `apk` the default when the variant artifacts are available, and
  keep the capability check authoritative.
- Check: build a real APK with the repacked JAR and verify entry layout, manifest badging,
  signature, and zipalign against the full variant. Confirm `--aab` is rejected before Java
  startup when the installed variant lacks `aab`.

Status: complete (2026-12-26). `scripts/package-toolchain.js` now accepts `--variant apk`
(capabilities `["apk"]`) alongside `full` (`["apk", "aab"]`), keeps the same repackaged
`BuildServer.jar` in both archives, and writes only the variant's required SDK entries to the
external overlay. The `apk` payload keeps `files/android.jar`, `d8.jar`, `apksigner.jar`,
`org.apache.http.legacy.jar`, and host `aapt`/`aapt2`/`zipalign` + native libraries; it drops
`bundletool.jar`, `dx.jar`, and non-host tools and records all 17 source entries/hashes plus
the variant-removed entries with reasons in `manifest.json.sdkPayload`. Unsupported `apk` hosts
are rejected with a message pointing at the `full` variant. `src/toolchain.js` validates that
manifest capabilities exactly match the variant, defaults an unspecified online install to
`apk` when the platform's `apk` archive is published (else `full`), defaults `--from` to the
archive's own variant, and keeps `--variant`/`--aab` explicit. `ai2cli toolchain install --aab`
installs `full` and conflicts with a non-full `--variant`; `--aab` against an `apk`-only install
fails before Java with `ai2cli toolchain install --variant full (or ai2cli toolchain install
--aab)`. Tests cover variant capabilities, packaging overlay entries/removed records, unsupported
hosts, default/explicit install variant selection, CLI `--aab`/`--variant` behavior, fingerprint
differences, and AAB rejection before the runner is invoked.

### Task 3.2 — Dependency trim of `run/lib` (evidence-driven)

- Files: `scripts/package-toolchain.js`, release manifest.
- Change: use class-loading/jdeps evidence and real APK/AAB builds to identify JARs not needed
  by the CLI `Main` path (server/HTTP/mail stacks are candidates). Remove only JARs proven unused
  by both APK and full-variant AAB builds; do not edit upstream class code in this phase.
- Check: both variants pass the parity verifier for sample and extension-containing projects;
  if a JAR cannot be proven removable, leave it and record why. Stop this task if savings are
  below 5 MB.

Status: complete (2026-12-26). Evidence: JVM class-load traces from real sample APK and AAB
builds (union loaded JARs: 13 of 41) plus recursive `jdeps` analysis showed that the
`com.google.appinventor.buildserver.BuildServer` HTTP-server class references the
Grizzly/Jersey/HK2/Jakarta WS stack and only iOS tasks reference `jaxb`/`dd-plist`; none of
those classes load on the CLI `Main` APK/AAB path. 21 JARs (Grizzly, Jersey, HK2,
`jakarta.*`, `jaxb-api`, `stax-api`, `aopalliance-repackaged`, `osgi-resource-locator`,
`mail`, `activation`) are excluded from both variants by the declared `CLI_UNUSED_JARS` list
in `scripts/package-toolchain.js`; their source bytes/SHA-256 are recorded in
`manifest.json.excludedJars` and in the SBOM gate they no longer need coverage because they
are not distributed. Savings: 5,571,667 raw JAR bytes (5.31 MiB); the OSS archive shrank from
46,044,844/46,045,176 bytes to 40,791,601/40,791,774 bytes (5,253,243 / 5,253,402 bytes), above
the 5 MB stop threshold. Left in place (not proven safe or not needed for threshold):
`bcprov`/`bcpkix` (used by `EncryptionUtils`/iOS crypto), `dd-plist` (iOS), `javassist`,
`builder-model`, `CommonConstants`, and `CommonVersion` (unloaded in the sample traces but
possibly used by untested iOS/component paths). No upstream class code was changed. Real
trimmed-toolchain builds succeeded for sample APK, sample AAB, and an extension-containing
project on both variants.

### Task 3.3 — Cross-platform smoke and release matrix

- Files: release workflow, docs.
- Change: publish and smoke-test the supported host variants. Keep unsupported hosts on the
  full variant with a clear message. Update install docs and size claims from measured output.
- Check: on each supported OS/arch, install from the published or local archive, build sample
  APK, run verifier; download and install are offline after acquisition.

Status: complete where feasible (2026-12-26); mac/windows smoke not executed in this
environment. Supported host platforms for the `apk` variant are `linux-x64`, `darwin-x64`,
`darwin-arm64`, and `win32-x64` (matching the native tool payloads in `BuildServer.jar`);
unsupported hosts stay on `full`, and packaging rejects an unsupported `apk` host with an
actionable message. `.github/workflows/toolchain-release.yml` now packages both `apk` and
`full` for all four supported platforms, gates each archive on capabilities/SDK leaks/notice
coverage, deletes local SDK overlays before uploading, and uploads only OSS archives +
checksums. `scripts/toolchain-release.json` declares both variant maps. README, SKILL.md,
THIRD_PARTY_NOTICES.md, and `docs/TOOLCHAIN_LICENSE_REVIEW.md` were updated with variant
behavior, supported hosts, unsupported-host fallback, and measured sizes. Linux-x64 packaging,
install, real APK/AAB builds, verifier checks, and the extension-project build were executed
here; mac/windows host installs/builds were not executed. The public release download path is
still unpopulated in `scripts/toolchain-release.json` (no release run), so the apk default for
online installs is covered by unit tests and local `--from` installs only.

### Phase 3 Results

Commands run on 2026-12-26 (Node v26.13.1, JDK 17.0.20.1 auto-detected, linux-x64, JDK
`/home/jason/android_app/toolchain/jdk17`):

```sh
TMP=$(mktemp -d /tmp/ai2cli-phase3-final-XXXXXX)
node scripts/package-toolchain.js --source .toolchain/buildserver --variant apk \
  --platform linux-x64 --out "$TMP/ai2cli-toolchain-apk-linux-x64.zip" --sdk-out "$TMP/sdk-apk"
node scripts/package-toolchain.js --source .toolchain/buildserver --variant full \
  --platform linux-x64 --out "$TMP/ai2cli-toolchain-full-linux-x64.zip" --sdk-out "$TMP/sdk-full"
XDG_CACHE_HOME="$TMP/xdg-apk" node bin/ai2cli.js toolchain install \
  --from "$TMP/ai2cli-toolchain-apk-linux-x64.zip" --sdk "$TMP/sdk-apk" \
  --dir "$TMP/xdg-apk/ai2cli"
XDG_CACHE_HOME="$TMP/xdg-full" node bin/ai2cli.js toolchain install \
  --from "$TMP/ai2cli-toolchain-full-linux-x64.zip" --sdk "$TMP/sdk-full" \
  --dir "$TMP/xdg-full/ai2cli"
cp -r examples/sample-project "$TMP/sample-project"
XDG_CACHE_HOME="$TMP/xdg-apk" node bin/ai2cli.js build "$TMP/sample-project" \
  --apk --out "$TMP/artifact-apk.apk" --dex-cache "$TMP/dex-cache"
XDG_CACHE_HOME="$TMP/xdg-apk" node bin/ai2cli.js build "$TMP/sample-project" \
  --aab --out "$TMP/artifact.aab" --dex-cache "$TMP/dex-cache"   # expected early failure
XDG_CACHE_HOME="$TMP/xdg-full" node bin/ai2cli.js build "$TMP/sample-project" \
  --aab --out "$TMP/artifact.aab" --dex-cache "$TMP/dex-cache-aab"
node scripts/verify-build.js \
  --toolchain "$TMP/xdg-apk/ai2cli/toolchain/7109052d8fd0dac78c54d3bf711e00d787ea04ce/apk/linux-x64" \
  --sdk-classpath "$TMP/xdg-apk/ai2cli/sdk/directory-<hash>" \
  --android-tools "$TMP/sdk-apk/tools" --dex-cache "$TMP/dex-cache" --ext apk
node scripts/verify-build.js \
  --toolchain "$TMP/xdg-full/ai2cli/toolchain/7109052d8fd0dac78c54d3bf711e00d787ea04ce/full/linux-x64" \
  --sdk-classpath "$TMP/xdg-full/ai2cli/sdk/directory-<hash>" \
  --android-tools "$TMP/sdk-full/tools" --dex-cache "$TMP/dex-cache-aab" --ext aab
npm test
```

| Check | Result |
| --- | --- |
| `apk` OSS archive | 40,791,774 bytes; unpacked 42,188,884 bytes / 62 files; 20 `run/lib/*.jar`; 21 excluded JARs (5,571,667 source bytes); capabilities `["apk"]`; 0 SDK leaks; license gate passed |
| `full` OSS archive | 40,791,601 bytes; unpacked 42,188,307 bytes / 62 files; same 20 JARs / 21 excluded; capabilities `["apk", "aab"]`; same repackaged `BuildServer.jar` SHA-256 `dec08ab2...fca21`; 0 SDK leaks; license gate passed |
| External SDK overlay | `apk`: 8 files / 59,532,160 bytes (android.jar, d8, apksigner, http legacy, linux aapt/aapt2/zipalign/libc++); `full`: 17 files / 108,204,211 bytes; removed apk entries = bundletool, dx, mac/windows tools with reasons recorded |
| Install default | `--from` apk archive with no `--variant` installed `apk/linux-x64` with capabilities `apk`; `--from` full archive installed `full`; explicit `--variant full`/`--aab` installs full; `--aab --variant apk` rejected before install |
| Doctor | `[READY] buildserver toolchain: ... (variant apk, source explicit, capabilities apk; SDK payload: ...)`; core `Result: OK` |
| Real APK (`apk` variant) | 3,773,982 bytes / 442 entries; cold build 110.8 s; warm verify build 20.5 s; `apksigner verify`, `zipalign -c`, `aapt2 dump badging` all pass |
| AAB on `apk`-only install | exit 1 before `Running buildserver` / Java spawn: `Toolchain at ... (variant apk) does not support AAB builds. Install a variant with the "aab" capability: ai2cli toolchain install --variant full (or ai2cli toolchain install --aab)` |
| Real AAB (`full` variant) | CLI build 3,524,023 bytes; verify build 3,524,064 bytes / 425 entries; warm 19.9 s; `bundletool validate` passes |
| Extension-containing project | Compiled a real synthetic extension class into an `.aix` + `component_build_info.json`; trimmed `apk` build produced 3,773,982 bytes / 442 entries with extension class present in `classes.dex` and all APK checks passing; trimmed `full` AAB produced 3,524,095 bytes / 425 entries with `bundletool validate` passing |
| Toolchain on disk | Toolchain dir 42,190,922 bytes (apk) / 42,190,676 bytes (full) including install metadata; toolchain + copied SDK payload ≈ 101.7 MB (`apk`) / ≈ 150.4 MB (`full`) before DEX cache |
| `npm test` | 198 tests, 196 passed, 2 skipped (Chromium and gated real-build integration), 0 failed |

Gaps and honest limits:

- The Success Criteria "toolchain on disk" targets (APK variant ≤ 80 MB, full ≤ 130 MB) are met
  by the unpacked OSS toolchain alone (~42.2 MB) but **not** when the externally supplied SDK
  payload copied into the user cache is counted (~101.7 MB apk / ~150.4 MB full), driven by
  `android.jar` (27.8 MB) and `d8.jar` (21.2 MB). This remains a Phase 4 decision input; no
  claim is made that the 80/130 MB combined target was reached.
- mac (`darwin-x64`/`darwin-arm64`) and Windows (`win32-x64`) packaging/install/build smoke
  was not executed; the release workflow packages those platforms from the same OSS source
  but their host smoke is unverified here.
- The online download/default-`apk` path was not exercised end-to-end because
  `scripts/toolchain-release.json` has no published URLs yet; local `--from` and unit tests
  cover variant selection and checksum/gate behavior.
- No real third-party `.aix` fixture exists in the repository; the extension-containing build
  used a compiled synthetic extension (real class, extension metadata, DEX-verified), not an
  upstream-published extension. Residual unused JARs (`bcprov`/`bcpkix`, `dd-plist`,
  `javassist`, `builder-model`, `CommonConstants`, `CommonVersion`) were kept rather than
  risking untested iOS/crypto/component paths.
- Temporary verification directories were under `/tmp` and were removed after recording these
  results.

## Phase 4 — Conditional Minimal Packager (decision gate only)

This phase is not authorized for implementation by this plan. It starts only if Phases 1–3
miss the APK footprint or cold-build targets, and only after a design review approves the
smaller boundary.

Status: retired — no-go (decision gate closed 2026-12-26). No Phase 4 code, spike, or
implementation was performed.

- First option: keep the upstream compiler classes and trim only the repackaging/resource
  surface further (extends Phase 3). This is lower risk than a fork.
- Second option: a custom orchestrator that calls Kawa → d8 → aapt2 link → zipalign →
  apksigner without the upstream `Main`/server wrapper. It must reproduce manifest merging,
  component permissions/activities, extension JARs, assets, multi-dex, keystore injection,
  and AAB behavior.
- Gate evidence required: the parity harness from Phase 0 compares manifest badging, ZIP entry
  layout, DEX class set, resource table, permissions/components, and signing verification
  between legacy upstream and the candidate for sample, multi-screen, asset-heavy, and
  extension projects. Any unexplained difference blocks adoption.
- Timebox a spike and record go/no-go; do not replace the upstream backend until parity and
  install/launch smoke tests pass and the size/time gain justifies maintaining a compiler fork.

### Phase 4 Decision (2026-12-26)

Decision: **no-go** for the custom minimal packager, and **no-go** for further Phase 3-style
compiler/resource trimming as a reason to fork. Phase 4 is retired with the revisit triggers
below. The upstream `Main`/`ProjectBuilder` remains the canonical backend for both variants.

Evidence:

- **Dropping the upstream JAR does not remove the payload.** Stripping `files/android.jar` and
  `tools/**` from the pinned 110,727,872-byte `BuildServer.jar` removes 108,204,211 unpacked
  bytes and leaves a 30,428,662-byte repackaged JAR with 252 entries. Only ~572,363 bytes of
  `com/**` class code is buildserver-wrapper code; ~43,859,868 bytes unpacked is `files/**`
  Kawa/runtime/component/JAR resources (including 18,333,584 bytes of Android-target WebRTC
  `.so` files, kawa, guava, AndroidRuntime, and component libraries). A parity-preserving
  packager still needs those inputs. Replacing `Main` removes at most the wrapper classes,
  not the 30.4 MB JAR.
- **Residual OSS trimming is below its stop threshold.** The 20 included `run/lib` JARs total
  122,093,344 bytes on disk, of which `BuildServer.jar` is 110,727,872; the other 19 JARs
  total 11,365,472. The only residual trim candidates left by Task 3.2 (`bcprov`, `bcpkix`,
  `javassist`, `dd-plist`, `builder-model`, `CommonConstants`, `CommonVersion`) total
  4,075,292 bytes — below the task's 5 MB stop threshold and not proven safe on untested
  iOS/crypto/component paths. Removing component/runtime resources instead would silently
  drop supported components and break parity.
- **The combined on-disk target is missed because of the external Android SDK payload, not
  the upstream compiler.** The `apk` payload is 59,532,160 bytes: `android.jar` 27,768,026 +
  `d8.jar` 21,189,014 = 48,957,040 before any host tool or signing JAR; `aapt2`/`aapt`/
  `zipalign`/`libc++` (9,199,984) + `apksigner.jar` (1,074,241) +
  `org.apache.http.legacy.jar` (300,895) bring it to 59,532,160. Any implementation still
  needs `android.jar` to compile, `d8` to dex, and `aapt2`/`zipalign`/`apksigner` to package
  and sign, plus Kawa/runtime/component inputs. Even after dropping the optional legacy
  `aapt` and http-legacy runtime, the external part is still ~57.7 MB, leaving ~22 MB of the
  ≤80 MB budget for the entire OSS toolchain (currently 42.2 MB). For `full`,
  `bundletool.jar` alone adds 26,723,056 bytes; the external payload is 108,204,211 bytes and
  cannot fit the ≤130 MB combined target with the required OSS payload. Replacing `Main`
  cannot reach either combined target unless the external SDK itself is reduced/excluded
  from the count or component/runtime coverage is dropped.
- **Timing already meets the warm-rebuild goal and the wrapper is not the dominant cost.**
  Phase 3 measured warm rebuilds at ~20.5 s for the sample APK and ~19.9 s for AAB versus
  88–111 s cold (5–5.5x faster, well over the ≥25% target). Kawa, d8, and aapt2 remain the
  dominant steps and are external to the wrapper. No timeboxed spike was run because the size
  arithmetic shows no material gain, no design review approved a smaller boundary, and no
  evidence supports a time gain that would justify a second compiler owner.
- **Parity and maintenance cost is high.** The Phase 0 verifier compares artifact bytes/entries
  and runs `apksigner`/`zipalign`/`aapt2` badging/`bundletool`; it does not yet compare full
  DEX class sets, resource tables, permissions/components, or entry-layout equivalence across
  sample, multi-screen, asset-heavy, and real-extension fixtures. Building that comparator
  and maintaining a fork across upstream/SDK changes would be substantial ongoing cost for
  the near-zero wrapper savings above. License constraints are unchanged (upstream classes
  are Apache-2.0; SDK binaries remain external), but a fork would add a new parity and
  license review surface with no footprint benefit.
- **Lower-risk Phase 3 extension is also no-go here.** Further `run/lib` trim saves <5 MB and
  risks untested paths; trimming the resource surface breaks component coverage/parity. A
  separate footprint follow-up is noted, not authorized by this decision: `prepareSdkPayload`
  currently copies the SDK payload into the ai2cli cache even when an existing local SDK is
  used; referencing or hardlinking those files in place could avoid up to 59.5 MB (`apk`) /
  108.2 MB (`full`) of duplicate ai2cli-owned bytes without touching the compiler. It does
  not reduce the required SDK footprint and needs its own validation/tests, so defer it
  unless the ≤80/≤130 MB combined target remains a hard release gate.

Revisit triggers (any one requires a new decision and design review; this plan does not
authorize implementation):

1. A measured candidate packager passes full parity for sample, multi-screen, asset-heavy,
   and extension projects (DEX class set, resource table, badging, permissions/components,
   ZIP layout, signing, and install/launch smoke) and shows a material footprint or
   cold-build gain that justifies a second compiler owner.
2. The external SDK payload can be materially reduced (for example, an approved smaller
   compile-only `android.jar`/d8 distribution) or is no longer counted toward the toolchain
   footprint, changing the arithmetic above.
3. Upstream `Main`/BuildServer becomes unavailable, unmaintained, or incompatible with the
   supported JDK/SDK, making replacement a maintenance necessity rather than an optimization.
4. A supported component-payload split (all components still available offline, with parity)
   is approved as a product change, enabling per-project resource selection without silently
   dropping components.

## Verification

Run after each relevant task:

1. `npm test` — existing suite plus new toolchain tests; baseline expectation is 150 passing,
   1 skipped (Chromium unavailable), 0 failing on 2026-12-26.
2. `node scripts/verify-build.js --toolchain <legacy> --project examples/sample-project --ext apk`
   and `--ext aab` — baseline parity artifacts and duration.
3. `node bin/ai2cli.js toolchain install --from <archive>` into a clean temp cache, then
   `node bin/ai2cli.js doctor` and `node bin/ai2cli.js build <copy-of-sample> --apk --out ...`.
4. Repeat the build with the same caches to measure warm performance; repeat with networking
   disabled to prove offline operation.
5. Compare built APK/AAB facts with the legacy path: ZIP entries, `aapt2 dump badging`, DEX
   contents/classes, `apksigner verify`, and `zipalign -c`. Install/launch on a device or
   emulator when available; record the device result separately.
6. Measure unpacked/archive bytes and document them against the Success Criteria. Remove
   temporary installs/caches created by the verification.

The plan is complete when a clean machine with only Node and a JDK can install the `apk`
variant, build a sample APK offline, pass all unit tests, pass the parity checks, and report
the measured footprint and warm/cold timings; and when the AAB path still works with the full
variant or fails early with an actionable install command.

## Risks And Decision Gates

- **Android SDK redistribution.** The license review is complete: the upstream-built toolchain
  archive is not cleared because it contains `android.jar` and SDK build tools. Phases 1 and 3
  must follow the split (OSS archive + external SDK payload) and must not publish SDK binaries.
- **JAR repackaging correctness.** Removing embedded resources could break a code path that
  expects them. Mitigation: keep the full variant as the reference, verify both APK and AAB
  paths, and record removed entries in the manifest.
- **Cache correctness across upgrades.** Upstream keys entries by input content, not d8
  version. Toolchain-scoped default paths prevent stale cross-version reuse; explicit user
  caches remain the user's responsibility.
- **Concurrent first builds.** Upstream pre-dex cache writes are synchronized in one JVM, not
  across processes. Task 2.2 verifies or mitigates this before pre-seeding is enabled.
- **Platform differences.** Host-specific variants and executable permissions must be tested
  on each supported platform; unsupported platforms stay on the full variant.
- **Scope creep into a compiler rewrite.** The custom packager is a conditional spike, not an
  assumed replacement. If parity is not established, the upstream backend stays canonical.

## Retirement

- User-facing instructions for `scripts/provision-buildserver.sh` are replaced by
  `ai2cli toolchain install`; the shell script remains the maintainer/source-reproducibility
  path and is not deleted.
- The legacy `<repo>/.toolchain/buildserver` fallback remains until a release has documented
  the new install path and doctor reports it as legacy; remove it only after that migration
  window, not in this plan's initial tasks.
- The repository-default `.toolchain/dex-cache` path is retired from defaults once the
  user-cache path lands; tests assert the new default and explicit overrides still work.
- Phase 3's duplicate `tools/` staging is retired from release artifacts immediately; source
  provisioning may still stage it for inspection if the packaging manifest records that it is
  not used at runtime.

## Execution Route

Inline execution is preferred for the first slice because the tasks share the toolchain
resolver and packaging manifest. After Task 1.2, Phase 1 docs/tests and Phase 2 cache work can
be split into bounded independent tasks if parallel capacity is available; Phase 3 repackaging
depends on Phase 1 packaging. Phase 4 is gated and must not start from this plan alone.
