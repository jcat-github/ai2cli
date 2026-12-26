# Toolchain Redistribution License Review

Date: 2026-12-26
Review target: `docs/aegis/plans/2026-12-26-lightweight-apk-build.md`, Task 1.4
Decision: **Gate not cleared for the original upstream-built toolchain archive; the split
OSS-only archive passes the packaging gate implemented in Tasks 1.1 and 1.4 (see
Post-Split Verification below). The external Android SDK payload remains excluded from
ai2cli release assets.**

This is a compliance assessment based on the license files and build artifacts present in the
workspace, not legal advice. A public release should receive counsel sign-off, especially for
the Android SDK components.

## Scope And Evidence

The proposed prebuilt toolchain is the output of `scripts/provision-buildserver.sh`: the pinned
MIT App Inventor buildserver (`7109052d8fd0dac78c54d3bf711e00d787ea04ce`) plus Android SDK
components copied from the upstream tree into `run/lib/BuildServer.jar` and the staged `tools/`
directory.

Inspected evidence:

- `.toolchain/buildserver/licenses/appinventor-LICENSE.txt` — Apache License 2.0; identical
  (SHA-256 `cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30`) to the upstream
  repository root `LICENSE`.
- `.toolchain/buildserver/licenses/android-sdk-LICENSE.txt` — Android Software Development Kit
  Terms and Conditions; identical (SHA-256
  `29714c52481af51064f56bca49bfbbec4d1004eadfc82415fc35bd200bee4e3c`) to the upstream
  `appinventor/lib/android/LICENSE` that covers `android-36/android.jar` and the build-tools
  directory.
- Upstream `appinventor/buildserver/build.xml` copies `android.jar`, `d8.jar`, `apksigner.jar`,
  `bundletool.jar`, `dx.jar`, `org.apache.http.legacy.jar`, and host `aapt`/`aapt2`/`zipalign`
  binaries into `BuildServer.jar` under `/files/` and `/tools/`.
- Upstream `context/Resources.java` loads those files with
  `Compiler.class.getResource("/files/android.jar")` and `/tools/...`; they are runtime
  resources of the JAR, not an optional or removable-on-use artifact.
- Observed component license evidence:
  - `d8.jar` contains a `LICENSE` file: R8 non-library code is 3-Clause BSD, with bundled
    libraries under Apache-2.0, BSD, and MIT terms.
  - `bundletool.jar` contains `LICENSE` and `NOTICE` files, including bundled OSS notices.
  - `apksigner.jar` contains no license file; upstream `platform/tools/apksig/LICENSE` is
    Apache-2.0 with an AOSP copyright header.
  - `android.jar` contains `NOTICES/libcore-NOTICES.txt` but no top-level license asserting
    that the packaged platform API stubs are open-source licensed.
  - Staged native binaries `aapt`, `aapt2`, `zipalign`, `libc++.so`, and `libwinpthread-1.dll`
    have no accompanying license files in the staged tree. `aapt2` reports version
    `2.19-11948202`; `aapt` reports `v0.2-11948202`; `zipalign` prints an AOSP copyright line.
  - Many `run/lib` JARs contain their own license/notice entries; others do not.

## Decisive SDK Terms

The Android SDK license states:

- **3.3**: except where required by applicable third-party licenses, you may not copy, modify,
  adapt, redistribute, decompile, reverse engineer, disassemble, or create derivative works of
  the SDK or any part of the SDK.
- **3.4**: use, reproduction, and distribution of SDK components licensed under an open-source
  license are governed solely by that open-source license, not the SDK license.

Therefore:

1. Components that are clearly OSS (Apache-2.0, BSD, MIT, etc.) may be redistributed under
   those terms, provided all required license and notice files are included.
2. SDK components without an established OSS license, or with incomplete notice evidence,
   cannot be redistributed under the SDK license.
3. The SDK text itself is not permission to publish a mirror of SDK build tools or platform
   files.

## Component Assessment

