# Native Android SDK build tools

The external Android SDK payload may contain the native binaries `aapt`, `aapt2`,
and `zipalign`, plus their bundled runtime support libraries (`libc++.so` on
Linux, `libwinpthread-1.dll` on Windows). ai2cli does not redistribute these
binaries.

- `aapt`, `aapt2`, `zipalign`: Android Open Source Project tools, Apache-2.0
  (see `Apache-2.0.txt`), Copyright (C) The Android Open Source Project.
- Bundled C++ runtime (`libc++.so`, LLVM libc++): Apache-2.0 with LLVM exception
  / MIT terms (see `Apache-2.0.txt` and `MIT.txt`).
- Bundled pthread runtime (`libwinpthread-1.dll`, mingw-w64): MIT / BSD terms
  (see `MIT.txt` and `BSD-3-Clause.txt`).

These notices are provided with the external SDK payload so the build tooling can
carry component-level notices without ai2cli mirroring Android SDK binaries.
