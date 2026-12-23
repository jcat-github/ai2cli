# NEXUS verification record

## Automated checks (passed)

Run from `/home/jason/ai2cli`:

- `node bin/ai2cli.js compile examples/really-really-complex-app --strict`
  - 5 screens compiled from modular `.ai2` sources.
- `node bin/ai2cli.js validate examples/really-really-complex-app`
  - Passed; 2,185 blocks across 5 screens, 3 assets, 7 asset references.
- `node bin/ai2cli.js lint examples/really-really-complex-app --strict`
  - Passed with no semantic warnings.
- `node bin/ai2cli.js export examples/really-really-complex-app --out examples/really-really-complex-app/ReallyReallyComplex.aia`
  - Exported 19 entries with fresh app-mode YAIL.
- `node bin/ai2cli.js import examples/really-really-complex-app/ReallyReallyComplex.aia --out /tmp/nexus-import-check` + `validate`
  - Import and validation round-trip passed.
- `node bin/ai2cli.js build examples/really-really-complex-app --apk --out examples/really-really-complex-app/ReallyReallyComplex.apk`
  - Built a 4.1 MB APK from fresh app-mode YAIL.
- `apksigner verify --verbose --print-certs ReallyReallyComplex.apk`
  - Verified with v1, v2, and v3 signatures (ephemeral debug signer).
- `aapt2 dump badging ReallyReallyComplex.apk`
  - Package `com.example.nexus`, version `1.0`, label “Really Really Complex”.
- Static cross-screen check
  - Navigation targets `Screen2`, `Screen3`, `Screen4`, `Screen5` all exist.
  - All screens declare the shared `Clock` and `Storage` components.
  - Reset loop covers task and history tag families.

## Device checks (partially completed)

- `preview --usb --port 8000` connected to MIT AI2 Companion 2.81 on the phone, pushed assets and the Screen1 REPL form, and reached revision 2 after a layout fix.
- The live dashboard was captured in `screenshots/dashboard.png`; it rendered the greeting, date, momentum card, stat columns, coach card, and all four action buttons.
- Interactive device testing did **not** complete: the phone's wireless ADB endpoint (port 41637) stopped accepting connections during testing and the user could not reconnect it. The first tap attempts before disconnect did not visibly navigate, so navigation, task CRUD, timer, insights, settings, reset, and persistence remain unverified on-device.

## Remaining verification when a device is available

1. Reconnect ADB and run `node bin/ai2cli.js preview examples/really-really-complex-app --usb --port 8000`.
2. Execute the manual checklist in `README.md`.
3. If the first tap still does not navigate, isolate button input using a minimal one-button test project before changing app logic.