| Component | License basis found | Redistribution assessment |
| --- | --- | --- |
| MIT App Inventor buildserver classes and files | Apache-2.0 (`appinventor-LICENSE.txt`) | Cleared in principle with the Apache license and attribution. Repackaging or modification should preserve notices and record provenance. |
| `Run/lib` third-party JARs (Jersey, Grizzly, HK2, Guice, Guava, Bouncy Castle, SDK libraries, etc.) | Mixed OSS; many carry embedded license/notice files | Not cleared by a single blanket review. Need a per-JAR SBOM and notice bundle before publishing any archive containing them. |
| `d8.jar` | R8 3-Clause BSD plus bundled Apache/BSD/MIT libraries; jar has `LICENSE` | Conditionally cleared if the jar is unmodified and its `LICENSE` (and any `NOTICE`) remains included. |
| `bundletool.jar` (1.7.1) | Bundled `LICENSE`/`NOTICE` with OSS terms | Conditionally cleared if shipped unmodified with its license/notice files. |
| `apksigner.jar` | AOSP `platform/tools/apksig` Apache-2.0; no license inside the jar | Conditionally cleared for OSS redistribution if the Apache-2.0 license and AOSP copyright notice are added. |
| `aapt`/`aapt2`/`zipalign` native binaries | AOSP projects, generally Apache-2.0, plus native third-party libraries; no license files staged | Not cleared until component-level licenses and notices are confirmed and shipped. |
| `android.jar` (platform 36) | Packaged Android platform API stubs covered by `lib/android/LICENSE` (Android SDK License) | **Not cleared for redistribution.** No OSS license notice establishes that the packaged stubs are redistributable. |
| `org.apache.http.legacy.jar` | Apache HTTP legacy, Apache-2.0 provenance | Conditionally cleared with notice; low value and can be dropped from the APK-only payload. |
| `dx.jar` | Legacy AOSP dx; no license inside | Obsolete for the current pipeline. Exclude it from release archives rather than relying on a notice. |
| Android SDK library JARs (`sdklib.jar`, `common`, `builder`, `builder-model`, `sdk-common`, `layoutlib-api`) | Android tools libraries; Apache-2.0 provenance likely but notice incomplete | Need per-artifact source/provenance confirmation and notices before redistribution. |

## Gate Decision

**The proposed "download the upstream-built toolchain archive and extract it" approach does not
pass the license gate as written.**

The reason is not only the duplicate `tools/` directory. `BuildServer.jar` itself embeds
`android.jar` and the Android build-tool resources. Removing the duplicate `tools/` tree from
the archive would reduce size, but the remaining `BuildServer.jar` would still redistribute
SDK components, including the specifically problematic `android.jar`.

The buildserver's own resource loading confirms that the SDK files are functional runtime
inputs; they are not incidental files that can simply be omitted from the archive without
either repackaging the JAR or fetching them on the user's machine.

## Required Design Change

The lightweight install can still remove git and Ant, but the toolchain must be split by
license source:

1. **OSS artifact (published by ai2cli).** A repackaged `BuildServer.jar` that retains the MIT
   App Inventor code and its Apache-2.0/OSS runtime JARs, but excludes SDK resources:
   `/files/android.jar`, `/tools/d8.jar`, `/tools/apksigner.jar`, `/tools/bundletool.jar`,
   `/tools/dx.jar`, `/tools/org.apache.http.legacy.jar`, and the host `aapt`/`aapt2`/`zipalign`
   and platform libraries. The loader must fall back to an external SDK resource directory on
   the classpath (test this first; Java resource lookup can fall through to later classpath
   entries only if the JAR no longer contains the resource). Include the App Inventor
   license/NOTICE and a complete SBOM/notice bundle for the remaining JARs.
2. **SDK payload (not redistributed by ai2cli).** The installer obtains the required Android
   SDK pieces in one of these ways:
   - from an existing local Android SDK (`ANDROID_HOME`/`ANDROID_SDK_ROOT`), or
   - from Google's official SDK repository after the user accepts the Android SDK License
     (for example through `sdkmanager`), or
   - from a user-provided local archive.
   The installer records the source and checksums but does not mirror the SDK components in the
   ai2cli release asset.
3. **Toolchain manifest.** Record the split: OSS artifact hashes, SDK payload source/version
   hashes, capabilities, and the license-acceptance step. Keep `apk`/`full` variant metadata
   as planned.
4. **Fallback if the split cannot be made to work.** Keep user-side provisioning as the
   compliant path: fetch from the pinned upstream repository and build locally, so no SDK
   binaries are redistributed by ai2cli. This costs git and Ant but avoids the gate.

The `tools/` directory removal from the release archive remains correct and should proceed in
the OSS-only packaging work. It does not, by itself, clear the gate.

## Follow-Up Verification

