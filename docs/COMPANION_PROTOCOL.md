# MIT AI2 Companion REPL Protocol

Status: protocol reference for the `ai2cli preview` bridge. Everything below was
inspected in the pinned `mit-cml/appinventor-sources` commit
`7109052d8fd0dac78c54d3bf711e00d787ea04ce` (see `vendor/UPSTREAM.md`). No MIT Companion APK or
branding is vendored or redistributed by this repository; the user installs MIT AI2 Companion
on their own device.

Source files inspected:

| Topic | Upstream path at pinned commit |
| --- | --- |
| Editor-side REPL driver / queue / payload wrapping / HMAC | `appinventor/blocklyeditor/src/replmgr.js` |
| Companion form intent handling, HTTPD startup, direct mode | `appinventor/components/src/com/google/appinventor/components/runtime/ReplForm.java` |
| HMAC seed derivation, HTTPD/WebRTC toggles, phone metadata | `appinventor/components/src/com/google/appinventor/components/runtime/PhoneStatus.java` |
| Companion HTTP server endpoints | `appinventor/components/src/com/google/appinventor/components/runtime/util/AppInvHTTPD.java` |
| Return-value queue / JSON shape | `appinventor/components/src/com/google/appinventor/components/runtime/util/RetValManager.java` |
| Asset download from editor server | `appinventor/components/src/com/google/appinventor/components/runtime/util/AssetFetcher.java` |
| REPL Scheme helpers (`process-repl-input`, `clear-current-form`, `init-runtime`) | `appinventor/buildserver/src/com/google/appinventor/buildserver/resources/runtime.scm` |
| USB launch helper (`adb forward`, `rundirect` intent) | `appinventor/misc/emulator-support/aiStarter.py` |
| Companion launcher form (QR/code/direct flows) | `appinventor/aiplayapp/src/edu/mit/appinventor/aicompanion3/Screen1.yail` |
| Rendezvous server endpoints | `appinventor/misc/rendezvous/rendezvous.js` |

## 1. Handshake / connection flows

There are three ways the editor and Companion can meet. Only the first two are implemented by
the local bridge; WebRTC is documented for completeness and out of scope.

### 1.1 USB direct mode (implemented by `ai2cli preview --usb`)

1. Host maps the phone's AppInvHTTPD port back to the host loopback:
   `adb -s <device> forward tcp:8001 tcp:8001`.
2. Host launches the Companion's JSON form activity with the `rundirect` boolean extra:
   `adb -s <device> shell am start -a android.intent.action.VIEW -n edu.mit.appinventor.aicompanion3/.Screen1 --ez rundirect true`.
3. `ReplForm.processExtrasAndData()` sees `rundirect=true`, sets `isDirect=true` and
   `assetsLoaded=true`. When it cold-starts, it calls `startHTTPD(true)` and
   `httpdServer.setHmacKey("emulator")`. `secure=true` means AppInvHTTPD only accepts HTTP
   connections whose socket peer address is `127.0.0.1` (adb forward satisfies this).
4. The host acts as the editor and drives the Companion HTTP endpoints on `127.0.0.1:8001`
   (§2). The HMAC key is the literal string `emulator` and no session code is required.
5. `GET /_getversion` in secure mode resets the phone sequence counter to `1` and clears the
   currently loaded form; call it once after launch before the first code push.

`ai2cli preview --usb` additionally runs
`adb -s <device> reverse tcp:<bridgePort> tcp:<bridgePort>` so the phone's own loopback can reach
the local bridge HTTP server (used by the bridge rendezvous/asset endpoints; see §2.3 and §4).
`adb reverse` does **not** replace the `adb forward` needed for the editor → Companion HTTPD
direction.

### 1.2 Legacy rendezvous code / QR flow (implemented in `--lan` and loopback modes)

The Companion's own Screen1 form (built from `appinventor/aiplayapp`) drives this flow:

1. The editor picks a six-letter code and shows it as text and as a QR code. When
   `includeQRcode` is enabled the QR payload is `<rendezvousServer>;<code>`; otherwise just
   `<code>` (`Blockly.ReplMgr.makeDialogMessage`).
