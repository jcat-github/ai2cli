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
- These files are **not vendored in this repository**. `scripts/provision-buildserver.sh`
  downloads/stages them locally into the gitignored `.toolchain/buildserver/tools/` and
  copies the upstream Android SDK license notice to
  `.toolchain/buildserver/licenses/android-sdk-LICENSE.txt`.
- The Android SDK tools remain subject to the Android SDK License Agreement and their
  upstream notices; do not redistribute the staged `.toolchain/` contents without them.

## AI2 Companion / Test in Web

This repository does not vendor or redistribute the MIT AI2 Companion APK, MIT branding, or the
non-public Test-in-Web runtime. The user installs the Companion separately for preview testing.
