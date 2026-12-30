'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const { generateYail } = require('./generate');
const { createPreviewBridge } = require('./preview-companion');
const { UPSTREAM_COMMIT } = require('./upstream');
const { readJavaProperties } = require('./properties');
const { validateProject } = require('./validate');
const { lintTarget, formatIssue } = require('./lint');
const { exportAia, importAia } = require('./archive');
const { findComponent, formatComponentList, formatComponentDescriptor } = require('./describe');
const { buildProject } = require('./build');
const { installToolchain } = require('./toolchain');
const { initProject, addScreen, addAsset } = require('./scaffold');
const { inspectTarget, runDoctor } = require('./inspect');
const { addExtension, loadExternalComponents, findProjectRootForScm } = require('./extensions');
const { compileTarget } = require('./dsl');
const { formatTarget } = require('./dsl/formatter');

const VERSION = require('../package.json').version;
const SKIP_DIRS = new Set(['node_modules', '.git', 'build', 'vendor']);

function usage() {
  return [
    'ai2cli - headless local-file App Inventor CLI (scaffolding, inspection, YAIL, preview, release build)',
    '',
    'Usage:',
    '  ai2cli init <dir> --name <AppName> [--package <com.example.app>]',
    '  ai2cli add-screen <ScreenName> --root <project>',
    '  ai2cli add-asset <file> --root <project> [--name <targetName>]',
    '  ai2cli add-extension <file.aix> --root <project>',
    '  ai2cli compile <project-dir | file.ai2> [options]  (compile .ai2 DSL to .scm/.bky)',
    '  ai2cli fmt <project-dir | file.ai2> [--check]       (format .ai2 DSL canonically)',
    '  ai2cli tree <project-dir | .scm | .ai2> [options]  (alias: inspect)',
    '  ai2cli doctor [options]                           (read-only environment check)',
    '  ai2cli generate-yail <target> [options]',
    '  ai2cli generate-yail --screen <Screen> [--root <dir>] [options]',
    '  ai2cli preview <target> [options]',
    '  ai2cli validate <project-dir | .scm | .ai2> [options]   (alias: check)',
    '  ai2cli lint <project-dir | .scm | .ai2> [--strict] [--json]',
    '  ai2cli export <project-dir> [--out <file.aia>] [--no-yail] [options]',
    '  ai2cli import <file.aia> --out <project-dir> [options]',
    '  ai2cli describe [ComponentName] [--root <project|.ai2>] (list components or show metadata/templates)',
    '  ai2cli build [<project-dir | .aia>] [--apk | --aab] [--out <file>] [options]',
    '  ai2cli toolchain install [--sdk <dir> | --from <archive.zip>] [--dir <cache>] [--aab]',
    '  ai2cli help [command]                              (command-specific help)',
    '',
    'Target can be:',
    '  - a .scm file (its sibling .bky and .yail are used by default)',
    '  - a project directory (searched under src/ for <screen>.scm)',
    '  - a screen name such as Screen1 (searched under the current directory)',
    '',
    'Symlink policy:',
    '  Read-only commands (tree, validate, lint) and generate-yail resolve an explicit',
    '  target (.scm/.ai2 file or project directory) through symlinks to its real path,',
    '  deriving sibling .bky/.yail files from that real path. Symlinks encountered while',
    '  scanning a project source/assets tree are still rejected. Write commands',
    '  (init, add-screen, add-asset, add-extension, compile, fmt) reject symlinked',
    '  project roots or source/asset targets.',
    '',
    'Options:',
    '  --screen <name>     Screen name used for directory/name targets, or tree filter (default: Screen1)',
    '  --root <dir>        Project directory to search for a screen name, or',
    '                      the project root for add-screen/add-asset',
    '  --bky <path>        Blocks file (default: sibling .bky of the .scm)',
    '  --package <name>    Package/qualified form name for define-form',
    '                      (default: "main" from youngandroidproject/project.properties)',
    '  --ya-version <n>    Target App Inventor YaVersion for generated .scm files',
    '                      (default: 239, matching hosted App Inventor)',
    '  --name <name>       AppName for init, or target filename for add-asset',
    '  --force             add-asset: overwrite an existing regular-file asset',
    '  --out <path>        Output path: .yail for generate-yail (default: sibling .yail);',
    '                      .aia for export (default: <project-dir>.aia); extracted project',
    '                      directory for import (required)',
    '  --no-yail           Export only: omit fresh generated .yail from the .aia archive',
    '  --aia               Explicit .aia output format for export (default)',
    '  --apk               Build format: APK (default for build)',
    '  --aab               Build: Android App Bundle; toolchain install: install the full variant',
    '  --dex-cache <dir>   Build only: shared dex cache directory for warm rebuilds',
    '                      (default: <user-cache>/dex/<toolchain-fingerprint>)',
    '  --keystore <file>   Build only: sign with this keystore by injecting it as',
    '                      android.keystore into the temporary .aia input',
    '                      (upstream alias AndroidKey, store/key password "android")',
    '  --toolchain <dir>   Build and doctor: explicit buildserver toolchain directory',
    '                      (default: user-cache install, then legacy .toolchain/buildserver)',
    '  --sdk <path>        Toolchain install: Android SDK payload directory/zip or SDK root',
    '  --from <archive>    Toolchain install: local OSS toolchain archive (.zip)',
    '  --dir <cache>       Toolchain install: user cache root (default: OS user cache/ai2cli)',
    '  --variant <name>    Toolchain install: apk | full (default: apk when published, else full)',
    '  --accept-android-sdk-license',
    '                      Toolchain install: accept the Android SDK License and let sdkmanager',
    '                      install platform/build-tools from Google\'s official repository',
    '                      (non-interactive/CI; a TTY install otherwise prompts, default No)',
    '  --sdkmanager <path> Toolchain install: sdkmanager executable override',
    '  --java <path>       Doctor only: java executable (default: AI2CLI_JAVA/JAVA_HOME/PATH/auto)',
    '  --ant <path>        Doctor only: ant executable (default: AI2CLI_ANT/ANT_HOME/PATH/auto)',
    '  --user-name <name>  Build only: buildserver user name for debug key CN',
    '                      (default: ai2cli)',
    '  --repl              Generate REPL-style YAIL instead of app YAIL',
    '  --runtime <mode>    auto | linkedom | jsdom | chromium (default: auto)',
    '  --verbose           Forward engine/browser logs to stderr',
    '  --strict            Fail on warnings (lint and validate)',
    '  --json              Structured JSON output (tree, validate, lint)',
    '  --summary           Tree only: one-line self-describing summary (components=, events=, procedures=)',
    '  --depth <n>         Tree only: maximum component nesting depth (0 = screen root only)',
    '  --no-props          Tree only: omit identifying component properties',
    '  --dsl               Describe only: show .ai2-oriented usage without .bky snippets',
    '  --no-snippets       Describe only: omit .bky mutation snippets',
    '  --quiet             Validate/lint only: suppress success output, keep diagnostics',
    '  --                  End of options; remaining arguments are positional',
    '  --name=value        Long options may also be written with an = value',
    '',
    'Preview options:',
    '  --port <n>          Loopback/LAN HTTP port for the preview bridge (default: 8000)',
    '  --lan               Bind all interfaces and require the session code off-loopback',
    '  --code <code>       Session code for --lan (default: random six letters)',
    '  --usb               Configure adb reverse/forward and launch Companion direct mode',
    '  --device <serial>   ADB device serial when more than one device is connected',
    '  --adb <path>        adb executable path for preview --usb and doctor',
    '                      (default: adb or AI2CLI_ADB)',
    '  --companion-url <u> Push to a Companion HTTPD at this URL (default: 127.0.0.1:8001)',
    '  --no-watch          Do not watch project files for live reload',
    '  --no-push           Serve before/without pushing to a Companion',
    '  -h, --help          Show this help',
    '  -V, --version       Show version',
    '',
    'Environment:',
    '  AI2CLI_CHROME       Chrome/Chromium executable for the chromium fallback runtime',
    '  AI2CLI_TOOLCHAIN    Staged buildserver toolchain directory',
    '  AI2CLI_JAVA         Java executable for the buildserver (else JAVA_HOME/PATH/auto)',
    '  AI2CLI_ANT          Ant executable for doctor/provisioning (else ANT_HOME/PATH/auto)',
    '  AI2CLI_DEX_CACHE    Shared dex cache directory override for warm rebuilds',
  ].join('\n');
}

