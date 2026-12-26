# Preview/Bridge Gaps — Gap Register And Follow-Up Phases

Date: 2026-12-23
Status: Complete — Phase PB-1 (PB-1, PB-6), Phase PB-2 (PB-2, PB-3), and Phase PB-3 (PB-4, PB-5) implemented 2026-12-26. Manual USB direct and LAN Legacy real-device smokes passed 2026-12-26 on HONOR ELI-NX9 (Android 17) with Companion 2.81.

## Goal

Record the remaining preview/bridge gaps discovered during the Companion unresponsive-button
investigation, with evidence, impact, proposed work, and verification, so they are tracked
without changing the current DSL-improvement plan or the app.

## Basis And Evidence

- Inspected bridge code: `src/preview-companion.js`.
- Protocol reference: `docs/COMPANION_PROTOCOL.md`.
- Pinned upstream sources checked in the investigation: `AppInvHTTPD.java`,
  `RetValManager.java`, `NanoHTTPD.java`, and `replmgr.js`.
- Live LAN Companion 2.81 run: `/tmp/ranmeng-debug-fixed.log` (temporary log; key events are
  summarized below).
- Automated baseline: preview tests 10/10; full suite last reported 118 passing, 0 failing,
  1 skipped (Chromium unavailable).

## Summary

| ID | Gap | Impact | Priority | Follow-up phase |
| --- | --- | --- | --- | --- |
| PB-1 | Poll/connection observability is limited | Hard to diagnose stalled events; state can show connected while polling is unhealthy | High | PB-1 |
| PB-2 | WebRTC registration does not tear down an existing legacy HTTP target | Mode switch can leave stale polling/push attempts against an HTTPD with no HMAC key | Medium | PB-2 |
| PB-3 | Recovery resets session state aggressively | Extra `Invalid Seq` round trip and asset/macro re-upload after reconnect | Medium | PB-2 |
| PB-4 | Duplicate `pushScreen` path lacks a focused regression test | Future changes could make duplicate navigation cause extra rebuilds/pushes | Low | PB-3 |
| PB-5 | No automated real-Companion/USB direct coverage in CI | Protocol/environment regressions depend on manual verification | Medium | PB-3 |
| PB-6 | In-flight `/ _values` request is not aborted on bridge shutdown | Worst-case shutdown can wait for the long-poll timeout | Low | PB-1 |

## Gap Details

### PB-1 — Poll/connection observability is limited

Evidence:

- `_startValuePolling` catches all `/ _values` errors and continues without recording a state
  error, last poll time, active poll state, or generation.
- `/preview/state` exposes `companion.connected`, `seq`, and `lastError`, but those are updated
  mainly on version sync/push outcomes, not on poll health.
- A dead or non-responsive Companion HTTPD can remain `connected: true` until a push fails.

Why it matters:

- The original failing session produced no `pushScreen`/`popScreen` events and no block error;
  there was no direct state signal showing that polling itself was losing or missing values.
- Agents and developers must inspect logs or manually probe port 8001 to distinguish a dead
  HTTPD, a dead long-poll, a lost event, and a stale screen.

Proposed work:

- Add opt-in/compact state fields such as:
  - `companion.pollHealthy`
  - `companion.lastPollAt`
  - `companion.lastPollError`
  - `companion.lastEventAt`
- Record `/ _values` request failures/timeouts in `lastPollError` without turning transient
  long-poll aborts into noisy logs by default.
- Keep `connected` for push/session reachability for backward compatibility; add separate poll
  health fields rather than overloading `connected`.
- Include these fields in the Phase 1 compact preview-state projection.

Verification:

- Mock `/ _values` failure and recovery: state reports unhealthy/healthy transitions.
- Existing bridge tests and full suite continue to pass.
- No new logs unless verbose/debug is enabled.

### PB-2 — WebRTC registration does not tear down an existing legacy target

Evidence:

- In the `/rendezvous/` handler, a registration with `webrtc === 'true'` only logs:
  `Companion registered for WebRTC; the local bridge needs "Use Legacy Connection" in the Companion`.
- It does not mark an existing `this.companion` target disconnected or stop its value poll loop.
- If the Companion switches modes without restarting the bridge, polling/pushing can continue
  against an HTTPD whose HMAC key is absent or stale, producing `No HMAC Key` or `fetch failed`.