2. The user enters/scans the code in the Companion. `processcode` runs:
   - `PhoneStatus1.WebRTC = not CheckBox1.Checked` ("Use Legacy Connection" checkbox checked
     means WebRTC is false);
   - `extractRendezvousServer(code)` splits `server;code` and, when present, stores the server;
   - `PhoneStatus.setHmacSeedReturnCode(code, server)`: when **not** using WebRTC it sets the
     HTTPD HMAC key to the raw code string; it always returns `SHA1(code)` hex, the rendezvous
     lookup key;
   - `startHTTPD(false)` (non-secure; accepts connections from any LAN peer);
   - `callrendezvous`: `POST http://<server>/rendezvous/` with form-urlencoded fields
     `key=<sha1(code)>`, `ipaddr`, `port=9987`, `webrtc`, `version`, `api`, `installer`, `aid`,
     `r2`, `useproxy` (the last two are `true` in the launcher form).
3. The editor polls `GET <rendezvous>/rendezvous/<key>` until the server returns the stored JSON
   registration (the rendezvous server stores the posted params verbatim for ~2 minutes).
4. The editor then talks to the Companion's AppInvHTTPD at `http://<ipaddr>:8001` using the
   session code as HMAC key (§2).

In legacy mode `webrtc` is the string `"false"`; `websocket` is not used at all. The bridge's
rendezvous endpoints mimic `appinventor/misc/rendezvous/rendezvous.js` (§2.3).

### 1.3 WebRTC mode (out of scope)

Newer Companion builds default to WebRTC (the "Use Legacy Connection" checkbox is unchecked).
`PhoneStatus.setHmacSeedReturnCode` then does **not** set an HTTPD HMAC key; the launcher posts
SDP/ICE data to `/rendezvous2/` and the editor exchanges data-channel messages. This bridge does
not implement WebRTC; for the code/QR flow the user must enable "Use Legacy Connection" in the
Companion, or use the USB direct mode above.

If a legacy target is already connected through `/rendezvous/` and the Companion re-registers
with `webrtc=true` for the active rendezvous key, the bridge tears that target down: it stops
`/_values` polling, marks the target disconnected with the diagnostic reason
`WebRTC selected; the local bridge needs "Use Legacy Connection" in the Companion`, and refuses
subsequent HTTP pushes to it. A later `webrtc=false` registration clears the mismatch and
reconnects/re-pushes normally; restarting the bridge also clears it.

## 2. HTTP endpoints

### 2.1 Companion AppInvHTTPD (phone side, port 8001; host reaches it via `adb forward` or LAN)

All responses carry permissive CORS headers in upstream (`Access-Control-Allow-Origin: *`,
allowing `POST,OPTIONS,GET,HEAD,PUT`).

#### `GET /_getversion`

Response JSON (typical):

```json
{ "version": "2.81", "fingerprint": "...", "installer": "com.android.vending",
  "package": "edu.mit.appinventor.aicompanion3", "fqcn": true }
```

- `fqcn: true` means the Companion accepts fully-qualified component class names (the bridge's
  generated YAIL always uses FQCNs such as
  `com.google.appinventor.components.runtime.Button`).
- In `secure` mode (USB direct) the phone side sets its sequence counter to `1` and calls
  `form.clear()` on the UI thread. The editor treats this as the start of a session.

#### `POST /_newblocks` (also accepts GET query params; editor sends form-urlencoded body)

Parameters:

| Param | Meaning |
| --- | --- |
| `seq` | Integer sequence number, starts at 1 and increments per accepted push. The phone accepts an incoming `seq` when its current counter equals `seq` or `seq + 1` (the upstream "Seq Fixup" off-by-one window), then stores `seq = iseq + 1`. |
| `blockid` | `-1` for non-block/form-level code, `-2` for chunk-load errors (WebRTC chunker only), or a quoted Blockly block id such as `"abc123"`. Sent literally, including quotes, for real block ids. |
| `code` | YAIL/Scheme source for this push (see §3). |
| `mac` | Hex HMAC-SHA1 over the ASCII concatenation `code + seq + blockid` using the session HMAC key (`"emulator"` in USB direct mode, otherwise the raw session code). Empty/invalid => `{ "status": "BAD", "message": "Security Error: Invalid MAC" }`; missing key => `"Security Error: No HMAC Key"`; out-of-window seq => `"Security Error: Invalid Seq"`. |