const COMMAND_HELP = {
  init: `Usage: ai2cli init <dir> --name <AppName> [--package <com.example.app>]

Create a new App Inventor project in a new or empty directory, then validate it.

Options:
  --name <name>       AppName (required)
  --package <name>    Java package identifier (default: com.example.<sanitized-name>)
  --ya-version <n>    Target App Inventor YaVersion (default: 239)
  -h, --help          Show this help`,
  'add-screen': `Usage: ai2cli add-screen <ScreenName> --root <project>

Add a screen to an existing project using its package path.

Options:
  --root <dir>        Project directory (required)
  --ya-version <n>    Target App Inventor YaVersion (default: 239)
  -h, --help          Show this help`,
  'add-asset': `Usage: ai2cli add-asset <file> --root <project> [--name <targetName>]

Copy an asset safely under the project's assets/ directory.

Options:
  --root <dir>        Project directory (required)
  --name <name>       Target asset filename
  --force             Overwrite an existing regular-file asset (refused by default)
  -h, --help          Show this help`,
  'add-extension': `Usage: ai2cli add-extension <file.aix> --root <project>

Install an external component package under assets/external_comps/.

Options:
  --root <dir>        Project directory (required)
  -h, --help          Show this help`,
  compile: `Usage: ai2cli compile <project-dir | file.ai2> [options]

Compile .ai2 DSL modules to canonical .scm/.bky files, then validate and lint.

Options:
  --strict            Fail on lint warnings
  --package <name>    Package/qualified form name override
  --ya-version <n>    Target App Inventor YaVersion (default: 239)
  --runtime <mode>    auto | linkedom | jsdom | chromium (default: auto)
  --verbose           Forward engine/browser logs to stderr
  -h, --help          Show this help`,
  fmt: `Usage: ai2cli fmt <project-dir | file.ai2> [--check]

Format .ai2 DSL modules with deterministic layout and logic formatting.

Options:
  --check             Report files that need formatting without writing
  -h, --help          Show this help`,
  tree: `Usage: ai2cli tree <project-dir | .scm | .ai2> [options]  (alias: inspect)

Print a read-only component hierarchy and top-level block summary.

Options:
  --screen <name>     Only show the named screen
  --summary           One-line self-describing summary (components=, events=, procedures=)
  --depth <n>         Maximum component nesting depth (0 = screen root only)
  --no-props          Omit identifying component properties
  --json              Print structured JSON
  -h, --help          Show this help`,
  doctor: `Usage: ai2cli doctor [options]

Run a read-only environment readiness check.

Options:
  --adb <path>        adb executable path
  --toolchain <dir>   Buildserver toolchain directory
  --java <path>       Java executable path
  --ant <path>        Ant executable path
  -h, --help          Show this help`,
  'generate-yail': `Usage: ai2cli generate-yail <target> [options]
       ai2cli generate-yail --screen <Screen> [--root <dir>] [options]

Generate app-mode or REPL-mode YAIL for a screen.

Options:
  --screen <name>     Screen name (default: Screen1)
  --root <dir>        Project directory for screen-name targets
  --bky <path>        Blocks file (default: sibling .bky of the .scm)
  --package <name>    Package/qualified form name
  --out <path>        Output .yail path (default: sibling .yail)
  --repl              Generate REPL-style YAIL instead of app YAIL
  --runtime <mode>    auto | linkedom | jsdom | chromium (default: auto)
  --verbose           Forward engine/browser logs to stderr
  -h, --help          Show this help`,
  preview: `Usage: ai2cli preview <project-dir | .scm | .ai2> [options]

Validate the project and serve a live Companion preview bridge.

Options:
  --screen <name>     Starting screen (default: main screen from project.properties)
  --root <dir>        Project directory for screen-name targets
  --port <n>          HTTP port for the preview bridge (default: 8000)
  --lan               Bind all interfaces and require the session code off-loopback
  --code <code>       Session code for --lan (default: random six letters)
  --usb               Configure adb reverse/forward and launch Companion direct mode
  --device <serial>   ADB device serial when more than one device is connected
  --adb <path>        adb executable path for preview --usb
  --companion-url <u> Push to a Companion HTTPD at this URL (default: 127.0.0.1:8001)
  --no-watch          Do not watch project files for live reload
  --no-push           Serve before/without pushing to a Companion
  --runtime <mode>    auto | linkedom | jsdom | chromium (default: auto)
  --verbose           Forward engine/browser logs to stderr
  -h, --help          Show this help`,
  validate: `Usage: ai2cli validate <project-dir | .scm | .ai2> [options]  (alias: check)

Run static checks and dry-run YAIL generation without writing files.

Options:
  --package <name>    Package/qualified form name override
  --runtime <mode>    auto | linkedom | jsdom | chromium (default: auto)
  --verbose           Forward engine/browser logs to stderr
  --strict            Fail on warnings
  --json              Print structured JSON results
  --quiet             Suppress success output, keep diagnostics
  -h, --help          Show this help`,
  lint: `Usage: ai2cli lint <project-dir | .scm | .ai2> [options]

Run fast, offline semantic lint checks.

Options:
  --strict            Fail on warnings
  --json              Print structured JSON results
  --quiet             Suppress success output, keep diagnostics
  -h, --help          Show this help`,
  export: `Usage: ai2cli export <project-dir> [options]

Package a deterministic .aia archive.

Options:
  --out <path>        Output .aia path (default: <project-dir>.aia)
  --no-yail           Omit fresh generated .yail from the archive
  --aia               Explicit .aia output format (default)
  --runtime <mode>    auto | linkedom | jsdom | chromium (default: auto)
  --verbose           Forward engine/browser logs to stderr
  -h, --help          Show this help`,
  import: `Usage: ai2cli import <file.aia> --out <project-dir> [options]

Safely unpack an .aia archive into a new or empty directory and validate it.

Options:
  --out <path>        Extracted project directory (required)
  --runtime <mode>    auto | linkedom | jsdom | chromium (default: auto)
  --verbose           Forward engine/browser logs to stderr
  -h, --help          Show this help`,
  describe: `Usage: ai2cli describe [ComponentName] [options]

List components, or show one component's metadata and usage.

Options:
  --root <dir | .ai2> Project directory (or .ai2 file) for external component descriptors
  --dsl               Show .ai2-oriented property/event/method usage, no .bky snippets
  --no-snippets       Omit .bky mutation snippets, keep metadata
  -h, --help          Show this help`,
  build: `Usage: ai2cli build [<project-dir | .aia>] [options]

Release-only build through the upstream buildserver.
The target defaults to the current directory when omitted.

Options:
  --apk               Build an APK (default)
  --aab               Build an Android App Bundle (requires an installed variant with the
                      "aab" capability, e.g. "ai2cli toolchain install --aab")
  --out <path>        Output artifact path
  --dex-cache <dir>   Shared dex cache directory override
                      (default: <user-cache>/dex/<toolchain-fingerprint>)
  --keystore <file>   Sign with this keystore by injecting it into the temporary .aia
  --toolchain <dir>   Explicit buildserver toolchain directory (default: user-cache install,
                      then legacy .toolchain/buildserver)
  --user-name <name>  Buildserver user name for debug key CN (default: ai2cli)
  --runtime <mode>    auto | linkedom | jsdom | chromium (default: auto)
  --verbose           Forward engine/browser logs to stderr
  -h, --help          Show this help`,
  toolchain: `Usage: ai2cli toolchain install [options]

Install the pinned OSS buildserver toolchain into the user cache and attach an
external Android SDK payload. ai2cli never redistributes Android SDK binaries.

Options:
  --from <archive>    Install from a local OSS toolchain archive (.zip) instead of downloading
  --sdk <path>        Android SDK payload directory (files/android.jar + tools/**), .zip,
                      or existing Android SDK root (default: ANDROID_HOME/ANDROID_SDK_ROOT)
  --dir <cache>       User cache root (default: OS user cache /ai2cli)
  --variant <name>    Toolchain variant: apk (APK-only) or full (APK+AAB).
                      Default: apk when the platform's apk archive is published, else full
  --aab               Install a variant with AAB capability (full); equivalent to --variant full
  --accept-android-sdk-license
                      Accept the Android SDK License and let sdkmanager install
                      platforms;android-36 and build-tools;35.0.0 (non-interactive/CI).
                      Without it, an interactive install shows the license notice and
                      prompts "Accept Android SDK License? [y/N]" (default No)
  --sdkmanager <path> sdkmanager executable override
  --release-metadata <file> Toolchain release metadata override
  --verbose           Print install progress
  -h, --help          Show this help`,
  help: `Usage: ai2cli help [command]

Show global usage, or command-specific help for a command such as preview or tree.`,
};

