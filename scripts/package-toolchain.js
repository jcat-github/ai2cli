#!/usr/bin/env node
'use strict';

// Package an OSS-only ai2cli buildserver toolchain archive.
//
// The upstream BuildServer.jar embeds Android SDK resources (/files/android.jar
// and /tools/**). Those are stripped into a separate external SDK classpath
// directory and are never written into the OSS archive. The archive contains the
// repackaged BuildServer.jar, the remaining runtime JARs, a per-JAR license and
// notice bundle, and a manifest describing the split.
//
// Packaging fails if any included JAR lacks license/notice coverage or if an
// Android SDK binary is detected in the archive.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const { readZip, createZip } = require('../src/zip');

const REPO_ROOT = path.resolve(__dirname, '..');
const DEFAULT_SOURCE = path.join(REPO_ROOT, '.toolchain', 'buildserver');
const DEFAULT_CATALOG = path.join(__dirname, 'toolchain-licenses.json');
const DEFAULT_LICENSE_ROOT = path.join(__dirname, 'toolchain-licenses');
const UPSTREAM_REPO = 'https://github.com/mit-cml/appinventor-sources.git';
const UPSTREAM_COMMIT = '7109052d8fd0dac78c54d3bf711e00d787ea04ce';
const VARIANT_CAPABILITIES = {
  apk: ['apk'],
  full: ['apk', 'aab'],
};
const HOST_TOOL_DIRS = { linux: 'linux', darwin: 'mac', win32: 'windows' };
const APK_SUPPORTED_PLATFORMS = ['linux-x64', 'darwin-x64', 'darwin-arm64', 'win32-x64'];
const APK_COMMON_SDK_ENTRIES = new Set([
  'files/android.jar',
  'tools/d8.jar',
  'tools/apksigner.jar',
  'tools/org.apache.http.legacy.jar',
]);
// run/lib JARs proven unused by the CLI APK and full-variant AAB build paths
// (JVM class-load traces on real builds plus jdeps: only the buildserver HTTP
// server mode, iOS tasks, or no class at all reference these). They are
// excluded from both variants; `manifest.excludedJars` records their source
// hashes. Do not remove a JAR here without re-running the real-build evidence.
const CLI_UNUSED_JARS = new Set([
  'activation-1.1.jar',
  'aopalliance-repackaged-2.6.1.jar',
  'grizzly-framework-2.4.4.jar',
  'grizzly-http-2.4.4.jar',
  'grizzly-http-server-2.4.4.jar',
  'hk2-api-2.6.1.jar',
  'hk2-locator-2.6.1.jar',
  'hk2-utils-2.6.1.jar',
  'jakarta.annotation-api-1.3.5.jar',
  'jakarta.inject-2.6.1.jar',
  'jakarta.validation-api-2.0.2.jar',
  'jakarta.ws.rs-api-2.1.6.jar',
  'jaxb-api-2.1.jar',
  'jersey-client-2.41.jar',
  'jersey-common-2.41.jar',
  'jersey-container-grizzly2-http-2.41.jar',
  'jersey-hk2-2.41.jar',
  'jersey-server-2.41.jar',
  'mail-1.4.jar',
  'osgi-resource-locator-1.0.3.jar',
  'stax-api-1.0-2.jar',
]);

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function helpText() {
  return [
    'Usage: node scripts/package-toolchain.js [options]',
    '',
    'Packages an OSS-only buildserver toolchain archive.',
    '',
    'Options:',
    '  --source <dir>        Provisioned toolchain directory (default: .toolchain/buildserver)',
    '  --out <archive.zip>   Output OSS toolchain archive (default: dist/ai2cli-toolchain-full-<platform>.zip)',
    '  --sdk-out <dir>       Write stripped SDK resources to this external classpath directory',
    '  --variant <apk|full>  Toolchain variant (default: full; apk is host-specific)',
    '  --platform <id>       Override platform id (default: <source platform>-<source arch>)',
    '  --upstream-commit <sha> Override upstream commit',
    '  --catalog <file>      Per-JAR license catalog (default: scripts/toolchain-licenses.json)',
    '  --license-root <dir>  License text directory (default: scripts/toolchain-licenses)',
    '  --help                Show this help',
  ].join('\n');
}

