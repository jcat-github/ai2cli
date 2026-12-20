# Vendored Upstream Assets

Provenance for everything under `vendor/appinventor/`.

- Upstream repository: <https://github.com/mit-cml/appinventor-sources>
- Pinned commit: `7109052d8fd0dac78c54d3bf711e00d787ea04ce` (retrieved 2026-12-20)
- Modified Blockly: `appinventor/lib/blockly/blockly_compressed.js` at the same commit
  (reports version `13.5.1`)
- License: Apache-2.0 (`vendor/appinventor/LICENSE`)

## What is vendored

| Path | Origin at the pinned commit | How it was produced |
| --- | --- | --- |
| `blockly-all.js` | `appinventor/blocklyeditor/src/**` + `appinventor/lib/blockly/blockly_compressed.js` + Blockly plugins + Closure base | `ant BlocklyCompile` in `appinventor/blocklyeditor` |
| `simple_components.json` | All Android runtime components (`@DesignerProperty`, `@SimpleEvent`, `@SimpleFunction`, ...) | `ant all` in `appinventor/components` (`ComponentDescriptorGenerator` annotation processor) |
| `simple_components_build_info.json` | Android build metadata (permissions, activities, assets, libraries) for all runtime components | `ant all` in `appinventor/components` |
| `component-types.js` | `simple_components.json` | Static `var componentTypeJson = ...;` wrapper, same as upstream `BlocklyTestbed` target |
| `msg/messages.nocache.js` | Blockly + App Inventor message catalogs | `ant BlocklyTranslationGenerator` in `appinventor/blocklyeditor` |
| `plugins/*.min.js` | `appinventor/appengine/war/static/js/` | Copied verbatim; same files upstream `appinventor/karma.conf.js` loads |
| `src/blockly/blockly_compressed.js` | `appinventor/lib/blockly/` | Source copy for reference/provenance |
| `src/blocklyeditor/**` | `appinventor/blocklyeditor/src/` | Source copies of `yail.js`, `generators/yail/*`, `component_database.js`, `versioning.js`, etc. for reference/provenance |
| `src/components/common/YaVersion.java` | `appinventor/components/src/com/google/appinventor/components/common/YaVersion.java` | Copied verbatim at the pinned commit; authoritative `YOUNG_ANDROID_VERSION` and `FORM_COMPONENT_VERSION` constants for scaffolding |

The runtime loads `msg/messages.nocache.js`, `blockly-all.js`, `component-types.js`,
and the five files in `plugins/` in that order. Everything resolves from this local
directory; no network access is performed by the CLI.

## Re-provisioning

The script `scripts/provision-upstream.sh` reproduces this vendor tree. It requires
`git`, a full JDK (17 was used), and Ant 1.10.15 on `PATH`. The two upstream builds
are only needed to regenerate the generated assets; the CLI itself needs neither
Java nor Ant.

Manual commands at the pinned commit:

```sh
git clone --filter=blob:none --no-checkout https://github.com/mit-cml/appinventor-sources.git
cd appinventor-sources
git sparse-checkout set appinventor/blocklyeditor appinventor/components appinventor/common \
  appinventor/lib appinventor/appengine/war/static/js
git checkout 7109052d8fd0dac78c54d3bf711e00d787ea04ce

(cd appinventor/components && ant all)
(cd appinventor/blocklyeditor && ant BlocklyCompile BlocklyTranslationGenerator)
```

`vendor/appinventor/manifest.json` records the pinned commit and the asset list.