const COMMAND_ALIASES = { check: 'validate', inspect: 'tree' };
const COMMAND_NAMES = Object.keys(COMMAND_HELP);
const ALL_COMMAND_NAMES = COMMAND_NAMES.concat(Object.keys(COMMAND_ALIASES));

function commandHelp(command) {
  if (!command) {
    return usage();
  }
  const canonical = COMMAND_ALIASES[command] || command;
  return COMMAND_HELP[canonical] || null;
}

function editDistance(a, b) {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const grid = Array.from({ length: rows }, () => new Array(cols).fill(0));
  for (let i = 0; i < rows; i++) {
    grid[i][0] = i;
  }
  for (let j = 0; j < cols; j++) {
    grid[0][j] = j;
  }
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      grid[i][j] = Math.min(
        grid[i - 1][j] + 1,
        grid[i][j - 1] + 1,
        grid[i - 1][j - 1] + cost
      );
    }
  }
  return grid[a.length][b.length];
}

function suggestCommands(input) {
  const query = String(input || '').toLowerCase();
  if (!query) {
    return [];
  }
  const matches = [];
  ALL_COMMAND_NAMES.forEach((name, index) => {
    const distance = editDistance(query, name);
    const prefixMatch = query.length >= 2 && name.startsWith(query);
    if (prefixMatch || distance <= 2) {
      matches.push({
        name,
        rank: prefixMatch ? Math.min(distance, 1) : distance,
        index,
      });
    }
  });
  matches.sort((a, b) => a.rank - b.rank || a.index - b.index);
  return matches.slice(0, 3).map((match) => match.name);
}

function unknownCommandMessage(command) {
  const suggestions = suggestCommands(command);
  const lines = [`Unknown command: ${command}`];
  if (suggestions.length > 0) {
    lines.push(`Did you mean: ${suggestions.join(', ')}?`);
  } else {
    lines.push(`Commands: ${COMMAND_NAMES.join(', ')}`);
    const aliases = Object.keys(COMMAND_ALIASES)
      .map((alias) => `${alias}=${COMMAND_ALIASES[alias]}`)
      .join(', ');
    if (aliases) {
      lines.push(`Aliases: ${aliases}`);
    }
  }
  lines.push("Run 'ai2cli help' for all commands or 'ai2cli help <command>' for details.");
  return lines.join('\n');
}