function takeValue(arg, argv, index) {
  const value = argv[index + 1];
  if (value === undefined || value.startsWith('--')) {
    throw new Error(`${arg} requires a value`);
  }
  return value;
}

function parseArgs(argv) {
  const options = {
    sourceDir: DEFAULT_SOURCE,
    outPath: undefined,
    sdkOutDir: undefined,
    variant: 'full',
    platform: undefined,
    upstreamCommit: undefined,
    catalogPath: DEFAULT_CATALOG,
    licenseRoot: DEFAULT_LICENSE_ROOT,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    switch (arg) {
      case '--source':
        options.sourceDir = takeValue(arg, argv, i++);
        break;
      case '--out':
        options.outPath = takeValue(arg, argv, i++);
        break;
      case '--sdk-out':
        options.sdkOutDir = takeValue(arg, argv, i++);
        break;
      case '--variant':
        options.variant = takeValue(arg, argv, i++);
        break;
      case '--platform':
        options.platform = takeValue(arg, argv, i++);
        break;
      case '--upstream-commit':
        options.upstreamCommit = takeValue(arg, argv, i++);
        break;
      case '--catalog':
        options.catalogPath = takeValue(arg, argv, i++);
        break;
      case '--license-root':
        options.licenseRoot = takeValue(arg, argv, i++);
        break;
      case '--help':
      case '-h':
        options.help = true;
        break;
      default:
        throw new Error(`Unknown argument: ${arg}`);
    }
  }
  if (!VARIANT_CAPABILITIES[options.variant]) {
    throw new Error(
      `Unsupported variant "${options.variant}" (supported: ${Object.keys(VARIANT_CAPABILITIES).join(', ')})`
    );
  }
  return options;
}

function hostToolDirForPlatform(platform) {
  const platformName = String(platform || '').split('-')[0];
  return HOST_TOOL_DIRS[platformName] || null;
}

/**
 * Split the stripped SDK resources into the payload a variant needs and the
 * entries dropped for that variant. The full variant keeps every resource; the
 * apk variant keeps only files/android.jar, the APK tool JARs (d8, apksigner,
 * org.apache.http.legacy) and the host platform's native tools, dropping
 * bundletool.jar, legacy dx.jar, and non-host platform tools.
 */
function selectSdkPayloadEntries(sourceEntries, variant, platform) {
  if (variant === 'full') {
    return {
      kept: sourceEntries.map((entry) => ({ ...entry })),
      removed: [],
    };
  }
  if (variant !== 'apk') {
    throw new Error(`Unsupported variant "${variant}"`);
  }
  if (!APK_SUPPORTED_PLATFORMS.includes(platform)) {
    throw new Error(
      `The apk variant is not supported for platform ${platform} ` +
        `(supported: ${APK_SUPPORTED_PLATFORMS.join(', ')}). ` +
        'Package the full variant for this host instead.'
    );
  }
  const hostDir = hostToolDirForPlatform(platform);
  const kept = [];
  const removed = [];
  for (const entry of sourceEntries) {
    const name = entry.path;
    if (APK_COMMON_SDK_ENTRIES.has(name) || name.startsWith(`tools/${hostDir}/`)) {
      kept.push({ ...entry });
      continue;
    }
    let reason = 'not-required-for-apk-payload';
    if (name === 'tools/bundletool.jar') {
      reason = 'aab-only';
    } else if (name === 'tools/dx.jar') {
      reason = 'legacy-dx-unused';
    } else if (/^tools\/(linux|mac|windows)\//.test(name)) {
      reason = 'non-host-platform';
    }
    removed.push({ ...entry, reason });
  }
  return { kept, removed };
}

