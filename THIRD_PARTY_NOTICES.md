# Third-Party Notices

`ai2cli` uses or provisions the following third-party components.

## MIT App Inventor sources (`mit-cml/appinventor-sources`)

- Repository: <https://github.com/mit-cml/appinventor-sources>
- Pinned commit: `7109052d8fd0dac78c54d3bf711e00d787ea04ce` (short: `7109052`)
- License: Apache License, Version 2.0.
- Vendored files under `vendor/appinventor/` include compiled Blockly/editor assets,
  `simple_components.json`, `simple_components_build_info.json`, `component-types.js`,
  message catalogs, plugin bundles, and source references copied from the pinned commit.
  They retain the upstream license at `vendor/appinventor/LICENSE` (see
  `vendor/UPSTREAM.md` for provenance and `vendor/appinventor/manifest.json` for the
  asset list).
- The pinned upstream Java buildserver (`appinventor/buildserver`) is compiled locally by
  `scripts/provision-buildserver.sh` into the gitignored `.toolchain/buildserver/run/lib/`; the
  upstream LICENSE is staged at `.toolchain/buildserver/licenses/appinventor-LICENSE.txt`.

Search/review the staged `manifest.json` for the exact staged JAR/tool list and hashes. The
gitignored `.toolchain/` directory is local build output and must not be committed or
redistributed without the upstream license notices.

## Blockly

- Upstream project: <https://github.com/google/blockly> (App Inventor uses the modified
  `mit-cml/blockly` fork bundled under `appinventor/lib/blockly/` in
  `mit-cml/appinventor-sources`).
- Vendored Blockly version: `13.5.1` (see `vendor/appinventor/manifest.json`).
- License: Apache License, Version 2.0. The vendored reference copy
  `vendor/appinventor/src/blockly/blockly_compressed.js`, the compiled
  `vendor/appinventor/blockly-all.js`, and the Blockly plugin files under
  `vendor/appinventor/plugins/` are covered by the upstream Apache-2.0 license retained at
  `vendor/appinventor/LICENSE`.

## Android SDK build tools

- The release-build path uses Android SDK build tools and platform files from the pinned
  MIT App Inventor tree (`appinventor/lib/android/tools/`: `aapt2`, `d8`, `apksigner`,
  `zipalign`, `bundletool`; `appinventor/lib/android/android-36/android.jar`).
- These files are **not vendored in this repository** and are **not redistributed by ai2cli**.
  `scripts/provision-buildserver.sh` stages them locally into the gitignored
  `.toolchain/buildserver/tools/` and copies the upstream Android SDK license notice to
  `.toolchain/buildserver/licenses/android-sdk-LICENSE.txt`.
- The Android SDK tools remain subject to the Android SDK License Agreement and their
  upstream notices. Published ai2cli toolchain archives exclude them; the build needs the SDK
  payload supplied separately from an existing local Android SDK, from Google's official SDK
  repository after the user accepts the Android SDK License, or from a user-provided archive.
  When no SDK source is supplied, an interactive `ai2cli toolchain install` shows the Android
  SDK License notice and prompts `Accept Android SDK License? [y/N]` (default No); only an
  explicit `y` runs `sdkmanager`. `--accept-android-sdk-license` is the non-interactive/CI form,
  and a non-TTY install without it fails instead of downloading SDK components.
- Component-level notices for the externally supplied SDK payload (`d8` BSD/Apache/MIT terms,
  `bundletool` LICENSE/NOTICE, `apksigner` Apache-2.0 with AOSP attribution, and the
  `aapt`/`aapt2`/`zipalign` native-tool licenses) are bundled under
  `scripts/toolchain-licenses/sdk/` and included in the toolchain archive's `licenses/sdk/`.
- Redistribution status and the recorded split sign-off are in
  [`docs/TOOLCHAIN_LICENSE_REVIEW.md`](docs/TOOLCHAIN_LICENSE_REVIEW.md).

## OSS toolchain archive (`scripts/package-toolchain.js`)