function parseArgs(argv) {
  const opts = {
    runtime: 'auto',
    screen: 'Screen1',
    screenExplicit: false,
    forRepl: false,
    verbose: false,
    lan: false,
    usb: false,
    watch: true,
    push: true,
    includeYail: true,
    aia: false,
    buildExt: 'apk',
    strict: false,
    json: false,
    summary: false,
    depth: null,
    noProps: false,
    dsl: false,
    noSnippets: false,
    quiet: false,
    check: false,
    force: false,
  };
  const positional = [];
  let apkFlag = false;
  let aabFlag = false;
  let index = 0;
  const isOptionToken = (token) =>
    token === '--' || token.startsWith('--') || token === '-h' || token === '-V';
  const take = (name, inline) => {
    if (inline !== undefined) {
      if (inline === '') {
        throw new Error(`Option ${name} requires a value`);
      }
      return inline;
    }
    const next = argv[++index];
    // Separate dash-prefixed values are accepted when they cannot be another
    // known option (for example "-1" or "-x.yail"); use --name=value for
    // values that would otherwise look like an option.
    if (next === undefined || isOptionToken(next)) {
      throw new Error(`Option ${name} requires a value`);
    }
    return next;
  };
  const noValue = (name, inline) => {
    if (inline !== undefined) {
      throw new Error(`Option ${name} does not take a value`);
    }
  };
  for (; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === '--') {
      positional.push(...argv.slice(index + 1));
      break;
    }
    let name = arg;
    let inline;
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      if (eq !== -1) {
        name = arg.slice(0, eq);
        inline = arg.slice(eq + 1);
      }
    }
    switch (name) {
      case '-h':
      case '--help':
        noValue(name, inline);
        opts.help = true;
        break;
      case '-V':
      case '--version':
        noValue(name, inline);
        opts.version = true;
        break;
      case '--screen':
        opts.screen = take(name, inline);
        opts.screenExplicit = true;
        break;
      case '--root':
        opts.root = take(name, inline);
        break;
      case '--bky':
        opts.bky = take(name, inline);
        break;
      case '--package':
        opts.packageName = take(name, inline);
        break;
      case '--ya-version': {
        const raw = take(name, inline);
        if (!/^\d+$/.test(raw) || Number(raw) <= 0) {
          throw new Error(`Invalid --ya-version value: ${raw}`);
        }
        opts.yaVersion = raw;
        break;
      }
      case '--name':
        opts.name = take(name, inline);
        break;
      case '--force':
        noValue(name, inline);
        opts.force = true;
        break;
      case '--out':
        opts.out = take(name, inline);
        break;
      case '--no-yail':
        noValue(name, inline);
        opts.includeYail = false;
        break;
      case '--aia':
        noValue(name, inline);
        opts.aia = true;
        break;
      case '--apk':
        noValue(name, inline);
        if (aabFlag) {
          throw new Error('Options --apk and --aab cannot be used together');
        }
        apkFlag = true;
        opts.buildExt = 'apk';
        break;
      case '--aab':
        noValue(name, inline);
        if (apkFlag) {
          throw new Error('Options --apk and --aab cannot be used together');
        }
        aabFlag = true;
        opts.buildExt = 'aab';
        break;
      case '--dex-cache':
        opts.dexCacheDir = take(name, inline);
        break;
      case '--keystore':
        opts.keystore = take(name, inline);
        break;
      case '--toolchain':
        opts.toolchain = take(name, inline);
        break;
      case '--sdk':
        opts.sdk = take(name, inline);
        break;
      case '--from':
        opts.from = take(name, inline);
        break;
      case '--dir':
        opts.cacheDir = take(name, inline);
        break;
      case '--variant':
        opts.variant = take(name, inline);
        break;
      case '--accept-android-sdk-license':
        noValue(name, inline);
        opts.acceptSdkLicense = true;
        break;
      case '--sdkmanager':
        opts.sdkmanager = take(name, inline);
        break;
      case '--release-metadata':
        opts.releaseMetadata = take(name, inline);
        break;
      case '--java':
        opts.java = take(name, inline);
        break;
      case '--ant':
        opts.ant = take(name, inline);
        break;
      case '--user-name':
        opts.userName = take(name, inline);
        break;
      case '--runtime':
        opts.runtime = take(name, inline);
        break;
      case '--repl':
        noValue(name, inline);
        opts.forRepl = true;
        break;
      case '--verbose':
        noValue(name, inline);
        opts.verbose = true;
        break;
      case '--strict':
        noValue(name, inline);
        opts.strict = true;
        break;
      case '--json':
        noValue(name, inline);
        opts.json = true;
        break;
      case '--summary':
        noValue(name, inline);
        opts.summary = true;
        break;
      case '--depth': {
        const raw = take(name, inline);
        const value = Number(raw);
        if (!Number.isInteger(value) || value < 0) {
          throw new Error(`Invalid --depth value: ${raw}`);
        }
        opts.depth = value;
        break;
      }
      case '--no-props':
        noValue(name, inline);
        opts.noProps = true;
        break;
      case '--dsl':
        noValue(name, inline);
        opts.dsl = true;
        break;
      case '--no-snippets':
        noValue(name, inline);
        opts.noSnippets = true;
        break;
      case '--quiet':
        noValue(name, inline);
        opts.quiet = true;
        break;
      case '--check':
        noValue(name, inline);
        opts.check = true;
        break;
      case '--port': {
        const value = Number(take(name, inline));
        if (!Number.isInteger(value) || value < 0 || value > 65535) {
          throw new Error(`Invalid --port value: ${value}`);
        }
        opts.port = value;
        break;
      }
      case '--lan':
        noValue(name, inline);
        opts.lan = true;
        break;
      case '--code':
        opts.sessionCode = take(name, inline);
        break;
      case '--usb':
        noValue(name, inline);
        opts.usb = true;
        break;
      case '--device':
        opts.device = take(name, inline);
        break;
      case '--adb':
        opts.adb = take(name, inline);
        break;
      case '--companion-url':
        opts.companionUrl = take(name, inline);
        break;
      case '--no-watch':
        noValue(name, inline);
        opts.watch = false;
        break;
      case '--no-push':
        noValue(name, inline);
        opts.push = false;
        break;
      default:
        if (arg.startsWith('-')) {
          throw new Error(`Unknown option: ${arg}`);
        }
        positional.push(arg);
    }
  }
  opts.apkFlag = apkFlag;
  opts.aabFlag = aabFlag;
  return { positional, opts };
}

function walkForFile(dir, filename) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (_) {
    return [];
  }
  const matches = [];
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) {
        continue;
      }
      matches.push(...walkForFile(path.join(dir, entry.name), filename));
    } else if (entry.isFile() && entry.name === filename) {
      matches.push(path.join(dir, entry.name));
    }
  }
  return matches;
}

function resolveInDirectory(root, screen) {
  const candidates = [path.join(root, 'src'), root];
  const seen = new Set();
  const matches = [];
  for (const base of candidates) {
    if (!fs.existsSync(base)) {
      continue;
    }
    for (const match of walkForFile(base, `${screen}.scm`)) {
      const resolved = path.resolve(match);
      if (!seen.has(resolved)) {
        seen.add(resolved);
        matches.push(resolved);
      }
    }
  }
  if (matches.length === 0) {
    return null;
  }
  if (matches.length > 1) {
    throw new Error(
      `Multiple ${screen}.scm files found under ${root}:\n  ` +
        matches.join('\n  ') +
        '\nPass the .scm path directly or narrow with --root.'
    );
  }
  return { scmPath: matches[0] };
}

function resolveTarget(target, opts) {
  if (!target) {
    if (opts.root) {
      const root = path.resolve(opts.root);
      const realRoot = fs.existsSync(root) ? fs.realpathSync(root) : root;
      const found = resolveInDirectory(realRoot, opts.screen);
      if (found) return found;
      throw new Error(`No ${opts.screen}.scm found under ${path.resolve(opts.root)}`);
    }
    throw new Error('Missing target. Provide a .scm path, project directory, or screen name.');
  }
  const absolute = path.resolve(target);
  if (fs.existsSync(absolute)) {
    const stat = fs.statSync(absolute);
    if (stat.isDirectory()) {
      const realRoot = fs.realpathSync(absolute);
      const found = resolveInDirectory(realRoot, opts.screen);
      if (!found) {
        throw new Error(`No ${opts.screen}.scm found under ${absolute}`);
      }
      return found;
    }
    // Explicit file targets are resolved through symlinks so sibling .bky
    // and .yail files come from the real target's directory (read-only
    // commands follow explicit symlinked targets; project scans reject
    // symlinks found inside source/assets trees).
    return { scmPath: fs.realpathSync(absolute) };
  }
  // Convenience: "generate-yail Screen1" resolves the screen name under the
  // current directory (or --root).
  if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(target) && !target.includes(path.sep)) {
    const requestedRoot = opts.root ? path.resolve(opts.root) : process.cwd();
    const root = fs.existsSync(requestedRoot)
      ? fs.realpathSync(requestedRoot)
      : requestedRoot;
    const found = resolveInDirectory(root, target);
    if (found) {
      return found;
    }
  }
  throw new Error(`Target not found: ${target}`);
}

function findProjectProperties(scmPath) {
  let dir = path.dirname(scmPath);
  for (;;) {
    for (const rel of ['youngandroidproject/project.properties', 'project.properties']) {
      const candidate = path.join(dir, rel);
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }
    const parent = path.dirname(dir);
    if (parent === dir) {
      break;
    }
    dir = parent;
  }
  return null;
}

function findProjectPropertiesFromDir(startDir) {
  let dir = path.resolve(startDir);
  for (;;) {
    for (const rel of ['youngandroidproject/project.properties', 'project.properties']) {
      const candidate = path.join(dir, rel);
      try {
        if (fs.statSync(candidate).isFile()) {
          return candidate;
        }
      } catch (_) {
        // Try the next candidate.
      }
    }
    const parent = path.dirname(dir);
    if (parent === dir) {
      break;
    }
    dir = parent;
  }
  return null;
}