function isSdkBinaryName(name) {
  const base = path.posix.basename(String(name).replace(/\\/g, '/'));
  if (/^(android\.jar|d8\.jar|apksigner\.jar|bundletool\.jar|dx\.jar|org\.apache\.http\.legacy\.jar)$/i.test(base)) {
    return true;
  }
  if (/^(d8|apksigner|bundletool|dx|aapt|aapt2|zipalign)(\.exe)?$/i.test(base)) {
    return true;
  }
  return /^(libc\+\+\.so(\.\d+)*|libwinpthread-1\.dll)$/i.test(base);
}

function isSdkResourcePath(name) {
  const normalized = String(name).replace(/\\/g, '/').replace(/^\/+/, '');
  if (normalized === 'tools' || normalized.startsWith('tools/')) {
    return true;
  }
  return isSdkBinaryName(normalized);
}

/**
 * Find SDK resources/binaries in a list of ZIP entry names.
 * @param {string[]} names
 * @param {string} prefix Optional label prefix for nested entries
 * @returns {Array<{path: string, reason: string}>}
 */
function findSdkLeaksInNames(names, prefix = '', options = {}) {
  const checkToolsRoot = options.checkToolsRoot !== false;
  const leaks = [];
  for (const rawName of names) {
    const name = String(rawName).replace(/\\/g, '/').replace(/^\/+/, '');
    const location = `${prefix}${name}`;
    const isDirectory = name.endsWith('/');
    if (checkToolsRoot && (name === 'tools' || name.startsWith('tools/'))) {
      leaks.push({ path: location, reason: 'sdk-tools-directory' });
    } else if (!isDirectory && isSdkBinaryName(name)) {
      leaks.push({ path: location, reason: 'sdk-binary' });
    }
  }
  return leaks;
}

function findSdkLeaksInJar(buffer, label) {
  let entries;
  try {
    entries = readZip(buffer, { allowDirectoryModeMismatch: true });
  } catch (err) {
    throw new Error(`Cannot inspect JAR ${label} for SDK binaries: ${err.message}`);
  }
  return findSdkLeaksInNames(
    entries.map((entry) => entry.name),
    `${label}!/`,
    { checkToolsRoot: false }
  );
}

function isLicenseNoticeEntry(name) {
  const base = path.posix.basename(name);
  if (/\.(class|java|jar|xml|so|dll|exe|png|jpg|jpeg|gif|json)$/i.test(base)) {
    return false;
  }
  if (/^(LICENSE|LICENCE|NOTICE|COPYING)([-_.].*)?$/i.test(base)) {
    return true;
  }
  return /^about\.html$/i.test(base);
}

/**
 * Strip Android SDK resources from BuildServer.jar.
 * Removed entries are returned with their original names so they can be written
 * to an external SDK classpath directory.
 */
function stripBuildServerJar(buffer) {
  const entries = readZip(buffer);
  const kept = [];
  const removed = [];
  let originalFileEntries = 0;
  for (const entry of entries) {
    if (entry.isDirectory) {
      continue;
    }
    originalFileEntries += 1;
    const name = entry.name;
    if (name === 'files/android.jar' || name === 'tools' || name.startsWith('tools/')) {
      removed.push({ name, data: entry.data });
    } else {
      kept.push({ name, data: entry.data });
    }
  }
  const removedBytes = removed.reduce((total, entry) => total + entry.data.length, 0);
  return {
    buffer: createZip(kept),
    removed,
    removedNames: removed.map((entry) => entry.name),
    removedBytes,
    keptEntries: kept.length,
    originalFileEntries,
  };
}

function readJarLicenseEntries(buffer, jarName) {
  let entries;
  try {
    entries = readZip(buffer, { allowDirectoryModeMismatch: true });
  } catch (err) {
    throw new Error(`Cannot inspect JAR ${jarName} for license notices: ${err.message}`);
  }
  return entries.filter((entry) => !entry.isDirectory && isLicenseNoticeEntry(entry.name));
}