Why it matters:

- A user toggling the Companion checkbox can leave the bridge in a contradictory state: the
  phone says WebRTC, while the bridge still has a legacy HTTP target and poll loop.
- The resulting failure looks like a generic push error rather than a mode mismatch.

Proposed work:

- On `webrtc=true` registration for the active rendezvous key:
  - mark the existing companion target disconnected,
  - stop value polling,
  - preserve diagnostic state indicating “WebRTC selected; Legacy required”,
  - avoid subsequent HTTP pushes to that target until a legacy registration or explicit restart.
- On a subsequent `webrtc=false` registration, reconnect and push the current screen normally.

Verification:

- Mock rendezvous test: legacy connect -> `webrtc=true` registration -> poll loop stops and
  state shows disconnected/WebRTC reason -> `webrtc=false` -> reconnect/push/event works.
- No change to normal initial legacy flow.

### PB-3 — Recovery resets session state aggressively

Evidence:

- After a Companion restart during the live run, the bridge received `Security Error: Invalid Seq`,
  called `_syncCompanion(c, { reset: true })`, and retried at `seq=1`.
- Recovery cleared `macrosSent`, `pushedAssets`, and `extensionsSignature`, causing the next
  push to re-send all 7 assets.
- The recovery worked, but costs an extra rejected push and extra traffic.

Why it matters:

- Reconnects are slower and noisier than necessary.
- The `Invalid Seq` recovery currently bundles sequence reset with asset/macro/extension cache
  invalidation even when the HMAC key and Companion URL are unchanged.

Proposed work:

- Separate sequence recovery from full session-cache reset:
  - `resetSeq` for sequence mismatch recovery,
  - full cache reset only for a genuinely new Companion session/key/URL.
- Confirm whether Companion preserves `replAssetDir` files across process restarts before
  skipping re-upload; if not guaranteed, keep asset re-upload on restart and limit the change to
  sequence/macro handling.
- Add state/log clarity for recovery reason.

Verification:

- Reconnect test for same Companion process (no extra asset uploads).
- Restart test for new Companion process (correct assets ensured, sequence recovery succeeds).
- Existing 7-asset/revision flows still work.

### PB-4 — Duplicate `pushScreen` path lacks a focused regression test

Evidence:

- `_processValues` logs every `pushScreen` entry.
- `_enqueueCompanionScreenSwitch` ignores a target equal to the current screen.
- The original log showed a duplicate `pushScreen HomeScreen`; the live fixed run did not
  reproduce it.
- Existing tests cover normal screen switches but not duplicate navigation entries.

Why it matters:

- The current guard is correct by code inspection, but a regression could cause an extra
  rebuild/push or an unexpected history push.
- The exact origin of the original duplicate remains inferred: likely a second genuine
  `openScreen` execution or a queued return entry, not bridge synthesis.

Proposed work:

- Add a bridge regression test that delivers `pushScreen <current screen>` twice around a switch
  and asserts only one rebuild/push and no history corruption.
- Optionally expose the deduplicated entry count in verbose diagnostics; keep default logs clean.

Verification:

- Duplicate `pushScreen` produces one screen switch/push.
- Subsequent `popScreen` still returns to the correct history entry.

### PB-5 — No automated real-Companion/USB direct coverage in CI

Evidence:

- Preview tests use a local mock Companion.
- Live verification was manual on Companion 2.81/Android 16 over LAN.
- USB direct mode was not live-verified in this investigation; its setup/cleanup and secure
  `/_getversion` sequence behavior are covered only by unit tests.
- The Chromium runtime test is skipped when no executable is installed.

Why it matters:

- The bridge depends on real Companion behavior (10-second blocking `/ _values`, thread-pool
  limits, sequence window, HMAC, screen navigation, assets).
- Protocol drift or environment-specific behavior can reintroduce failures that mocks do not
  model.

Proposed work:

- Add an opt-in integration harness (not required in default CI) that can run against a real
  Companion/device when explicitly configured, or a protocol-faithful mock server with a
  blocking `/ _values` endpoint and bounded HTTP session pool.