- Repackage `BuildServer.jar` without SDK resources and prove a real APK build works with the
  SDK files supplied through an external classpath directory.
- Generate a per-JAR license/notice bundle for every artifact included in the published OSS
  archive; fail packaging if a notice is missing.
- Confirm whether any additional OSS exception applies to `android.jar`; until then, exclude it
  from ai2cli-hosted downloads and require the SDK path above.
- Re-run the license review after the split, with a recorded sign-off and a check that the
  release workflow contains no Android SDK binary assets.
- Keep `THIRD_PARTY_NOTICES.md` synchronized with the split sources and license texts.

## Post-Split Verification (Tasks 1.1 and 1.4)

Implemented `scripts/package-toolchain.js` with the per-JAR license catalog
`scripts/toolchain-licenses.json` and committed license/notice texts under
`scripts/toolchain-licenses/`.

### Packaging result

Command:

```sh
node scripts/package-toolchain.js --source .toolchain/buildserver \
  --out /tmp/ai2cli-pkg-out/toolchain.zip --sdk-out /tmp/ai2cli-sdk-overlay
```

| Fact | Result |
| --- | --- |
| Source `BuildServer.jar` | 110,727,872 bytes, SHA-256 `6c8a9cfeebf5a7f8b449eac211e7f0c1f60cf4e37fc5b63d9a52375d3a30213e` |
| Repackaged `BuildServer.jar` | 30,428,662 bytes, SHA-256 `dec08ab2bd9634d7105e7fd9196ab9a9f1402fa42a73cd90260ba32dbe5fca21` |
| Stripped SDK resources | 17 entries, 108,204,211 bytes (`files/android.jar` + `tools/**`) |
| OSS archive | 46,044,844 bytes, SHA-256 `d8c0963b9c65dad6f5a1e247f60dc56edff48f60fc9333047886c4e38f408b76` |
| Unpacked OSS toolchain | 48,686,497 bytes, 135 files, 41 `run/lib/*.jar` |
| License/notice bundle | 93 license/notice files under `licenses/`, including `licenses/SBOM.json` |
| License gate | 41/41 included JARs covered; 0 missing notices; 0 SDK leaks |
| Staged `tools/` check | Absent from the OSS archive; external overlay contains only the stripped SDK resources |

The repackaged JAR removes exactly `files/android.jar` and all `tools/**` entries while keeping
the App Inventor classes and `/files` runtime/component resources. The stripped bytes are
written only to the external SDK classpath overlay (`files/android.jar` and `tools/**`) and
their hashes are recorded in `manifest.json.sdkPayload.entries`. The archive's
`manifest.json` records `variant: full`, `platform: linux-x64`, `capabilities: ["apk",
"aab"]`, upstream commit `7109052d8fd0dac78c54d3bf711e00d787ea04ce`, the source and repackaged
`BuildServer.jar` hashes, the full file list with SHA-256 hashes, the removed entry list, the
per-JAR license gate status, and the required external SDK payload metadata.

Archive bytes and archive SHA-256 vary slightly between packaging runs because `generatedAt`
and ZIP timestamps are embedded; the manifest's per-file SHA-256 records identify the actual
content, and the release workflow records the checksum of the published archive it uploads.

### Real-build parity with the split

Extracted the OSS archive to a temporary directory and ran:

```sh
node scripts/verify-build.js --toolchain <extracted-oss-dir> \
  --sdk-classpath <external-sdk-overlay> \
  --android-tools <external-sdk-overlay>/tools \
  --dex-cache <temp-cache> --ext apk
```

(and the same with `--ext aab`).

| Format | Artifact bytes | Entries | Optional checks |
| --- | ---: | ---: | --- |
| APK | 3,773,982 | 442 | `apksigner verify`, `zipalign -c`, `aapt2 dump badging` pass |
| AAB | 3,524,056 | 425 | `bundletool validate` passes |

The APK matches the Phase 0 baseline exactly (bytes and entries). The AAB matches the Phase 0
entry count; repeated runs measured 3,524,051 and 3,524,056 bytes, within the known
ephemeral-debug-keystore variation around the recorded baseline values (3,524,023 / 3,524,052).
`run/lib/BuildServer.jar` is present in the
extracted archive, the extracted tree has no `tools/` directory and no `android.jar`, `d8`,
`apksigner`, `bundletool`, `dx.jar`, `aapt`/`aapt2`, `zipalign`, `libc++.so`, or
`libwinpthread-1.dll` files, and resource lookup for `/files/android.jar` and `/tools/**`
resolves through the external classpath directory.