The phone wraps `code` internally as:

```scheme
(begin (require <com.google.youngandroid.runtime>)
       (process-repl-input <blockid> (begin <code> )))
```

and evaluates it with Kawa (`scheme.eval`). If `code` equals exactly `#f`, evaluation is skipped
(the editor's poller uses that as a keepalive). Evaluated code runs via `process-repl-input` on
the UI thread through a `delay`; return values/errors are appended to `RetValManager` and the
response is `RetValManager.fetch(false)`.

Response body is JSON: `{ "status": "OK", "values": [ ... ] }` on the normal path, or the
`{ "status": "BAD", "message": "..." }` security error form. A Scheme exception during eval is
caught by AppInvHTTPD and appended as a return entry with `status: "BAD"` and the exception text
as `value` (blockid is the request's blockid).

#### `POST /_values` (body ignored; GET also works)

Blocking fetch (`RetValManager.fetch(true)`): waits up to ~10 seconds for pending return values,
then returns `{ "status": "OK", "values": [ ... ] }` and clears the queue. The editor posts
`IGNORED=STUFF` in a loop.

#### `GET /_extensions?extensions=<JSON array>`

Loads external components on the phone (`form.loadComponents`), returning plain text `OK` or a
FAIL JSON object. The pinned AppInvHTTPD parses the `extensions` parameter as a JSON array of
extension package names (for example `["com.example.ext"]`); the bridge calls this endpoint
after uploading `external_comps/<package>/...` assets and before the form's `/_newblocks` push.
For compatibility with the CLI's local control contract the bridge first requests the component
types as a comma-separated list and retries with the upstream JSON array of package names if the
Companion rejects it.

#### `PUT /?filename=<relative path>` (any URI path; query `filename`)

Asset upload fallback used for emulator/legacy non-fetchassets paths and the only asset path
that does not require HTTPS. The body is the raw file bytes. The phone rejects filenames
starting with `..`, ending with `..`, or containing `../`, and writes the file under its REPL
asset directory (`replAssetDir`, created on startup), creating parent directories as needed.
Returns plain-text `OK` (HTTP 200) or `NOTOK` (HTTP 500).

The upstream editor strips the leading path component before uploading: an asset stored in the
project as `assets/foo.png` is uploaded as `filename=foo.png`; nested paths such as
`external_comps/x/classes.jar` keep everything after the first slash. `http://127.0.0.1:8001/`
is the base URL in USB direct mode.

#### `GET /<file>` (fallback)

AppInvHTTPD serves static files from the REPL asset directory for any other GET URI.

### 2.2 Companion assets via `AssetFetcher` (editor server side)

For the default Android path (`hasfetchassets = true`) the editor does **not** PUT the asset;
instead it sends a REPL call:

```scheme
(AssetFetcher:fetchAssets "<cookie>" "<projectId>" "<editorOrigin>" "<asset>")
```

The Companion then performs:

```
GET <editorOrigin>/ode/download/file/<projectId>/<asset>
Cookie: AppInventor = <cookie>
If-None-Match: <etag>   (when a hash is cached)
```

handling `200` (write file, remember `ETag`) and `304` (reuse cached file), and reports
`assetTransferred` / `assetTransferFailed` return values. Note two constraints of the pinned
upstream `AssetFetcher.java`: the connection is cast to `HttpsURLConnection` (so plain `http://`
origins fail in that code path), and the downloaded asset is placed in the Companion asset
directory (with special handling for external component `classes.jar` files).

The local bridge therefore:
- serves the same download route over loopback (`http://127.0.0.1:<bridgePort>/ode/download/file/<projectId>/<asset>`)
  for mock clients / local tooling / optional HTTPS-terminated deployments, and
- delivers project assets to the phone over the legacy `PUT /?filename=...` route (which works
  over plain HTTP + `adb forward` and requires no cookie), pushing assets before the YAIL that
  references them. This is why the bridge does not need to emit `AssetFetcher` Scheme calls.

### 2.3 Rendezvous endpoints (bridge implements these too)

- `POST /rendezvous/` — form-urlencoded body as in §1.2. Stores the parsed fields under `key`
  (for the bridge: in process memory) and responds `200` `text/plain` body `OK\n`.
  `GET /rendezvous/test` returns `Connection OK\n`.
- `GET /rendezvous/<key>` — `200` `application/json`; returns the stored JSON object, or an
  empty body if the key is unknown. Caching headers match upstream (`no-cache`).
- The bridge does not implement `/rendezvous2/` (WebRTC signaling).
- Unlike the phone-side HTTPD, the ai2cli bridge does not send permissive CORS headers. It
  rejects cross-origin `Origin` headers and, in loopback mode, non-loopback `Host` headers so
  a web page cannot read `/preview/*` or POST `/preview/screen` against the default bridge.
  Tooling that is not a browser sends no `Origin` header and continues to work unchanged.

## 3. REPL YAIL payload and Scheme preamble

`ai2cli generate-yail ... --repl` calls `AI.Yail.getFormYail(formJson, packageName, true, workspace)`.
The generated text is a single `(begin ...)` form:

```scheme
(begin
 (clear-current-form)
 ;;; Screen1
 (do-after-form-creation (set-and-coerce-property! 'Screen1 ...))
 ;;; <component>
 (add-component <parent> <fully-qualified-class> <name> ...)
 ...
 (define-event ...)
 (def ...)
 (init-runtime)
 (initialize-components 'Screen1 'Comp1 ...)
)
```

Contrast with app YAIL (`forRepl=false`), which emits `#|\n$Source $Yail\n|#` plus
`(define-form <package> <form> #f)`, `(require <com.google.youngandroid.runtime>)`, component
lines, `(init-runtime)` and blocks.

Requirements observed in the pinned sources:

- The `(require <com.google.youngandroid.runtime>)` is injected by AppInvHTTPD's wrapper; the
  REPL body itself does not contain it (the `--repl` validation must not require it).
- **Macro preamble**: on the first code push of a session the editor prepends
  `PROTECT_ENUM_ANDROID` (used by dropdown/enum blocks):

  ```scheme
  (define-syntax protect-enum
    (lambda (x)
      (syntax-case x ()
        ((_ enum-value number-value)
          (if (< com.google.appinventor.components.common.YaVersion:BLOCKS_LANGUAGE_VERSION 34)
            #'number-value
            #'enum-value)))))
  ```

  It is sent once per session before the form code. `PROTECT_ENUM_IOS` exists for iOS only.
- **Unicode quoting**: the editor runs code through `Blockly.ReplMgr.quoteUnicode`, which turns
  every character outside `0x20..0x7e` to a Kawa `\uXXXX` escape except `\n` (newline is kept).
  The bridge applies the same transform to code and to asset filenames placed in code.
- **Chunking** (editor WebRTC path): code can be split into 15000-character string chunks wrapped
  as `(define Q1 "")`, `(set! Q1 (string-append Q1 "..."))`, `(eval (read (open-input-string Q1)))`,
  `(set! Q1 #!null)`. In the plain HTTP path upstream concatenates queued pieces and sends one
  request; the local bridge sends one push per revision and relies on `(clear-current-form)` at
  the start of the REPL form to reload the screen.
- **Block IDs / live updates**: upstream sends only changed top-level blocks with the block's id
  as `blockid`; the bridge regenerates the full `--repl` form and sends it with `blockid=-1`,
  after bumping `seq`. The generated form starts with `(clear-current-form)`, so a full reload is
  idempotent.

## 4. Asset and live-reload responsibilities in the local bridge

- The bridge binds its HTTP server to `127.0.0.1` by default; `--usb` maps that port to the
  phone with `adb reverse` and maps the phone's AppInvHTTPD to the host with `adb forward`.
- `--lan` binds all interfaces and requires a session code; non-loopback callers must present
  the code (query/header), rendezvous registrations must use `key = SHA1(code)`, and the bridge
  then drives the phone at `http://<ipaddr>:8001` with HMAC key = the code.
- The bridge exposes its own read-only endpoints for tooling and tests:
  - `GET /preview/yail` — latest valid `--repl` YAIL.
  - `GET /preview/state` — revision, form/package, asset list, Companion registration
    (`connected`, `seq`, `lastError`, plus poll health `pollHealthy`, `lastPollAt`,
    `lastPollError`, `lastEventAt`), last push. The poll-health fields are also part of the
    `?compact=1` projection and are separate from `connected`, which remains push/session
    reachability.
  - `GET /preview/poll?since=<rev>` — long-poll for revision changes.
  - `GET /preview/events` — Server-Sent Events stream (`update` events with state JSON).
  - `POST /preview/screen` — switch the active screen (`{"screen":"Screen2"}`), regenerate
    REPL YAIL for that screen's package/forms, and push `(clear-current-form)` plus the new
    YAIL to the Companion.
  - `GET /assets/<path>` and `GET /ode/download/file/<projectId>/<path>` — project asset bytes.
  - `POST /rendezvous/` and `GET /rendezvous/<key>` — Companion rendezvous endpoints.
- Watcher inputs: every `.scm` and `.bky` file under the project's source tree (`src/**`, so
  switching screens or editing the active screen works), and every file under the project's
  `assets/` directory (if present). Each debounced change triggers static validation + REPL
  generation for the active screen; on success the revision increments, clients are notified,
  and the bridge uploads changed assets, calls `/_extensions` when extension packages are
  present, and pushes the new YAIL to a reachable Companion. On validation failure the last valid
  YAIL/revision stays available and the error is reported in `/preview/state`.
- Companion `/_values` return values `pushScreen`/`popScreen` drive the bridge's screen stack:
  the bridge switches to the requested (or previous) screen and pushes that screen's REPL YAIL.
- The bridge keeps exactly one `/_values` long-poll outstanding and uses a client timeout
  (15s) longer than the Companion's 10s blocking `RetValManager.fetch(true)` wait. Abandoning
  the request earlier lets the still-blocked phone-side request consume and discard queued
  `pushScreen`/`popScreen` values, and enough abandoned requests can exhaust AppInvHTTPD's
  HTTP session thread pool. The active poll's `AbortController` is aborted only when the bridge
  stops (or the poll target is replaced), so shutdown does not wait for the full 15s timeout;
  normal running long-polls keep their full client timeout.
- In legacy/LAN mode `/_getversion` does not reset the Companion's sequence counter (only
  secure USB/direct mode does), so the bridge preserves its sequence across ordinary
  reconnects and resets to `1` only when explicitly recovering a lost session. Sequence-mismatch
  recovery resets only the sequence and macro-preamble state (`resetSeq`), preserving the
  uploaded-asset and extension caches; the full cache reset is reserved for a genuinely new
  Companion session/key/URL. The recovery reason is recorded on the companion state and logged.

