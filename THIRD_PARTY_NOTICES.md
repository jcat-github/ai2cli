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
- Component-level notices for the externally supplied SDK payload (`d8` BSD/Apache/MIT terms,
  `bundletool` LICENSE/NOTICE, `apksigner` Apache-2.0 with AOSP attribution, and the
  `aapt`/`aapt2`/`zipalign` native-tool licenses) are bundled under
  `scripts/toolchain-licenses/sdk/` and included in the toolchain archive's `licenses/sdk/`.
- Redistribution status and the recorded split sign-off are in
  [`docs/TOOLCHAIN_LICENSE_REVIEW.md`](docs/TOOLCHAIN_LICENSE_REVIEW.md).

## OSS toolchain archive (`scripts/package-toolchain.js`)

- The distributable toolchain archive contains only OSS-licensed files:
  `run/lib/BuildServer.jar` repackaged without `/files/android.jar` or `/tools/**`, the
  remaining OSS `run/lib/*.jar` files, `licenses/`, and `manifest.json`.
- `scripts/package-toolchain.js` strips the Android SDK resources from `BuildServer.jar`
  into a separate external SDK classpath directory (`files/android.jar` and `tools/**`) and
  records their hashes in `manifest.json` under `sdkPayload`. The stripped entries are not
  written into the OSS archive.
- Every included JAR has a catalog entry in `scripts/toolchain-licenses.json` and a
  generated per-JAR SBOM/notice bundle at `licenses/SBOM.json` and `licenses/jars/`. Packaging
  fails when an included JAR lacks license/notice coverage, when a catalog license text is
  missing, or when any Android SDK binary (`android.jar`, `d8`, `apksigner`, `bundletool`,
  `dx.jar`, `aapt`/`aapt2`, `zipalign`, native SDK libraries) is detected in the archive.
- License texts used by the catalog live in `scripts/toolchain-licenses/` and are copied into
  each archive's `licenses/` tree. `licenses/appinventor-LICENSE.txt` retains the upstream
  Apache-2.0 notice.
- Measured output from the provisioned pinned toolchain
  (`7109052d8fd0dac78c54d3bf711e00d787ea04ce`): archive 46,044,844 bytes, unpacked
  48,686,497 bytes across 135 files; 41 JARs covered; 0 missing notices or SDK leaks.
  The repackaged `BuildServer.jar` is 30,428,662 bytes
  (SHA-256 `dec08ab2bd9634d7105e7fd9196ab9a9f1402fa42a73cd90260ba32dbe5fca21`), down from the
  110,727,872-byte source JAR (SHA-256
  `6c8a9cfeebf5a7f8b449eac211e7f0c1f60cf4e37fc5b63d9a52375d3a30213e`); 17 SDK resources totaling
  108,204,211 bytes moved to the external overlay.
- Verified with a real build against the extracted OSS archive plus the external SDK classpath
  overlay: APK 3,773,982 bytes / 442 entries (apksigner, zipalign, aapt2 checks pass); AAB
  3,524,056 bytes / 425 entries (bundletool validate passes), matching the Phase 0 entry counts
  and within the baseline AAB size variation caused by ephemeral debug keystores.

## AI2 Companion / Test in Web

This repository does not vendor or redistribute the MIT AI2 Companion APK, MIT branding, or the
non-public Test-in-Web runtime. The user installs the Companion separately for preview testing.