function readCatalog(catalogPath) {
  let catalog;
  try {
    catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  } catch (err) {
    throw new Error(`Cannot read license catalog ${catalogPath}: ${err.message}`);
  }
  if (!catalog || typeof catalog !== 'object' || !catalog.jars || typeof catalog.jars !== 'object') {
    throw new Error(`License catalog ${catalogPath} is missing a "jars" object`);
  }
  return catalog;
}

function readCatalogLicenseFile(licenseRoot, relativeName, jarName, kind) {
  const resolved = path.resolve(licenseRoot, relativeName);
  const root = path.resolve(licenseRoot);
  if (resolved !== root && !resolved.startsWith(root + path.sep)) {
    throw new Error(`Unsafe ${kind} path for ${jarName}: ${relativeName}`);
  }
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    throw new Error(`Missing ${kind} for ${jarName}: ${relativeName}`);
  }
  return fs.readFileSync(resolved);
}

function collectJarLicenses(jarEntries, catalog, licenseRoot) {
  const bundleEntries = [];
  const records = [];
  const missing = [];
  for (const jar of jarEntries) {
    const { name: jarName, data } = jar;
    const catalogEntry = catalog.jars[jarName];
    if (!catalogEntry || typeof catalogEntry !== 'object') {
      missing.push(`${jarName}: no license catalog entry`);
      continue;
    }
    if (!catalogEntry.spdx || typeof catalogEntry.spdx !== 'string') {
      missing.push(`${jarName}: catalog entry is missing an spdx identifier`);
      continue;
    }
    const embedded = readJarLicenseEntries(data, jarName);
    let licenseText = null;
    let licenseArchivePath = null;
    if (catalogEntry.licenseText) {
      try {
        licenseText = readCatalogLicenseFile(
          licenseRoot,
          catalogEntry.licenseText,
          jarName,
          'license text'
        );
        licenseArchivePath = `licenses/jars/${jarName}/catalog/${path.posix.basename(
          catalogEntry.licenseText
        )}`;
      } catch (err) {
        missing.push(err.message);
        continue;
      }
    }
    let noticeText = null;
    let noticeArchivePath = null;
    if (catalogEntry.noticeText) {
      try {
        noticeText = readCatalogLicenseFile(
          licenseRoot,
          catalogEntry.noticeText,
          jarName,
          'notice text'
        );
        noticeArchivePath = `licenses/jars/${jarName}/catalog/${path.posix.basename(
          catalogEntry.noticeText
        )}`;
      } catch (err) {
        missing.push(err.message);
        continue;
      }
    }
    if (!licenseText && !noticeText && embedded.length === 0) {
      missing.push(`${jarName}: no embedded license/notice and no catalog license text`);
      continue;
    }

    const embeddedPaths = [];
    for (const entry of embedded) {
      const relative = entry.name.replace(/\\/g, '/').replace(/^\/+/, '');
      const archivePath = `licenses/jars/${jarName}/embedded/${relative}`;
      bundleEntries.push({ name: archivePath, data: entry.data });
      embeddedPaths.push(archivePath);
    }
    if (licenseText) {
      bundleEntries.push({ name: licenseArchivePath, data: licenseText });
    }
    if (noticeText) {
      bundleEntries.push({ name: noticeArchivePath, data: noticeText });
    }
    records.push({
      path: `run/lib/${jarName}`,
      name: jarName,
      sha256: sha256(data),
      bytes: data.length,
      spdx: catalogEntry.spdx,
      provenance: catalogEntry.provenance || null,
      embeddedLicenseEntries: embeddedPaths,
      catalogLicenseFile: licenseArchivePath,
      catalogNoticeFile: noticeArchivePath,
    });
  }
  return { bundleEntries, records, missing };
}

function listFilesRecursive(root, relative = '') {
  const result = [];
  const absolute = path.join(root, relative);
  for (const entry of fs.readdirSync(absolute, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name)
  )) {
    const childRelative = relative ? path.posix.join(relative, entry.name) : entry.name;
    if (entry.isDirectory()) {
      result.push(...listFilesRecursive(root, childRelative));
    } else if (entry.isFile()) {
      result.push(childRelative);
    }
  }
  return result;
}