## 5. Version / `YaVersion` checks

- `/_getversion` returns `version`, `fqcn`, package and installer. Upstream checks the version
  against an acceptable list and warns when it is too old; the local bridge records the version
  and requires `fqcn: true` for the fully-qualified component names it emits, warning otherwise.
- Project `.scm` files carry a top-level `YaVersion` (e.g. `"76"`) and per-component `$Version`;
  block upgrades are applied in-memory by the upstream `Blockly.Versioning.upgrade` while blocks
  load (the headless Blockly harness). The bridge does not rewrite `.scm` versions and does not call a
  buildserver. Block enum syntax depends on
  `com.google.appinventor.components.common.YaVersion:BLOCKS_LANGUAGE_VERSION` (34 in the
  `protect-enum` macro), which the Companion runtime supplies.
- No Companion APK redistribution, branding, or auto-update is involved; the user supplies their
  own MIT AI2 Companion installation.

## 6. Return values (`RetValManager` JSON entries)

Returned arrays contain objects of these shapes (all wrapped in `{status:"OK", values:[...]}`):

- `{type:"return", blockid, status:"OK"|"BAD", value}` — evaluation result or Scheme error.
- `{type:"error", status:"OK", value}` — fatal/alert error (e.g. asset fetch failure dialog).
- `{type:"log", blockid, status, level, item}` — log line.
- `{type:"assetTransferred", status:"OK", value:<asset>}` — asset fetch completed.
- `{type:"assetTransferFailed", value:<asset>, message}` (emitted by newer runtime/RetVal paths).
- `{type:"pushScreen"|"popScreen", status:"OK", screen}` / `value`.
- `{type:"extensionsLoaded", status:"OK"}`.
- `{type:"startCache", status:"OK"}`.