function resolveProjectLayout(propertiesFile) {
  if (!propertiesFile) {
    return { projectRoot: null, sourceDir: null, assetsDir: null };
  }
  const propsDir = path.dirname(propertiesFile);
  const standard =
    path.basename(propsDir) === 'youngandroidproject' &&
    path.basename(propertiesFile) === 'project.properties';
  const projectRoot = standard ? path.dirname(propsDir) : propsDir;
  const props = readJavaProperties(propertiesFile);
  const sourceRel = props.source || (standard ? '../src' : 'src');
  const assetsRel = props.assets || (standard ? '../assets' : 'assets');
  return {
    projectRoot,
    sourceDir: path.resolve(propsDir, sourceRel),
    assetsDir: path.resolve(propsDir, assetsRel),
  };
}

function resolveAssetsDir(scmPath, propertiesFile) {
  if (propertiesFile) {
    const props = readJavaProperties(propertiesFile);
    if (props.assets) {
      return path.resolve(path.dirname(propertiesFile), props.assets);
    }
    return path.resolve(path.dirname(propertiesFile), '..', 'assets');
  }
  let dir = path.dirname(scmPath);
  for (;;) {
    const candidate = path.join(dir, 'assets');
    if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
      return candidate;
    }
    const parent = path.dirname(dir);
    if (parent === dir) {
      break;
    }
    dir = parent;
  }
  return path.join(path.dirname(scmPath), 'assets');
}

function lanAddresses() {
  const addresses = [];
  const interfaces = os.networkInterfaces();
  for (const list of Object.values(interfaces)) {
    for (const info of list || []) {
      if (info.family === 'IPv4' && !info.internal) {
        addresses.push(info.address);
      }
    }
  }
  return addresses;
}

function resolvePackageName(scmPath, opts) {
  if (opts.packageName) {
    return opts.packageName;
  }
  const propertiesFile = findProjectProperties(scmPath);
  if (propertiesFile) {
    const props = readJavaProperties(propertiesFile);
    if (props.main) {
      const screenName = path.basename(scmPath, path.extname(scmPath));
      const lastDot = props.main.lastIndexOf('.');
      const mainScreen = lastDot === -1 ? props.main : props.main.slice(lastDot + 1);
      if (mainScreen === screenName || lastDot === -1) {
        return props.main;
      }
      return `${props.main.slice(0, lastDot)}.${screenName}`;
    }
  }
  throw new Error(
    'Package name is required. Pass --package <name>, or provide a project with ' +
      'youngandroidproject/project.properties containing main=<qualified form name>.'
  );
}

async function main(argv) {
  const { positional, opts } = parseArgs(argv);
  const [command, target, ...extra] = positional;
  if (opts.help) {
    if (!command) {
      console.log(usage());
      return 0;
    }
    const help = commandHelp(command);
    if (!help) {
      throw new Error(unknownCommandMessage(command));
    }
    console.log(help);
    return 0;
  }
  if (opts.version) {
    console.log(`ai2cli ${VERSION} (appinventor-sources ${UPSTREAM_COMMIT})`);
    return 0;
  }
  if (command === 'help') {
    if (extra.length > 0) {
      throw new Error(`Unexpected extra argument(s): ${extra.join(' ')}`);
    }
    if (!target) {
      console.log(usage());
      return 0;
    }
    const help = commandHelp(target);
    if (!help) {
      throw new Error(unknownCommandMessage(target));
    }
    console.log(help);
    return 0;
  }
  if (positional.length === 0) {
    console.log(usage());
    return 1;
  }
  if (extra.length > 0) {
    throw new Error(`Unexpected extra argument(s): ${extra.join(' ')}`);
  }
  if (command === 'init') {
    return runInit(target, opts);
  }
  if (command === 'add-screen') {
    return runAddScreen(target, opts);
  }
  if (command === 'add-asset') {
    return runAddAsset(target, opts);
  }
  if (command === 'add-extension') {
    return runAddExtension(target, opts);
  }
  if (command === 'compile') {
    return runCompile(target, opts);
  }
  if (command === 'fmt') {
    return runFmt(target, opts);
  }
  if (command === 'tree' || command === 'inspect') {
    return runTree(target, opts);
  }
  if (command === 'doctor') {
    return runDoctorCommand(opts);
  }
  if (command === 'preview') {
    return runPreview(target, opts);
  }
  if (command === 'validate' || command === 'check') {
    return runValidate(target, opts);
  }
  if (command === 'lint') {
    return runLint(target, opts);
  }
  if (command === 'export') {
    return runExport(target, opts);
  }
  if (command === 'import') {
    return runImport(target, opts);
  }
  if (command === 'describe') {
    return runDescribe(target, opts);
  }
  if (command === 'build') {
    return runBuild(target, opts);
  }
  if (command === 'toolchain') {
    return runToolchain(target, opts);
  }
  if (command !== 'generate-yail') {
    throw new Error(unknownCommandMessage(command));
  }

  const { scmPath } = resolveTarget(target, opts);
  const bkyPath = opts.bky
    ? path.resolve(opts.bky)
    : scmPath.replace(/\.scm$/i, '.bky');
  if (!fs.existsSync(bkyPath)) {
    throw new Error(`Blocks file not found: ${bkyPath}. Pass --bky <path>.`);
  }
  const packageName = resolvePackageName(scmPath, opts);
  const outPath = opts.out ? path.resolve(opts.out) : scmPath.replace(/\.scm$/i, '.yail');

  const result = await generateYail({
    scmPath,
    bkyPath,
    packageName,
    outPath,
    forRepl: opts.forRepl,
    runtime: opts.runtime,
    verbose: opts.verbose,
  });

  const components = result.components
    .filter((component) => component.type !== 'Form')
    .map((component) => component.name + ':' + component.type);
  console.log(`Generated ${result.outPath}`);
  console.log(`  form: ${result.formName}`);
  console.log(`  package: ${result.packageName}`);
  console.log(
    `  runtime: ${result.runtime}` +
      (result.fallbackReason ? ` (fallback: ${result.fallbackReason})` : '')
  );
  console.log(`  blocks: ${result.blockCount} (top-level ${result.topLevelBlockCount})`);
  console.log(`  components: ${components.length ? components.join(', ') : '(none)'}`);
  return 0;
}

async function runInit(target, opts) {
  if (!target) {
    throw new Error('init requires a target directory');
  }
  if (!opts.name) {
    throw new Error('init requires --name <AppName>');
  }
  const result = initProject({
    dir: target,
    name: opts.name,
    packageName: opts.packageName,
    yaVersion: opts.yaVersion,
  });
  console.log(`Initialized ${result.appName} at ${result.projectDir}`);
  console.log(`  package: ${result.packageName}`);
  console.log(`  main: ${result.main}`);
  console.log(
    `  metadata: YaVersion ${result.metadata.yaVersion}, Form $Version ${result.metadata.formVersion}`
  );
  return runValidate(result.projectDir, opts);
}

async function runAddScreen(screenName, opts) {
  if (!screenName) {
    throw new Error('add-screen requires a screen name');
  }
  if (!opts.root) {
    throw new Error('add-screen requires --root <project>');
  }
  const result = addScreen({ root: opts.root, name: screenName, yaVersion: opts.yaVersion });
  console.log(`Added screen ${result.screenName} to ${result.screenScmPath}`);
  console.log(`  package: ${result.packageName}`);
  return runValidate(result.projectDir, opts);
}