function readSourceManifest(sourceDir) {
  const manifestPath = path.join(sourceDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Source toolchain manifest not found: ${manifestPath}`);
  }
  return JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
}

function assertSdkOutUsable(sdkOutDir) {
  if (!sdkOutDir) {
    return;
  }
  if (fs.existsSync(sdkOutDir)) {
    const stat = fs.statSync(sdkOutDir);
    if (!stat.isDirectory()) {
      throw new Error(`--sdk-out path is not a directory: ${sdkOutDir}`);
    }
    if (fs.readdirSync(sdkOutDir).length > 0) {
      throw new Error(`--sdk-out directory must be empty or absent: ${sdkOutDir}`);
    }
  }
}

function writeSdkOverlay(sdkOutDir, removedEntries) {
  fs.mkdirSync(sdkOutDir, { recursive: true });
  for (const entry of removedEntries) {
    const relative = entry.name.replace(/\\/g, '/').replace(/^\/+/, '');
    const target = path.resolve(sdkOutDir, relative);
    const root = path.resolve(sdkOutDir);
    if (target !== root && !target.startsWith(root + path.sep)) {
      throw new Error(`Unsafe SDK resource entry name: ${entry.name}`);
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, entry.data);
    if (/^(aapt|aapt2|zipalign)(\.exe)?$/i.test(path.posix.basename(relative))) {
      try {
        fs.chmodSync(target, 0o755);
      } catch (_) {
        // Windows and filesystems without POSIX modes.
      }
    }
  }
}

function archiveFileRecords(entries) {
  return entries
    .filter((entry) => entry.name !== 'manifest.json')
    .map((entry) => ({
      path: entry.name,
      bytes: entry.data.length,
      sha256: sha256(entry.data),
    }))
    .sort((a, b) => a.path.localeCompare(b.path));
}

function renderLicenseReadme(manifestInfo) {
  const variant = manifestInfo.variant || 'full';
  const sdkPayloadLines =
    variant === 'apk'
      ? [
          'Variant `apk` (APK-only): the external SDK payload requires `files/android.jar`,',
          '`tools/d8.jar`, `tools/apksigner.jar`, `tools/org.apache.http.legacy.jar`, and the',
          'host platform `tools/<host>/` aapt/aapt2/zipalign binaries with their native',
          'libraries. `bundletool.jar`, legacy `dx.jar`, and non-host platform tools are',
          'excluded from the payload and their source hashes are recorded under',
          '`sdkPayload.removedEntries` in `manifest.json`.',
        ]
      : [
          'Variant `full` (APK + AAB): the external SDK payload requires every stripped',
          'resource (`files/android.jar` and all `tools/**` entries, including',
          '`bundletool.jar` and the host platform native tools).',
        ];
  return [
    '# ai2cli toolchain license bundle',
    '',
    'This archive contains only OSS-licensed buildserver components:',
    '- the repackaged MIT App Inventor `run/lib/BuildServer.jar` without Android SDK resources,',
    '- the remaining OSS `run/lib/*.jar` files,',
    '- per-JAR license and notice files under `licenses/jars/`, and',
    '- component notices for the externally supplied Android SDK payload under `licenses/sdk/`.',
    '',
    'The Android SDK payload (`files/android.jar`, `tools/**`: d8, apksigner, bundletool,',
    'dx, aapt/aapt2/zipalign, and native runtime libraries) is **not** included in this archive.',
    'It must be obtained separately from an existing local Android SDK, from Google\'s official',
    'SDK repository after accepting the Android SDK License, or from a user-provided archive.',
    '',
    ...sdkPayloadLines,
    '',
    `Upstream commit: ${manifestInfo.upstreamCommit}`,
    `Source BuildServer.jar SHA-256: ${manifestInfo.sourceBuildServerSha256}`,
    '',
    'See `SBOM.json` for the per-JAR license mapping and SHA-256 hashes.',
    '',
  ].join('\n');
}

/**
 * Package the OSS toolchain archive.
 * @param {object} options Parsed options (see parseArgs)
 */
function packageToolchain(options = {}) {
  const sourceDir = path.resolve(options.sourceDir || DEFAULT_SOURCE);
  const variant = options.variant || 'full';
  if (!VARIANT_CAPABILITIES[variant]) {
    throw new Error(`Unsupported variant "${variant}"`);
  }
  const catalogPath = path.resolve(options.catalogPath || DEFAULT_CATALOG);
  const licenseRoot = path.resolve(options.licenseRoot || DEFAULT_LICENSE_ROOT);
  const sourceManifest = readSourceManifest(sourceDir);
  const upstreamCommit =
    options.upstreamCommit || sourceManifest.upstreamCommit || UPSTREAM_COMMIT;
  const upstreamRepo = sourceManifest.upstreamRepo || UPSTREAM_REPO;
  const platform =
    options.platform ||
    [sourceManifest.platform || process.platform, sourceManifest.arch || process.arch].join('-');
  const libDir = path.join(sourceDir, 'run', 'lib');
  const mainJarPath = path.join(libDir, 'BuildServer.jar');
  if (!fs.existsSync(mainJarPath)) {
    throw new Error(`Source toolchain is missing ${mainJarPath}`);
  }

  const catalog = readCatalog(catalogPath);
  const allJarNames = fs
    .readdirSync(libDir)
    .filter((name) => name.endsWith('.jar'))
    .sort();
  if (!allJarNames.includes('BuildServer.jar')) {
    throw new Error('Source run/lib is missing BuildServer.jar');
  }
  const excludedJarNames = allJarNames.filter((name) => CLI_UNUSED_JARS.has(name));
  const jarNames = allJarNames.filter((name) => !CLI_UNUSED_JARS.has(name));
  const excludedJars = excludedJarNames.map((name) => {
    const data = fs.readFileSync(path.join(libDir, name));
    return {
      path: `run/lib/${name}`,
      name,
      bytes: data.length,
      sha256: sha256(data),
      reason: 'not-loaded-by-cli-apk-or-aab-build-paths',
    };
  });

  const sourceBuildServer = fs.readFileSync(mainJarPath);
  const sourceBuildServerSha256 = sha256(sourceBuildServer);
  const stripped = stripBuildServerJar(sourceBuildServer);
  const buildServerSha256 = sha256(stripped.buffer);

  // The stripped SDK resources are the only Android SDK binaries we know how to
  // separate from BuildServer.jar. Also verify no SDK binary was smuggled into
  // run/lib as a top-level JAR.
  const jarEntries = jarNames.map((name) => ({
    name,
    data: name === 'BuildServer.jar' ? stripped.buffer : fs.readFileSync(path.join(libDir, name)),
  }));

  const leaks = [];
  for (const jar of jarEntries) {
    if (isSdkBinaryName(jar.name)) {
      leaks.push({ path: `run/lib/${jar.name}`, reason: 'sdk-binary' });
    }
    leaks.push(...findSdkLeaksInJar(jar.data, `run/lib/${jar.name}`));
  }
  if (leaks.length > 0) {
    const detail = leaks.map((leak) => `${leak.path} (${leak.reason})`).join(', ');
    throw new Error(`Android SDK binary detected in OSS toolchain archive: ${detail}`);
  }

  const licenseScan = collectJarLicenses(jarEntries, catalog, licenseRoot);
  if (licenseScan.missing.length > 0) {
    throw new Error(
      `Missing license/notice coverage for included JAR(s):\n- ${licenseScan.missing.join('\n- ')}`
    );
  }

  const archiveEntries = [];
  for (const jar of jarEntries) {
    archiveEntries.push({ name: `run/lib/${jar.name}`, data: jar.data });
  }

  // App Inventor license and generated license documentation.
  const appinventorLicensePath = path.join(sourceDir, 'licenses', 'appinventor-LICENSE.txt');
  const appinventorLicense = fs.existsSync(appinventorLicensePath)
    ? fs.readFileSync(appinventorLicensePath)
    : readCatalogLicenseFile(licenseRoot, 'Apache-2.0.txt', 'BuildServer.jar', 'license text');
  archiveEntries.push({
    name: 'licenses/appinventor-LICENSE.txt',
    data: appinventorLicense,
  });
  for (const entry of licenseScan.bundleEntries) {
    archiveEntries.push(entry);
  }

  // Notices for the external (not redistributed) Android SDK payload.
  const sdkNoticeRoot = path.join(licenseRoot, 'sdk');
  if (!fs.existsSync(sdkNoticeRoot)) {
    throw new Error(`SDK component notice directory not found: ${sdkNoticeRoot}`);
  }
  const sdkNoticeFiles = listFilesRecursive(sdkNoticeRoot);
  if (sdkNoticeFiles.length === 0) {
    throw new Error(`SDK component notice directory is empty: ${sdkNoticeRoot}`);
  }
  const sdkNoticePaths = [];
  for (const relative of sdkNoticeFiles) {
    const archivePath = `licenses/sdk/${relative}`;
    archiveEntries.push({
      name: archivePath,
      data: fs.readFileSync(path.join(sdkNoticeRoot, relative)),
    });
    sdkNoticePaths.push(archivePath);
  }

  const sbom = {
    schema: 1,
    generatedAt: new Date().toISOString(),
    upstreamCommit,
    licenseGate: {
      passed: true,
      jarCount: licenseScan.records.length,
      jars: licenseScan.records.map((record) => record.name),
    },
    jars: licenseScan.records,
    sdkPayloadNotices: sdkNoticePaths,
  };
  archiveEntries.push({
    name: 'licenses/SBOM.json',
    data: Buffer.from(JSON.stringify(sbom, null, 2) + '\n'),
  });

  // License README needs manifest fields, which are computed after file records.
  const removedEntries = stripped.removed;
  const sourceSdkEntries = removedEntries
    .map((entry) => ({
      path: entry.name,
      bytes: entry.data.length,
      sha256: sha256(entry.data),
    }))
    .sort((a, b) => a.path.localeCompare(b.path));
  const sdkPayloadSelection = selectSdkPayloadEntries(sourceSdkEntries, variant, platform);
  const sdkPayloadEntries = sdkPayloadSelection.kept;
  const keptSdkPaths = new Set(sdkPayloadEntries.map((entry) => entry.path));
  const overlayEntries = removedEntries.filter((entry) =>
    keptSdkPaths.has(entry.name.replace(/\\/g, '/').replace(/^\/+/, ''))
  );

  const manifestPlaceholder = {
    upstreamCommit,
    sourceBuildServerSha256,
    variant,
  };
  archiveEntries.push({
    name: 'licenses/README.md',
    data: Buffer.from(renderLicenseReadme(manifestPlaceholder)),
  });

  // Fail if a generated license path itself looks like an SDK binary.
  const finalLeaks = findSdkLeaksInNames(archiveEntries.map((entry) => entry.name));
  if (finalLeaks.length > 0) {
    const detail = finalLeaks.map((leak) => `${leak.path} (${leak.reason})`).join(', ');
    throw new Error(`Android SDK binary detected in OSS toolchain archive: ${detail}`);
  }

  const fileRecords = archiveFileRecords(archiveEntries);
  const outPath = path.resolve(
    options.outPath ||
      path.join(REPO_ROOT, 'dist', `ai2cli-toolchain-${variant}-${platform}.zip`)
  );
  const manifest = {
    schema: 2,
    variant,
    platform,
    capabilities: VARIANT_CAPABILITIES[variant],
    upstreamRepo,
    upstreamCommit,
    generatedAt: new Date().toISOString(),
    sourceBuildServerSha256,
    buildServer: {
      path: 'run/lib/BuildServer.jar',
      sha256: buildServerSha256,
      bytes: stripped.buffer.length,
      sourceSha256: sourceBuildServerSha256,
      sourceEntries: stripped.originalFileEntries,
      repackagedEntries: stripped.keptEntries,
      removedEntries: stripped.removedNames.slice().sort(),
      removedBytes: stripped.removedBytes,
    },
    invocation: {
      command: 'java',
      jvmArgs: [
        '-Djava.awt.headless=true',
        '-Dfile.encoding=UTF-8',
        '-cp',
        'run/lib/*:<sdk-classpath-dir>',
      ],
      mainClass: 'com.google.appinventor.buildserver.Main',
      sdkClasspathNote:
        'Place the external SDK resource directory after run/lib/* on the classpath so Compiler.class.getResource("/files/android.jar") and "/tools/**" resolve there.',
    },
    jars: jarNames,
    excludedJars,
    files: fileRecords,
    licenses: archiveEntries
      .map((entry) => entry.name)
      .filter((name) => name.startsWith('licenses/'))
      .sort(),
    licenseGate: {
      passed: true,
      jarCount: licenseScan.records.length,
      sbom: 'licenses/SBOM.json',
      sdkLeaks: [],
    },
    sdkPayload: {
      required: true,
      redistributed: false,
      license:
        'Android SDK License Agreement; obtain from an existing local Android SDK, Google\'s official SDK repository after license acceptance, or a user-provided archive',
      classpathDirectory: 'external SDK resource directory with files/android.jar and tools/**',
      sourceEntries: sourceSdkEntries,
      entries: sdkPayloadEntries,
      removedEntries: sdkPayloadSelection.removed,
      removedBytes: sdkPayloadSelection.removed.reduce((total, entry) => total + entry.bytes, 0),
    },
  };

  archiveEntries.push({
    name: 'manifest.json',
    data: Buffer.from(JSON.stringify(manifest, null, 2) + '\n'),
  });
  const archiveBuffer = createZip(archiveEntries);

  assertSdkOutUsable(options.sdkOutDir);
  if (options.sdkOutDir) {
    writeSdkOverlay(options.sdkOutDir, overlayEntries);
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const tempPath = `${outPath}.tmp-${process.pid}`;
  fs.writeFileSync(tempPath, archiveBuffer);
  fs.renameSync(tempPath, outPath);
  const archiveStat = fs.statSync(outPath);

  const unpackedBytes = archiveEntries.reduce((total, entry) => total + entry.data.length, 0);
  return {
    ok: true,
    archivePath: outPath,
    archiveBytes: archiveStat.size,
    archiveSha256: sha256(archiveBuffer),
    unpackedBytes,
    unpackedFiles: archiveEntries.length,
    sdkOutDir: options.sdkOutDir ? path.resolve(options.sdkOutDir) : null,
    manifest,
    sbom,
    excludedJars,
    removedSdkEntries: removedEntries.map((entry) => entry.name).sort(),
    sdkOverlayEntries: overlayEntries.map((entry) => entry.name).sort(),
    excludedSdkEntries: sdkPayloadSelection.removed.map((entry) => entry.path).sort(),
  };
}

function main(argv = process.argv.slice(2)) {
  let options;
  try {
    options = parseArgs(argv);
  } catch (err) {
    process.stderr.write(`package-toolchain: ${err.message}\n`);
    return 1;
  }
  if (options.help) {
    process.stdout.write(`${helpText()}\n`);
    return 0;
  }
  try {
    const report = packageToolchain(options);
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    return 0;
  } catch (err) {
    process.stderr.write(`package-toolchain: ${err.message}\n`);
    return 1;
  }
}

if (require.main === module) {
  process.exitCode = main();
}

module.exports = {
  VARIANT_CAPABILITIES,
  APK_SUPPORTED_PLATFORMS,
  CLI_UNUSED_JARS,
  parseArgs,
  packageToolchain,
  stripBuildServerJar,
  selectSdkPayloadEntries,
  hostToolDirForPlatform,
  readJarLicenseEntries,
  findSdkLeaksInNames,
  findSdkLeaksInJar,
  isSdkBinaryName,
  isSdkResourcePath,
  helpText,
  main,
};