The bridge parses `values` from each `/_newblocks` response and from `/_values` polls, prints
`log`/`error` entries, and reports `BAD` return values (including `blockid=-1` form errors).

## 7. Smoke checklists and verification harness

The automated tests use the local mock Companion; real-Companion and USB direct checks stay
manual/opt-in. No Companion APK, device image, or other device artifact belongs in this
repository or in CI. The offline mock harness runs in CI on every PR; real-device mode is
opt-in and never runs in `npm test`/CI.

### 7.1 Verification harness

`scripts/verify-preview-companion.js` drives a real `createPreviewBridge` through
`connect -> button event -> screen switch -> subsequent event -> reconnect`, using a temporary
copy of the project (the default is `examples/sample-project` plus `Screen2` and Button1
open/close navigation blocks). It prints a JSON report and exits non-zero on any failed check.

```sh
# Offline mock mode (default; no device or external network)
node scripts/verify-preview-companion.js

# Offline mock modelling the LAN Legacy sequence behavior
node scripts/verify-preview-companion.js --legacy

# Real Companion/device at 127.0.0.1:8001 (after adb forward + rundirect launch)
node scripts/verify-preview-companion.js --real

# Real Companion/device at any reachable URL
node scripts/verify-preview-companion.js --companion-url http://127.0.0.1:8001

# Real LAN Legacy Companion (the HMAC key is the Companion session code)
node scripts/verify-preview-companion.js --companion-url http://<phone-ip>:8001 \
  --legacy --hmac-key abcdef
```