- Document a short USB direct + LAN Legacy smoke checklist with expected state/log lines.
- Keep device/APK artifacts out of the repository and CI.

Verification:

- Harness runs connect -> button event -> screen switch -> subsequent event -> reconnect.
- Manual USB direct smoke check passes on an available device.
- Default `npm test` remains hermetic and offline.

### PB-6 — In-flight `/ _values` request is not aborted on bridge shutdown

Evidence:

- The fixed poll timeout is 15 seconds to exceed the Companion's 10-second blocking fetch.
- `stop()` clears timers and marks the generation stopped, but does not explicitly abort an
  in-flight `fetch` request.
- In the worst case, a non-responsive Companion can leave the process waiting for the poll
  timeout during shutdown.

Why it matters:

- Clean shutdown is slower and leaves a client connection to the Companion longer than needed.
- Aborting on stop is safe because the bridge is shutting down; the normal running path must
  still avoid aborting long-polls mid-session.

Proposed work:

- Track the active poll `AbortController` and abort it only in `stop()` (and possibly when
  replacing the companion target if needed).
- Keep the normal 15-second long-poll behavior unchanged while running.

Verification:

- Stop while `/ _values` is held resolves promptly without waiting for the full timeout.
- Normal delayed-event and reconnect tests remain green.

## Follow-Up Phases

### Phase PB-1 — Observability and shutdown

- PB-1 poll/connection state fields and verbose diagnostics.
- PB-6 abort in-flight poll on stop.
- Coordinate state shape with DSL Plan Phase 1 compact preview-state projection.

Files: `src/preview-companion.js`, `test/preview.test.js`, `docs/COMPANION_PROTOCOL.md`,
`README.md`.

### Phase PB-2 — Connection lifecycle hardening

- PB-2 WebRTC/manual mode switch teardown.
- PB-3 split sequence recovery from asset/macro cache reset.

Files: `src/preview-companion.js`, `test/preview.test.js`, `docs/COMPANION_PROTOCOL.md`.

### Phase PB-3 — Protocol regression coverage

- PB-4 duplicate `pushScreen` regression test.
- PB-5 opt-in real-Companion/protocol-faithful harness and USB direct smoke checklist.

Files: `test/preview.test.js`, optional integration script under `scripts/`, `README.md`,
`docs/COMPANION_PROTOCOL.md`.

### Phase PB-3 Results

Implemented 2026-12-26 on branch `main` (commits `ad4798b`, `d76fccd`, `608cb72`).

- **PB-4** — Added the regression test
  `preview bridge deduplicates duplicate pushScreen events without corrupting screen history`
  in `test/preview.test.js`. It delivers duplicate/current-screen `pushScreen` entries before
  and after a genuine switch, asserts exact revision/post counts, verifies the switch happens
  once, and drives two `popScreen` calls back through the real history. No production code
  change was needed; optional verbose dedup diagnostics were not added.
- **PB-5** — Added `scripts/verify-preview-companion.js`, an opt-in harness whose default
  offline mode starts a protocol-faithful mock Companion (HMAC-SHA1/seq window, secure vs
  legacy `/_getversion`, blocking `/_values` default 10s, bounded session pool/concurrent
  polls) and drives the real preview bridge through
  connect -> button event -> screen switch -> subsequent event -> reconnect. Explicit real
  mode (`--real` / `--companion-url`, with `--legacy`/`--hmac-key` for LAN Legacy) verifies
  connection/push/poll health and prints manual event prompts. Added
  `test/preview-companion-harness.test.js` (env-gated by
  `AI2CLI_PREVIEW_COMPANION_INTEGRATION=1`; skipped by default), preferring safe temp-project
  preparation (rejects escaping `project.properties` paths and any symlink in the copied
  project before writes). Added USB direct and LAN Legacy smoke checklists with expected
  logs/state to `docs/COMPANION_PROTOCOL.md` §7 and linked them from `README.md`.

Verification (2026-12-26, Node v26.13.1, linux-x64):