function runAddAsset(file, opts) {
  if (!file) {
    throw new Error('add-asset requires a source file');
  }
  if (!opts.root) {
    throw new Error('add-asset requires --root <project>');
  }
  const result = addAsset({
    root: opts.root,
    file,
    name: opts.name,
    force: opts.force === true,
  });
  console.log(`Added asset ${result.name} to ${result.targetPath}`);
  console.log(`  bytes: ${result.bytes}`);
  return 0;
}

function runAddExtension(file, opts) {
  if (!file) {
    throw new Error('add-extension requires a .aix file');
  }
  if (!opts.root) {
    throw new Error('add-extension requires --root <project>');
  }
  const result = addExtension({ root: opts.root, file });
  console.log(`Added extension ${result.package} to ${result.targetDir}`);
  for (const component of result.components) {
    console.log(`  component: ${component.name} ($Version ${component.version})`);
    console.log(`  type: ${component.type}`);
  }
  console.log(`  files: ${result.files.length}`);
  return 0;
}

function runTree(target, opts) {
  if (!target) {
    throw new Error('tree requires a project directory, .scm, or .ai2 file');
  }
  process.stdout.write(
    inspectTarget(target, {
      screen: opts.screenExplicit ? opts.screen : null,
      summary: opts.summary,
      depth: opts.depth,
      noProps: opts.noProps,
      json: opts.json,
    })
  );
  return 0;
}

function runDoctorCommand(opts) {
  const result = runDoctor({
    adbPath: opts.adb,
    toolchainDir: opts.toolchain,
    javaPath: opts.java,
    antPath: opts.ant,
  });
  for (const line of result.lines) {
    console.log(line);
  }
  return result.ok ? 0 : 1;
}

function printUsbManualSteps(port) {
  console.log('  Loopback-only server. To connect a phone over USB, rerun with --usb, or manually:');
  console.log(`    adb reverse tcp:${port} tcp:${port}`);
  console.log('    adb forward tcp:8001 tcp:8001');
  console.log(
    '    adb shell am start -a android.intent.action.VIEW -n edu.mit.appinventor.aicompanion3/.Screen1 --ez rundirect true'
  );
}

function printValidationReport(result) {
  const scopeLabel = result.scope === 'screen' ? 'screen' : 'project';
  console.log(
    `${result.ok ? 'Validation OK' : 'Validation FAILED'}: ${result.target} (${scopeLabel})`
  );
  if (result.propertiesPath) {
    const rel = path.relative(result.projectRoot, result.propertiesPath);
    console.log(`  properties: ${rel && !rel.startsWith('..') ? rel : result.propertiesPath}`);
    if (result.main) {
      console.log(`  main: ${result.main}`);
    }
  }
  for (const screen of result.screens) {
    console.log(
      `  screen ${screen.name}: OK (package ${screen.packageName}, runtime ${screen.runtime}, ` +
        `blocks ${screen.blockCount}, components ${screen.components.length})`
    );
  }
  if (result.assets.length > 0 || result.assetReferences.length > 0) {
    console.log(
      `  assets: ${result.assets.length} file(s), ${result.assetReferences.length} reference(s)`
    );
  }
  for (const warning of result.warnings) {
    console.log(`  warning: ${warning}`);
  }
  for (const error of result.errors) {
    console.error(`  error: ${error}`);
  }
}

async function runValidate(target, opts) {
  if (!target) {
    throw new Error('validate requires a project directory, .scm, or .ai2 file');
  }
  const result = await validateProject({
    target,
    packageName: opts.packageName,
    runtime: opts.runtime,
    verbose: opts.verbose,
    strict: opts.strict,
  });
  if (opts.json) {
    console.log(
      JSON.stringify(
        {
          ok: result.ok,
          strict: result.strict,
          target: result.target,
          scope: result.scope,
          errors: result.errors,
          warnings: result.warnings,
          screens: result.screens.map((screen) => ({
            name: screen.name,
            packageName: screen.packageName,
            runtime: screen.runtime,
            blockCount: screen.blockCount,
            topLevelBlockCount: screen.topLevelBlockCount,
            hasEvents: screen.hasEvents,
            componentCount: screen.components.length,
          })),
          assets: result.assets.length,
          assetReferences: result.assetReferences.length,
        },
        null,
        2
      )
    );
    return result.ok ? 0 : 1;
  }
  if (opts.quiet) {
    for (const warning of result.warnings) {
      console.log(`  warning: ${warning}`);
    }
    for (const error of result.errors) {
      console.error(`  error: ${error}`);
    }
    return result.ok ? 0 : 1;
  }
  printValidationReport(result);
  return result.ok ? 0 : 1;
}

function runLint(target, opts) {
  if (!target) {
    throw new Error('lint requires a project directory, .scm, or .ai2 file');
  }
  const result = lintTarget(target);
  const failed = result.errors.length > 0 || (opts.strict && result.warnings.length > 0);
  if (opts.json) {
    console.log(
      JSON.stringify(
        {
          ok: !failed,
          strict: Boolean(opts.strict),
          target: result.target,
          scope: result.scope,
          screens: result.screens.length,
          warningCount: result.warnings.length,
          warnings: result.warnings,
          errors: result.errors,
        },
        null,
        2
      )
    );
    return failed ? 1 : 0;
  }
  if (opts.quiet) {
    for (const issue of result.warnings) {
      console.log(`  warning: ${formatIssue(issue)}`);
    }
    for (const error of result.errors) {
      console.error(`  error: ${error}`);
    }
    return failed ? 1 : 0;
  }
  const scopeLabel = result.scope === 'screen' ? 'screen' : 'project';
  if (result.errors.length > 0) {
    console.log(`Lint FAILED: ${result.target} (${scopeLabel})`);
  } else if (result.warnings.length > 0) {
    const label = opts.strict ? 'Lint FAILED (strict warnings)' : 'Lint warnings';
    console.log(
      `${label}: ${result.target} (${result.warnings.length} warning(s), ` +
        `${result.screens.length} screen(s))`
    );
  } else {
    console.log(`Lint OK: ${result.target} (${scopeLabel}, ${result.screens.length} screen(s))`);
  }
  for (const issue of result.warnings) {
    console.log(`  warning: ${formatIssue(issue)}`);
  }
  for (const error of result.errors) {
    console.error(`  error: ${error}`);
  }
  return failed ? 1 : 0;
}

async function runCompile(target, opts) {
  if (!target) {
    throw new Error('compile requires a project directory or .ai2 file');
  }
  const result = await compileTarget(target, {
    strict: opts.strict,
    runtime: opts.runtime,
    verbose: opts.verbose,
    packageName: opts.packageName,
    yaVersion: opts.yaVersion,
  });
  console.log(`Compiled ${result.screens.length} screen(s) from .ai2`);
  const displayBase = result.projectDir || path.dirname(result.screens[0].scmPath);
  for (const screen of result.screens) {
    console.log(`  screen ${screen.screenName}:`);
    console.log(`    scm: ${screen.scmPath}`);
    console.log(`    bky: ${screen.bkyPath}`);
    console.log(
      `    modules (${screen.modules.length}): ` +
        screen.modules
          .map((file) => {
            const rel = path.relative(displayBase, file);
            return rel && !rel.startsWith('..' + path.sep) && rel !== '..' ? rel : file;
          })
          .join(', ')
    );
  }
  printValidationReport(result.validation);
  const lint = result.lint;
  const lintFailed = lint.errors.length > 0 || (opts.strict && lint.warnings.length > 0);
  const scopeLabel = lint.scope === 'screen' ? 'screen' : 'project';
  if (lint.errors.length > 0) {
    console.log(`Lint FAILED: ${lint.target} (${scopeLabel})`);
  } else if (lint.warnings.length > 0) {
    const label = opts.strict ? 'Lint FAILED (strict warnings)' : 'Lint warnings';
    console.log(
      `${label}: ${lint.target} (${lint.warnings.length} warning(s), ` +
        `${lint.screens.length} screen(s))`
    );
  } else {
    console.log(`Lint OK: ${lint.target} (${scopeLabel}, ${lint.screens.length} screen(s))`);
  }
  for (const issue of lint.warnings) {
    console.log(`  warning: ${formatIssue(issue)}`);
  }
  for (const error of lint.errors) {
    console.error(`  error: ${error}`);
  }
  return result.ok && !lintFailed ? 0 : 1;
}