Mock mode starts a protocol-faithful Companion on loopback with:

- HMAC-SHA1 verification of `/_newblocks` (`code + seq + blockid`) using the session HMAC key.
- The upstream sequence window (`seq` accepted when the phone counter equals `seq` or
  `seq + 1`), then the phone counter becomes `seq + 1`.
- `/_getversion` resetting the phone sequence to `1` in secure (USB direct) mode, and not
  resetting it in `--legacy` mode.
- A blocking `/_values` long-poll (default `--hold-ms 10000`, like
  `RetValManager.fetch(true)`), with concurrent-poll accounting and a cap (`--max-values`).
- A bounded request/session pool (default `--max-sessions 10`, matching the pinned
  `NanoHTTPD` `ThreadPoolExecutor(2, 10, ...)` maximum) plus a cap on concurrent `/_values`
  requests, so leaked/abandoned long-polls are visible as `maxActiveValues > 1`,
  `valuesAborted > 0` before shutdown, `valuesRejected > 0`, or `rejectedSessions > 0` and
  make the harness fail.

The report records `mock.maxActiveValues`, `mock.valuesAborted`, `mock.valuesRejected`,
`mock.maxActiveSessions`, `mock.rejectedSessions`, and any MAC/seq/protocol errors. In mock
mode the harness expects exactly one `Security Error: Invalid Seq` recovery on reconnect in
secure mode (after `/_getversion` resets the phone sequence), and none in `--legacy` mode.

Real-device mode is explicit: it never runs in `npm test`/CI and cannot synthesize button or
navigation events. It verifies connection, initial push, `/_values` poll health, and reconnect
(`/_getversion` plus re-push), and prints `[verify-preview]` prompts for the operator:
tap **Press Me** on Screen1 (opens Screen2), tap it on Screen2 (closes the screen), observe the
automatic reconnect, then tap again to prove runtime events still flow. The sample project is
pushed to the device from a temp copy; nothing is committed.