| Check | Result |
| --- | --- |
| `node --test test/preview.test.js` | 17 tests, 17 pass, 0 fail |
| `node scripts/verify-preview-companion.js` | exit 0, mock mode, 41/41 checks; post seqs `[1,2,3,1,2]`, one expected Invalid Seq recovery, `maxActiveValues` 1, `valuesAborted` 1, `rejectedSessions` 0 |
| `node scripts/verify-preview-companion.js --legacy` | exit 0, 41/41 checks; post seqs `[1,2,3,4,5]`, 0 seq errors |
| `AI2CLI_PREVIEW_COMPANION_INTEGRATION=1 node --test test/preview-companion-harness.test.js` | 6 tests, 6 pass, 0 fail |
| `npm test` | 205 tests, 197 pass, 0 fail, 8 skipped (Chromium, gated real-build, gated harness) |
| Real-mode failure path (`--companion-url http://127.0.0.1:1 --step-timeout-ms 500`) | exit 1, structured JSON error report, clean cleanup, no hang |
| Real-mode USB direct smoke on device (`--real`, `--manual-timeout-ms 300000`) | exit 0, 17/17 checks on HONOR ELI-NX9 (Android 17) with Companion 2.81: connect/push rev1, pushScreen Screen2, popScreen Screen1, reconnect + expected Invalid Seq recovery, post-reconnect pushScreen; `connected`/`pollHealthy` true, no errors |
| Real-mode LAN Legacy smoke via `preview --lan --code abcdef` | registration received with key = SHA1(`abcdef`), `ipaddr=192.168.99.133`, `webrtc=false`; bridge connected, pushed, and processed `pushScreen`/`popScreen`; `pollHealthy` true, no `lastError`/`generationError` |
| Real-mode LAN Legacy harness (`--companion-url http://192.168.99.133:8001 --legacy --hmac-key abcdef`) | exit 0, 17/17 checks in 13.7 s: connect/push rev1, pushScreen Screen2, popScreen Screen1, reconnect with no seq recovery (`lastRecoveryReason` null), post-reconnect event; `connected`/`pollHealthy` true, no errors |
| `git diff --check` | clean |

Manual USB direct smoke passed on 2026-12-26 on HONOR ELI-NX9 (Android 17) with Companion
2.81. The live run caught and fixed a real-mode defect (commit `608cb72`): `runReal()` did not
call `await bridge.start()`, so the bridge never started and the harness waited until timeout.
After adding the start call, the real-mode harness completed connect -> button event -> screen
switch -> subsequent event -> reconnect -> post-reconnect event with all 17 checks true.

LAN Legacy real-device smoke also passed on 2026-12-26, in two parts: a full
`ai2cli preview --lan --code abcdef` run verified rendezvous registration and
push/poll/screen-switch behavior, and a real-device harness run
(`--companion-url http://192.168.99.133:8001 --legacy --hmac-key abcdef`) verified the full
connect -> button event -> screen switch -> subsequent event -> reconnect -> post-reconnect
event flow with no legacy sequence recovery. Prerequisites recorded in
`docs/COMPANION_PROTOCOL.md` §7.3: a rendezvous endpoint must be reachable when Companion
enters the code (otherwise error 1103 or timeout), and a new bridge/harness process needs a
fresh Companion legacy session (fully restart Companion and re-enter the code) because the
legacy sequence persists and a fresh bridge starts at `seq=1`.

Residual limits: real mode still assumes the default sample project's `Button1` handler shape
for its manual navigation prompts. An active `adb forward tcp:8001` conflicts with the default
test suite's fixed local port; remove the forward before running `npm test`.

## Compatibility And Risks

- Additive state fields must not break existing consumers of `/preview/state`.
- Do not change default logging; new diagnostics stay behind existing verbose/debug mechanisms
  or state fields.
- Aborting a poll on mode switch/replacement could create an abandoned server-side `/ _values`
  request on the Companion; the next fresh poll must remain the only active request in normal
  operation, and mode teardown intentionally stops talking to that target.
- Real-device verification remains environment-dependent; tests must not require a connected
  device or downloaded Companion APK.

## Open Decisions

- Should `connected` remain the single reachability flag, or should state expose explicit
  `httpReachable` and `pollHealthy` fields? (Proposed: keep `connected`, add poll health.)
- Does Companion preserve REPL asset files across process restarts? Verify before suppressing
  asset re-upload during sequence recovery.
- Is instrumentation of the original duplicate `pushScreen` worth adding, or is a deduplication
  regression test sufficient?