function runFmt(target, opts) {
  if (!target) {
    throw new Error('fmt requires a project directory or .ai2 file');
  }
  const result = formatTarget(target, { check: opts.check });
  const changed = result.files.filter((entry) => entry.changed);
  if (opts.check) {
    for (const entry of changed) {
      console.log(`Would reformat: ${entry.file}`);
    }
    if (changed.length === 0) {
      console.log(`All ${result.files.length} .ai2 file(s) already formatted.`);
    }
    return changed.length > 0 ? 1 : 0;
  }
  for (const entry of changed) {
    console.log(`Formatted: ${entry.file}`);
  }
  if (changed.length === 0) {
    console.log(`All ${result.files.length} .ai2 file(s) already formatted.`);
  } else {
    console.log(`Formatted ${changed.length} of ${result.files.length} .ai2 file(s).`);
  }
  return 0;
}

async function runExport(target, opts) {
  if (!target) {
    throw new Error('export requires a project directory');
  }
  const result = await exportAia({
    projectDir: target,
    outPath: opts.out,
    includeYail: opts.includeYail,
    runtime: opts.runtime,
    verbose: opts.verbose,
  });
  console.log(`Exported ${result.outPath}`);
  console.log(`  screens: ${result.screens}`);
  console.log(`  assets: ${result.assets}`);
  console.log(
    `  yail: ${result.includeYail ? 'fresh app-mode (forRepl=false)' : 'omitted (--no-yail)'}`
  );
  console.log(`  entries: ${result.entries.length}`);
  console.log(`  bytes: ${result.bytes}`);
  return 0;
}

async function runImport(target, opts) {
  if (!target) {
    throw new Error('import requires an .aia archive path');
  }
  if (!opts.out) {
    throw new Error('import requires --out <project-dir>');
  }
  const result = await importAia({
    aiaPath: target,
    outDir: opts.out,
    runtime: opts.runtime,
    verbose: opts.verbose,
  });
  console.log(`Imported ${target} -> ${result.outDir}`);
  console.log(`  entries: ${result.entries.length}`);
  console.log(`  screens: ${result.validation.screens.length}`);
  console.log(`  assets: ${result.validation.assets.length}`);
  console.log('Validation OK');
  return 0;
}

async function runBuild(target, opts) {
  const buildTarget = target || '.';
  const result = await buildProject({
    target: buildTarget,
    ext: opts.buildExt || 'apk',
    outPath: opts.out,
    keystorePath: opts.keystore,
    toolchainDir: opts.toolchain,
    userName: opts.userName,
    dexCacheDir: opts.dexCacheDir,
    runtime: opts.runtime,
    verbose: opts.verbose,
    log: (message) => console.log(`[build] ${message}`),
  });
  console.log(`Built ${result.outPath}`);
  console.log(`  format: ${result.ext}`);
  console.log(`  project: ${result.projectName}`);
  console.log(
    `  input: ${result.inputType === 'project' ? 'validated project directory' : 'prepackaged .aia'}`
  );
  if (result.yailMode) {
    console.log(`  yail: ${result.yailMode}`);
  }
  console.log(`  signing: ${result.keystore}`);
  console.log(`  bytes: ${result.bytes}`);
  console.log(`  time: ${(result.durationMs / 1000).toFixed(1)}s`);
  return 0;
}

async function runToolchain(subcommand, opts) {
  if (subcommand !== 'install') {
    throw new Error(
      `Unknown toolchain subcommand: ${subcommand || '(missing)'}\n\n${commandHelp('toolchain')}`
    );
  }
  if (opts.aabFlag && opts.variant && opts.variant !== 'full') {
    throw new Error(
      `Options --aab and --variant ${opts.variant} cannot be used together; --aab installs the full variant`
    );
  }
  // Explicit --variant wins; --aab requests full; otherwise the installer
  // defaults to apk when that variant artifact is available for the platform.
  const variant = opts.variant || (opts.aabFlag ? 'full' : undefined);
  const result = await installToolchain({
    from: opts.from,
    sdkPath: opts.sdk,
    cacheRoot: opts.cacheDir,
    variant,
    acceptSdkLicense: Boolean(opts.acceptSdkLicense),
    interactive: Boolean(process.stdin.isTTY && process.stdout.isTTY),
    sdkmanagerPath: opts.sdkmanager,
    releaseMetadataPath: opts.releaseMetadata,
    log: opts.verbose ? (message) => console.log(`[toolchain] ${message}`) : () => {},
  });
  console.log(`Installed toolchain ${result.variant} for ${result.platform}`);
  console.log(`  toolchain: ${result.toolchainDir}`);
  console.log(`  capabilities: ${result.capabilities.join(', ')}`);
  console.log(`  archive: ${result.archive.source}`);
  console.log(`  archive sha256: ${result.archive.sha256}`);
  if (result.sdk) {
    console.log(`  sdk payload: ${result.sdk.dir} (${result.sdk.sourceType})`);
    console.log(`  sdk entries: ${result.sdk.entries}`);
  }
  return 0;
}

function runDescribe(name, opts = {}) {
  let effectiveName = name;
  let rootValue = opts.root;
  if (name) {
    const absoluteName = path.resolve(name);
    let stat = null;
    try {
      stat = fs.statSync(absoluteName);
    } catch (_) {
      // Not a path; treat it as a component name.
    }
    if (stat && stat.isFile() && /\.ai2$/i.test(absoluteName)) {
      effectiveName = null;
      rootValue = rootValue || absoluteName;
    }
  }
  let root = null;
  if (rootValue) {
    const absoluteRoot = path.resolve(rootValue);
    let rootStat = null;
    try {
      rootStat = fs.statSync(absoluteRoot);
    } catch (_) {
      rootStat = null;
    }
    if (rootStat && rootStat.isFile() && /\.ai2$/i.test(absoluteRoot)) {
      root = findProjectRootForScm(absoluteRoot) || path.dirname(absoluteRoot);
    } else {
      root = absoluteRoot;
    }
  }
  const external = root ? loadExternalComponents(root) : { components: [] };
  if (!effectiveName) {
    console.log(formatComponentList(external.components));
    return 0;
  }
  const component = findComponent(effectiveName, external.components);
  if (!component) {
    throw new Error(
      `Unknown component: ${effectiveName}. Run "ai2cli describe" to list available components.`
    );
  }
  console.log(
    formatComponentDescriptor(component, {
      dsl: opts.dsl,
      noSnippets: opts.noSnippets,
    })
  );
  return 0;
}