Useful flags: `--hold-ms`, `--max-sessions`, `--max-values`, `--project`, `--hmac-key`,
`--legacy`, `--step-timeout-ms`, `--manual-timeout-ms`, `--verbose`, `--help`.

The test file `test/preview-companion-harness.test.js` runs the offline mock flow only when
`AI2CLI_PREVIEW_COMPANION_INTEGRATION=1`; default `npm test` skips it and remains hermetic and
offline. CI sets that variable and runs both the test file and
`scripts/verify-preview-companion.js` in mock mode on every PR.

### 7.2 USB direct smoke checklist

Prepare once (or let `ai2cli preview <project> --usb` do it):

```sh
adb reverse tcp:8000 tcp:8000
adb forward tcp:8001 tcp:8001
adb shell am start -a android.intent.action.VIEW \
  -n edu.mit.appinventor.aicompanion3/.Screen1 --ez rundirect true
curl -s http://127.0.0.1:8001/_getversion
```

`/_getversion` must return JSON with `"fqcn":true`. In secure (USB direct) mode this call
resets the phone sequence to `1` and clears the current form, so make it the start of a
session and do not call it again mid-session. `ai2cli` logs are prefixed with `[preview] `.

1. Start `ai2cli preview <project> --usb` (or configure the adb mappings above and run
   `ai2cli preview <project> --companion-url http://127.0.0.1:8001`). Expected lines:
   - `Preview bridge listening on http://127.0.0.1:8000`
   - `[preview] connected to Companion v2.81 at http://127.0.0.1:8001 (edu.mit.appinventor.aicompanion3)`
   - `[preview] revision 1 [Screen1]: <N> bytes YAIL, <M> asset(s)`
   - `[preview] pushed revision 1 to Companion (<chars> chars, <M> asset(s))`
   - `Companion target: http://127.0.0.1:8001 (connected)`

   A Companion that is still starting may first log
   `[preview] Companion not reachable at http://127.0.0.1:8001 yet: ...` and then connect.

2. Check the bridge state (illustrative sample; `<...>` placeholders vary by project):

   ```sh
   curl -s 'http://127.0.0.1:8000/preview/state?compact=1'
   ```

   ```json
   {
     "screen": "Screen1",
     "revision": 1,
     "companion": {
       "connected": true,
       "lastError": null,
       "pollHealthy": true,
       "lastPollAt": "<ISO timestamp>",
       "lastPollError": null,
       "lastEventAt": null
     },
     "lastPush": {
       "at": "<ISO timestamp>",
       "ok": true,
       "revision": 1,
       "assetsPushed": "<M>",
       "codeBytes": "<N>",
       "version": "2.81"
     },
     "generationError": null
   }
   ```

   `pollHealthy` starts as `null` and becomes `true` after the first `/_values` cycle;
   `lastEventAt` stays `null` until a Companion event is received. `connected` tracks push/session
   reachability, while `pollHealthy`/`lastPollError` track the long-poll independently.

3. On the device, tap a button whose blocks open another screen. Expected:
   - `[preview] [companion] pushScreen Screen2`
   - `[preview] switching screen to Screen2`
   - `[preview] revision 2 [Screen2]: <N> bytes YAIL, <M> asset(s)`
   - `[preview] pushed revision 2 to Companion (<chars> chars, <M> asset(s))`

   State should show `"screen":"Screen2"`, `"revision":2`, and a refreshed `lastEventAt`.

4. Close/back out of that screen. Expected:
   - `[preview] [companion] popScreen`
   - `[preview] switching screen to Screen1`
   - `[preview] revision 3 [Screen1]: ...`
   - `[preview] pushed revision 3 to Companion (...)`

   State returns to `"screen":"Screen1"`, `"revision":3`.

