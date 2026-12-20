# Priority Order Checklist

Extracted from `LOCAL_FILE_PIPELINE.md` §10.

- [ ] **P0 — prove the routine test/preview loop before anything else:** headless YAIL generation
  from local `.scm`/`.bky`; then smallest viable test/preview (Companion + minimal local server,
  or limited own browser preview). Test in Web not reusable locally today. Do not build an
  editor or full authoring surface until this loop is proven.
- [ ] **P0/P1 — minimal project I/O and validation:** import/export `.aia`, parse/validate existing
  projects, static/YAIL checks; keep build out of the routine loop.
- [ ] **P1 — release build path:** prove offline buildserver with a known-good `.aia` containing
  `.yail`; keep APK/AAB build release-only.
- [ ] **P1/P2 — language/runtime choice:** decide TypeScript/Node vs Rust orchestrator + JS sidecar
  etc. based on PoC needs. YAIL generator is JS and buildserver is Java, so Rust does not remove
  those dependencies; do not pick Rust merely for performance before proving the test loop; do
  not rewrite the current `ai2` repo.
- [ ] **P2 — limited structured authoring/writers** for a bounded component/block/template subset,
  then expand coverage incrementally.
- [ ] **Deferred:** full App Inventor component/block/editor parity, full runtime reimplementation,
  Companion protocol beyond proof, buildserver internals/vendoring, publication/distribution.