async function runPreview(target, opts) {
  // Determine the project properties before resolving the target so preview
  // defaults to the main screen from project.properties (not always Screen1).
  let baseDir = null;
  if (target) {
    const absoluteTarget = path.resolve(target);
    if (fs.existsSync(absoluteTarget)) {
      const stat = fs.statSync(absoluteTarget);
      baseDir = stat.isDirectory() ? absoluteTarget : path.dirname(absoluteTarget);
    }
  }
  if (!baseDir && opts.root) {
    baseDir = path.resolve(opts.root);
  }
  if (!baseDir) {
    baseDir = process.cwd();
  }
  const propsForPreview = findProjectPropertiesFromDir(baseDir);
  const previewProps = propsForPreview ? readJavaProperties(propsForPreview) : {};
  let mainScreenName = null;
  let packagePrefix = null;
  if (previewProps.main && previewProps.main.includes('.')) {
    const lastDot = previewProps.main.lastIndexOf('.');
    packagePrefix = previewProps.main.slice(0, lastDot);
    mainScreenName = previewProps.main.slice(lastDot + 1);
  }

  let selectedScreen = opts.screen;
  if (!opts.screenExplicit && target) {
    const absoluteTarget = path.resolve(target);
    if (fs.existsSync(absoluteTarget)) {
      if (fs.statSync(absoluteTarget).isFile() && /\.scm$/i.test(absoluteTarget)) {
        selectedScreen = path.basename(absoluteTarget, path.extname(absoluteTarget));
      } else if (fs.statSync(absoluteTarget).isFile() && /\.ai2$/i.test(absoluteTarget)) {
        selectedScreen = path.basename(absoluteTarget, path.extname(absoluteTarget)).split('.')[0];
      }
    } else if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(target) && !target.includes(path.sep)) {
      selectedScreen = target;
    }
  }
  if (!opts.screenExplicit && !selectedScreen) {
    selectedScreen = mainScreenName || 'Screen1';
  }
  if (!opts.screenExplicit && selectedScreen === 'Screen1' && mainScreenName) {
    selectedScreen = mainScreenName;
  }
  const targetOpts = { ...opts, screen: selectedScreen };
  let resolvedTarget = target;
  if (target) {
    const absoluteTarget = path.resolve(target);
    if (
      fs.existsSync(absoluteTarget) &&
      fs.statSync(absoluteTarget).isFile() &&
      /\.ai2$/i.test(absoluteTarget)
    ) {
      // Previewing a .ai2 file compiles it once, then the bridge watches it
      // and recompiles on subsequent edits.
      await compileTarget(absoluteTarget, {
        runtime: opts.runtime,
        verbose: opts.verbose,
        yaVersion: opts.yaVersion,
      });
      const screenName = path.basename(absoluteTarget, path.extname(absoluteTarget)).split('.')[0];
      resolvedTarget = path.join(path.dirname(absoluteTarget), `${screenName}.scm`);
    }
  }
  const { scmPath } = resolveTarget(resolvedTarget, targetOpts);
  const bkyPath = opts.bky
    ? path.resolve(opts.bky)
    : scmPath.replace(/\.scm$/i, '.bky');
  if (!fs.existsSync(bkyPath)) {
    throw new Error(`Blocks file not found: ${bkyPath}. Pass --bky <path>.`);
  }
  const screenName = path.basename(scmPath, path.extname(scmPath));
  let packageName;
  if (opts.packageName) {
    packageName = opts.packageName;
  } else if (previewProps.main) {
    packageName =
      mainScreenName === screenName
        ? previewProps.main
        : `${packagePrefix}.${screenName}`;
  } else {
    packageName = resolvePackageName(scmPath, opts);
  }
  const propertiesFile = findProjectProperties(scmPath);
  const assetsDir = resolveAssetsDir(scmPath, propertiesFile);
  const layout = resolveProjectLayout(propertiesFile);
  let projectId = packageName;
  if (propertiesFile) {
    const props = readJavaProperties(propertiesFile);
    if (props.name) {
      projectId = props.name;
    }
  }

  const bridge = createPreviewBridge({
    scmPath,
    bkyPath,
    packageName,
    assetsDir,
    projectRoot: layout.projectRoot,
    sourceDir: layout.sourceDir,
    screen: screenName,
    mainScreenName: mainScreenName || screenName,
    packagePrefix: packagePrefix || (packageName.includes('.') ? packageName.slice(0, packageName.lastIndexOf('.')) : packageName),
    projectId,
    runtime: opts.runtime,
    verbose: opts.verbose,
    port: opts.port,
    lan: opts.lan,
    sessionCode: opts.sessionCode,
    usb: opts.usb ? { device: opts.device, adbPath: opts.adb } : null,
    companionUrl: opts.companionUrl,
    watch: opts.watch,
    push: opts.push,
    log: (message) => console.log(`[preview] ${message}`),
  });

  try {
    await bridge.start();
  } catch (err) {
    if (opts.usb) {
      // setupUsb failures include manual instructions; stop() is safe to call twice.
      await bridge.stop().catch(() => {});
    }
    throw err;
  }

  console.log(`Preview bridge listening on ${bridge.url}`);
  if (bridge.lan) {
    const addresses = lanAddresses();
    if (addresses.length > 0) {
      console.log(`  LAN URL: http://${addresses[0]}:${bridge.port}`);
      console.log(
        `  Companion rendezvous: ${addresses[0]}:${bridge.port} (enable "Use Legacy Connection")`
      );
    } else {
      console.log('  No non-loopback IPv4 address found; LAN clients may be unreachable.');
    }
    console.log(`  Session code: ${bridge.sessionCode}`);
    console.log(
      `  Companion: enter code ${bridge.sessionCode} or scan QR payload ` +
        `${addresses[0] || '<host-ip>'}:${bridge.port};${bridge.sessionCode}`
    );
  } else if (!bridge.usb) {
    printUsbManualSteps(bridge.port);
  } else if (bridge.usb) {
    console.log(
      `  USB device ${bridge.usb.serial}: reverse tcp:${bridge.usb.bridgePort}, forward tcp:8001, Companion direct mode launched`
    );
  }
  console.log(`  YAIL:  ${bridge.url}/preview/yail (revision ${bridge.state.revision})`);
  console.log(`  State: ${bridge.url}/preview/state`);
  console.log(
    `  Screen: ${bridge.screen}` +
      (bridge.state.screens && bridge.state.screens.length > 1
        ? ` (available: ${bridge.state.screens.join(', ')})`
        : '')
  );
  if (bridge.companion) {
    console.log(
      `  Companion target: ${bridge.companion.url} ` +
        `(${bridge.companion.connected ? 'connected' : 'waiting to connect'})`
    );
  }
  console.log('Press Ctrl+C to stop.');

  await new Promise((resolve) => {
    const done = () => {
      process.off('SIGINT', done);
      process.off('SIGTERM', done);
      resolve();
    };
    process.on('SIGINT', done);
    process.on('SIGTERM', done);
  });
  await bridge.stop();
  console.log('Preview bridge stopped.');
  return 0;
}

module.exports = {
  main,
  usage,
  parseArgs,
  resolveTarget,
  resolvePackageName,
  resolveAssetsDir,
  findProjectProperties,
  readJavaProperties,
};

if (require.main === module) {
  main(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((err) => {
      console.error('ai2cli: ' + (err && err.message ? err.message : String(err)));
      process.exitCode = 1;
    });
}