5. Reconnect/sequence check. The simplest reliable check is
   `node scripts/verify-preview-companion.js --real`, which reconnects in the same bridge
   process and asserts the result. Alternatively restart the Companion app and trigger a
   rebuild (edit a watched file or switch screens) so the next push runs the recovery path.
   In secure mode the phone resets its sequence at `/_getversion`, so the first push can be
   rejected; expected:
   - `[preview] connected to Companion v2.81 at http://127.0.0.1:8001 (...)`
   - `[preview] recovered Companion session after: Security Error: Invalid Seq (seq reset; macro preamble resent)`
   - `[preview] pushed revision <N> to Companion (...)`

   `GET /preview/state` should show `companion.connected:true`, `lastPush.ok:true`, and
   `companion.lastRecoveryReason` set to `Security Error: Invalid Seq` for that recovery.

6. If the Companion becomes unreachable, the bridge records `companion.pollHealthy:false` and a
   `companion.lastPollError`; when a push fails it logs `[preview] push failed: ...` and sets
   `companion.connected:false` with `companion.lastError`. After recovery both return to
   `true`/`null` and polling resumes. Stopping the bridge aborts an in-flight `/_values` poll
   promptly (no 15-second shutdown wait).

### 7.3 LAN Legacy smoke checklist

1. Start `ai2cli preview <project> --lan` (optionally `--code <six-letters>`). Expected banner:
   - `Preview bridge listening on http://127.0.0.1:8000`
   - `  LAN URL: http://<host-ip>:8000`
   - `  Companion rendezvous: <host-ip>:8000 (enable "Use Legacy Connection")`
   - `  Session code: abcdef`
   - `  Companion: enter code abcdef or scan QR payload <host-ip>:8000;abcdef`

2. In the Companion, set the rendezvous server to `<host-ip>:8000`, check **Use Legacy
   Connection**, and enter the code (or scan the QR payload). The launcher posts
   `key=SHA1(code)`, `ipaddr`, `port`, `webrtc=false`, `version`, and related fields to
   `/rendezvous/`. Expected bridge lines once the registration targets the matching key:
   - `[preview] connected to Companion v2.81 at http://<phone-ip>:8001 (edu.mit.appinventor.aicompanion3)`
   - `[preview] revision 1 [Screen1]: <N> bytes YAIL, <M> asset(s)`
   - `[preview] pushed revision 1 to Companion (<chars> chars, <M> asset(s))`

   `GET /preview/state` shows `companionRegistration` with the posted key/ipaddr/version and
   `companion.connected:true`, `pollHealthy:true`, `lastError:null`.

3. Tap/navigate as in the USB checklist; expect the same `[companion] pushScreen`/`popScreen`
   lines, screen-switch log, revision increments, and pushes.

4. Legacy `_getversion` does **not** reset the phone sequence. A normal bridge reconnect keeps
   the session sequence and pushes without a recovery warning. If the Companion process loses
   its sequence, the bridge still recovers once and logs
   `recovered Companion session after: Security Error: Invalid Seq (seq reset; macro preamble resent)`.

5. If **Use Legacy Connection** is unchecked, the registration carries `webrtc=true`; the
   bridge tears down the legacy target and logs
   `WebRTC selected; the local bridge needs "Use Legacy Connection" in the Companion`.
   State shows `companion.connected:false` and the same text in `companion.lastError`; pushes
   pause. Re-checking Legacy and re-entering the code restores the connection.

Before starting a new bridge or harness process, put the Companion in a fresh legacy session:
fully restart the Companion app, check **Use Legacy Connection**, and enter the code while a
rendezvous endpoint is reachable (for example the running `ai2cli preview ... --lan` server).
The Companion ignores entering the same code again within one app process, and legacy
`/_getversion` does not reset its sequence counter, so an already-used legacy session keeps its
old sequence; a fresh bridge starts at `seq=1` and its pushes are rejected with
`Security Error: Invalid Seq`. The Companion launcher also posts its rendezvous registration
when the code is entered, so without a reachable endpoint it shows error 1103 or times out.
For a harness-only run, that endpoint can be a minimal compatible rendezvous stub or
`ai2cli preview ... --lan --no-push`; the harness itself drives the Companion HTTPD directly.

To drive the Companion HTTPD directly without the rendezvous step, use
`node scripts/verify-preview-companion.js --companion-url http://<phone-ip>:8001 --legacy --hmac-key abcdef`.
That still requires **Use Legacy Connection** on the Companion and exercises push/poll/reconnect
sequence behavior.