### Gate disposition

- **OSS toolchain archive:** cleared for the split packaging path on the recorded evidence,
  conditional on the packaging gate continuing to fail on missing notices or SDK leaks and on
  preserving the bundled license/notice files. This is a compliance engineering record, not
  legal advice; a public release should still receive counsel sign-off.
- **External Android SDK payload:** not redistributed by ai2cli. The Android SDK License remains
  with the user's SDK source (existing local SDK, official SDK repository after acceptance, or
  user-provided archive). Component notices for `d8`, `bundletool`, `apksigner`, and the native
  SDK tools are included under `licenses/sdk/` for the separately supplied payload.
- **License acceptance UX:** when an install needs SDK components and no `--sdk` or
  `ANDROID_HOME`/`ANDROID_SDK_ROOT` source is present, an interactive terminal shows the Android
  SDK License notice and asks `Accept Android SDK License? [y/N]` (default No). Only an explicit
  `y` proceeds to `sdkmanager` and Google's official SDK repository. `--accept-android-sdk-license`
  exists for non-interactive/CI installs; without it, a non-TTY install fails with an actionable
  message. No SDK binary is bundled or mirrored by ai2cli in either path.
- **Residual note:** native SDK tool component-level licenses for `aapt`/`aapt2`/`zipalign`,
  `libc++.so`, and `libwinpthread-1.dll` remain documented by AOSP/LLVM/mingw-w64 provenance
  notices rather than extracted per-binary license files; this does not affect the OSS archive
  because those binaries are not included.

## Phase 3 Variant And Dependency-Trim Re-Verification (2026-12-26)

The split design is unchanged; Phase 3 adds an `apk` variant and trims unused runtime JARs.

- Both variants publish the same repackaged OSS `BuildServer.jar`
  (SHA-256 `dec08ab2bd9634d7105e7fd9196ab9a9f1402fa42a73cd90260ba32dbe5fca21`). The
  `apk` archive declares `capabilities: ["apk"]`; the `full` archive declares
  `capabilities: ["apk", "aab"]`.
- The `apk` external SDK payload keeps only `files/android.jar`, `tools/d8.jar`,
  `tools/apksigner.jar`, `tools/org.apache.http.legacy.jar`, and the host platform
  `tools/<host>/` aapt/aapt2/zipalign binaries plus native libraries. It drops
  `tools/bundletool.jar`, legacy `tools/dx.jar`, and non-host platform tools; every dropped
  source entry's path, byte count, and SHA-256 is recorded in `manifest.json` under
  `sdkPayload.removedEntries`, and all 17 source SDK entries are hashed under
  `sdkPayload.sourceEntries`.
- 21 unused `run/lib` JARs (buildserver HTTP-server, iOS/XML, and mail stacks) are excluded
  from both variants after JVM class-load traces and recursive `jdeps` evidence on real APK
  and AAB builds; their source hashes are recorded in `manifest.json` under `excludedJars`.
  No upstream class code was edited and no Android SDK binary was added.
- The license gate still passes: packaging refuses SDK binary leaks or missing per-JAR
  coverage for the 20 included JARs, and the released archives contain no `tools/`,
  `android.jar`, `d8`/`apksigner`/`bundletool`/`dx` JARs, `aapt`/`aapt2`/`zipalign`, or native
  SDK libraries. SDK component notices under `licenses/sdk/` remain in the archive for the
  externally supplied payload; the `apk` variant simply does not require the `bundletool` or
  `dx` binaries.
- Measured linux-x64 output: `apk` archive 40,791,774 bytes (unpacked 42,188,884 bytes, 62
  files), external SDK payload 59,532,160 bytes / 8 files; `full` archive 40,791,601 bytes
  (unpacked 42,188,307 bytes, 62 files), external SDK payload 108,204,211 bytes / 17 files.
  Real trimmed-toolchain builds produced APK 3,773,982 bytes / 442 entries and AAB 3,524,064
  bytes / 425 entries with `apksigner`, `zipalign`, `aapt2`, and `bundletool` checks passing,
  including an extension-containing project.
- **Gate disposition:** unchanged. The OSS archives remain cleared for the split packaging
  path on the recorded evidence; the external Android SDK payload is still not redistributed.
  Public release should still receive counsel sign-off.