- The distributable toolchain archive contains only OSS-licensed files:
  `run/lib/BuildServer.jar` repackaged without `/files/android.jar` or `/tools/**`, the
  remaining OSS `run/lib/*.jar` files, `licenses/`, and `manifest.json`. Both the `apk` and
  `full` variants share the same repackaged `BuildServer.jar`.
- Dependency trim: 21 `run/lib` JARs from the buildserver HTTP-server, iOS, and mail stacks
  are excluded from both variants. They are not loaded by real CLI APK or full-variant AAB
  builds (verified by JVM class-load traces and `jdeps`); their source hashes are recorded
  in `manifest.json` under `excludedJars`. The archive still carries component notices under
  `licenses/sdk/` for the externally supplied SDK payload, including `bundletool` and `d8`
  notices for the `full` variant.
- `scripts/package-toolchain.js` strips the Android SDK resources from `BuildServer.jar`
  into a separate external SDK classpath directory (`files/android.jar` and `tools/**`) and
  records their source hashes and variant-removed entries in `manifest.json` under
  `sdkPayload`. The `apk` variant keeps only `files/android.jar`, `d8.jar`, `apksigner.jar`,
  `org.apache.http.legacy.jar`, and the host `aapt`/`aapt2`/`zipalign` + native libraries in
  its external payload, dropping `bundletool.jar`, `dx.jar`, and non-host platform tools. The
  stripped entries are not written into the OSS archive.
- Every included JAR has a catalog entry in `scripts/toolchain-licenses.json` and a
  generated per-JAR SBOM/notice bundle at `licenses/SBOM.json` and `licenses/jars/`. Packaging
  fails when an included JAR lacks license/notice coverage, when a catalog license text is
  missing, or when any Android SDK binary (`android.jar`, `d8`, `apksigner`, `bundletool`,
  `dx.jar`, `aapt`/`aapt2`, `zipalign`, native SDK libraries) is detected in the archive.
- License texts used by the catalog live in `scripts/toolchain-licenses/` and are copied into
  each archive's `licenses/` tree. `licenses/appinventor-LICENSE.txt` retains the upstream
  Apache-2.0 notice.
- Measured output from the provisioned pinned toolchain
  (`7109052d8fd0dac78c54d3bf711e00d787ea04ce`, linux-x64): `apk` archive 40,791,774 bytes,
  unpacked 42,188,884 bytes across 62 files; `full` archive 40,791,601 bytes, unpacked
  42,188,307 bytes across 62 files; 20 JARs covered in each archive; 0 missing notices or
  SDK leaks. The external SDK payload is 59,532,160 bytes / 8 files (`apk`) and
  108,204,211 bytes / 17 files (`full`).
  Archive bytes and archive SHA-256 vary slightly between runs because packaging embeds
  `generatedAt` and ZIP timestamps; the per-file manifest hashes identify the actual contents.
  The repackaged `BuildServer.jar` is 30,428,662 bytes
  (SHA-256 `dec08ab2bd9634d7105e7fd9196ab9a9f1402fa42a73cd90260ba32dbe5fca21`), down from the
  110,727,872-byte source JAR (SHA-256
  `6c8a9cfeebf5a7f8b449eac211e7f0c1f60cf4e37fc5b63d9a52375d3a30213e`); 17 SDK resources totaling
  108,204,211 bytes moved to the external overlay.
- Verified with a real build against the extracted OSS archive plus the external SDK classpath
  overlay: APK 3,773,982 bytes / 442 entries (apksigner, zipalign, aapt2 checks pass); AAB
  3,524,064 bytes / 425 entries (bundletool validate passes), matching the Phase 0 entry
  counts and within the baseline AAB size variation caused by ephemeral debug keystores.
  A real extension-containing project (compiled synthetic extension class in DEX) passed the
  same APK and AAB checks with the trimmed toolchains.

## AI2 Companion / Test in Web

This repository does not vendor or redistribute the MIT AI2 Companion APK, MIT branding, or the
non-public Test-in-Web runtime. The user installs the Companion separately for preview testing.
