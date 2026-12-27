'use strict';

// Shared buildserver toolchain owner: resolution, manifest/capability
// validation, release archive verification, SDK payload preparation, and
// atomic installation into the user cache.
//
// Resolution order (see docs/aegis/plans/2026-12-26-lightweight-apk-build.md):
//   explicit --toolchain / AI2CLI_TOOLCHAIN
//   -> user-cache install (<cache>/toolchain/<commit>/<variant>/<platform>)
//   -> legacy <repo>/.toolchain/buildserver (source-provisioned fallback).
//
// The Android SDK payload is never redistributed by ai2cli. Installs record the
// external SDK directory and verified checksums in install.json so builds stay
// fully offline after installation.

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const http = require('http');
const https = require('https');
const readline = require('readline');
const { readZip, validateEntryName } = require('./zip');
const { UPSTREAM_COMMIT } = require('./upstream');

const REPO_ROOT = path.resolve(__dirname, '..');
const DEFAULT_LEGACY_TOOLCHAIN_DIR = path.join(REPO_ROOT, '.toolchain', 'buildserver');
const DEFAULT_RELEASE_METADATA = path.join(REPO_ROOT, 'scripts', 'toolchain-release.json');
const INSTALL_RECORD = 'install.json';
const MANIFEST_FILE = 'manifest.json';
const HOST_TOOL_DIRS = { linux: 'linux', darwin: 'mac', win32: 'windows' };
const VARIANT_CAPABILITIES = {
  apk: ['apk'],
  full: ['apk', 'aab'],
};
const SUPPORTED_VARIANTS = Object.keys(VARIANT_CAPABILITIES);
const HOST_TOOL_DIR_PATTERN = /^tools\/(linux|mac|windows)\//;
const HOST_SDK_PLATFORM_ID = 'android-36';
const HOST_SDK_BUILD_TOOLS = '35.0.0';

class ToolchainError extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'ToolchainError';
    this.code = code || 'toolchain-error';
  }
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function platformIdFor(platform = process.platform, arch = process.arch) {
  return `${platform}-${arch}`;
}

function hostToolDir(platform = process.platform) {
  return HOST_TOOL_DIRS[platform] || null;
}

/**
 * OS-appropriate user cache root for ai2cli (the directory that contains
 * toolchain/, sdk/, and dex/).
 */
function defaultCacheRoot(env = process.env, platform = process.platform) {
  const home = env.HOME || env.USERPROFILE || os.homedir();
  if (platform === 'win32') {
    const base = env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    return path.join(base, 'ai2cli', 'cache');
  }
  if (platform === 'darwin') {
    return path.join(home, 'Library', 'Caches', 'ai2cli');
  }
  const base = env.XDG_CACHE_HOME || path.join(home, '.cache');
  return path.join(base, 'ai2cli');
}

function resolveCacheRoot(options = {}) {
  const env = options.env || process.env;
  if (options.cacheRoot) {
    return path.resolve(options.cacheRoot);
  }
  return path.resolve(defaultCacheRoot(env));
}

/**
 * Stable content/identity fingerprint for a resolved toolchain. It covers the
 * upstream commit, variant, platform, buildserver and bundled file hashes, and
 * the required SDK payload hashes so a buildserver/tool/d8 upgrade cannot reuse
 * a stale DEX cache. Manifest timestamps and install metadata are excluded.
 */
function toolchainFingerprint(toolchain) {
  if (!toolchain || typeof toolchain !== 'object') {
    throw new ToolchainError('toolchainFingerprint requires a resolved toolchain', 'invalid-toolchain');
  }
  const manifest = toolchain.manifest;
  if (manifest && manifest.schema === 2) {
    const files = (Array.isArray(manifest.files) ? manifest.files : [])
      .filter((record) => record && typeof record.path === 'string')
      .map((record) => [
        record.path,
        String(record.sha256 || '').toLowerCase(),
        record.bytes ?? null,
      ])
      .sort((a, b) => a[0].localeCompare(b[0]));
    const manifestSdkEntries = ((manifest.sdkPayload && manifest.sdkPayload.entries) || [])
      .filter((entry) => entry && typeof entry.path === 'string')
      .map((entry) => [entry.path, String(entry.sha256 || '').toLowerCase()])
      .sort((a, b) => a[0].localeCompare(b[0]));
    const sdkRecords =
      Array.isArray(toolchain.sdkPayloadRecords) && toolchain.sdkPayloadRecords.length > 0
        ? toolchain.sdkPayloadRecords
            .map((record) => [record.path, record.sha256 || ''])
            .sort((a, b) => a[0].localeCompare(b[0]))
        : manifestSdkEntries;
    const canonical = {
      schema: 2,
      upstreamCommit: manifest.upstreamCommit || '',
      variant: manifest.variant || toolchain.variant || '',
      platform: manifest.platform || toolchain.platform || '',
      capabilities: (Array.isArray(manifest.capabilities) ? manifest.capabilities : [])
        .slice()
        .sort(),
      buildServerSha256:
        String((manifest.buildServer && manifest.buildServer.sha256) || '').toLowerCase(),
      files,
      sdkPayload: sdkRecords,
    };
    return sha256(Buffer.from(JSON.stringify(canonical)));
  }

  // Legacy/source-provisioned toolchain without a schema-2 manifest: key by the
  // pinned upstream commit plus the actual BuildServer.jar content so a rebuilt
  // or different legacy toolchain does not share cached DEX entries.
  const jarPath =
    toolchain.mainJar ||
    (toolchain.dir ? path.join(toolchain.dir, 'run', 'lib', 'BuildServer.jar') : null);
  let jarSha256 = '';
  if (jarPath) {
    try {
      jarSha256 = sha256(fs.readFileSync(jarPath));
    } catch (_) {
      jarSha256 = '';
    }
  }
  const canonical = {
    schema: (manifest && manifest.schema) || 0,
    upstreamCommit: (manifest && manifest.upstreamCommit) || UPSTREAM_COMMIT,
    variant: (manifest && manifest.variant) || toolchain.variant || 'legacy',
    platform: (manifest && manifest.platform) || toolchain.platform || platformIdFor(),
    buildServerSha256: jarSha256,
  };
  return sha256(Buffer.from(JSON.stringify(canonical)));
}

/**
 * Default toolchain-scoped DEX cache directory under the shared user cache
 * root. The directory is not created here; build creates it lazily.
 */
function defaultDexCacheDir(toolchain, options = {}) {
  const cacheRoot = resolveCacheRoot({
    cacheRoot: options.cacheRoot,
    env: options.env || process.env,
  });
  return path.join(cacheRoot, 'dex', toolchainFingerprint(toolchain));
}

/**
 * Resolve the DEX cache directory: explicit --dex-cache, then
 * AI2CLI_DEX_CACHE, then the toolchain-scoped user-cache default. Explicit
 * overrides are used exactly as resolved; the default is keyed by toolchain.
 */
function resolveDexCacheDir(toolchain, options = {}) {
  const env = options.env || process.env;
  const explicit = options.dexCacheDir || env.AI2CLI_DEX_CACHE;
  if (explicit) {
    return path.resolve(String(explicit));
  }
  return defaultDexCacheDir(toolchain, { ...options, env });
}

function readJsonFile(filePath, label) {
  let raw;
  try {
    raw = fs.readFileSync(filePath, 'utf8');
  } catch (err) {
    throw new ToolchainError(`Cannot read ${label} at ${filePath}: ${err.message}`, 'missing-file');
  }
  try {
    return JSON.parse(raw);
  } catch (err) {
    throw new ToolchainError(`Invalid ${label} at ${filePath}: ${err.message}`, 'invalid-manifest');
  }
}

/**
 * Read and validate a manifest.json in a toolchain directory. Returns null when
 * no manifest is present (legacy source-provisioned toolchain).
 */
function readToolchainManifest(dir) {
  const manifestPath = path.join(dir, MANIFEST_FILE);
  if (!fs.existsSync(manifestPath)) {
    return null;
  }
  const manifest = readJsonFile(manifestPath, 'toolchain manifest');
  if (!manifest || typeof manifest !== 'object') {
    throw new ToolchainError(
      `Invalid toolchain manifest at ${manifestPath}: expected a JSON object`,
      'invalid-manifest'
    );
  }
  if (manifest.schema === undefined || manifest.schema === 1) {
    return manifest;
  }
  if (manifest.schema !== 2) {
    throw new ToolchainError(
      `Unsupported toolchain manifest schema ${manifest.schema} at ${manifestPath}`,
      'invalid-manifest'
    );
  }
  const requiredStrings = ['variant', 'platform', 'upstreamCommit'];
  for (const field of requiredStrings) {
    if (typeof manifest[field] !== 'string' || manifest[field].length === 0) {
      throw new ToolchainError(
        `Invalid toolchain manifest at ${manifestPath}: missing "${field}"`,
        'invalid-manifest'
      );
    }
  }
  if (!/^[0-9a-f]{40}$/i.test(manifest.upstreamCommit)) {
    throw new ToolchainError(
      `Invalid toolchain manifest at ${manifestPath}: upstreamCommit must be a 40-character hex commit hash`,
      'invalid-manifest'
    );
  }
  if (!Array.isArray(manifest.capabilities) || manifest.capabilities.length === 0) {
    throw new ToolchainError(
      `Invalid toolchain manifest at ${manifestPath}: missing capabilities`,
      'invalid-manifest'
    );
  }
  assertManifestVariantCapabilities(manifest, manifestPath);
  if (
    !manifest.buildServer ||
    typeof manifest.buildServer.sha256 !== 'string' ||
    !/^[0-9a-f]{64}$/i.test(manifest.buildServer.sha256)
  ) {
    throw new ToolchainError(
      `Invalid toolchain manifest at ${manifestPath}: missing buildServer.sha256`,
      'invalid-manifest'
    );
  }
  if (!Array.isArray(manifest.files) || manifest.files.length === 0) {
    throw new ToolchainError(
      `Invalid toolchain manifest at ${manifestPath}: missing files list`,
      'invalid-manifest'
    );
  }
  if (!manifest.sdkPayload || typeof manifest.sdkPayload !== 'object') {
    throw new ToolchainError(
      `Invalid toolchain manifest at ${manifestPath}: missing sdkPayload`,
      'invalid-manifest'
    );
  }
  if (!Array.isArray(manifest.sdkPayload.entries)) {
    throw new ToolchainError(
      `Invalid toolchain manifest at ${manifestPath}: missing sdkPayload.entries`,
      'invalid-manifest'
    );
  }
  validateSdkPayloadEntries(
    manifest.sdkPayload.entries,
    `Invalid toolchain manifest at ${manifestPath}`
  );
  return manifest;
}

/**
 * Capabilities are derived from the variant and the manifest must declare the
 * exact authoritative set: apk -> ["apk"], full -> ["apk", "aab"].
 */
function assertManifestVariantCapabilities(manifest, label) {
  const expected = VARIANT_CAPABILITIES[manifest.variant];
  if (!expected) {
    throw new ToolchainError(
      `Invalid toolchain manifest at ${label}: unsupported variant "${manifest.variant}" ` +
        `(supported: ${SUPPORTED_VARIANTS.join(', ')})`,
      'invalid-manifest'
    );
  }
  const actual = Array.isArray(manifest.capabilities)
    ? manifest.capabilities.slice().sort()
    : [];
  const sortedExpected = expected.slice().sort();
  if (
    actual.length !== sortedExpected.length ||
    actual.some((capability, index) => capability !== sortedExpected[index])
  ) {
    throw new ToolchainError(
      `Invalid toolchain manifest at ${label}: capabilities [${manifest.capabilities.join(', ')}] ` +
        `do not match variant "${manifest.variant}" (expected [${expected.join(', ')}])`,
      'invalid-manifest'
    );
  }
}

/**
 * The SDK payload entries required on this host. Full-variant manifests list
 * the complete stripped resource set (all host platforms); a given host only
 * needs files/android.jar plus its own tools/<host>/ entries and the common
 * tools/*.jar files.
 */
function requiredSdkEntryPaths(manifest, platform = process.platform) {
  const entries = (manifest && manifest.sdkPayload && manifest.sdkPayload.entries) || [];
  const toolDir = hostToolDir(platform);
  const result = [];
  for (const entry of entries) {
    if (!entry || typeof entry.path !== 'string') {
      continue;
    }
    const match = entry.path.match(HOST_TOOL_DIR_PATTERN);
    if (match && toolDir && match[1] !== toolDir) {
      continue;
    }
    result.push(entry);
  }
  return result;
}

function assertInsideRoot(root, relative, label) {
  const resolved = path.resolve(root, relative);
  const base = path.resolve(root);
  if (resolved !== base && !resolved.startsWith(base + path.sep)) {
    throw new ToolchainError(`Unsafe ${label} path: ${relative}`, 'unsafe-path');
  }
  return resolved;
}

/**
 * Validate sdkPayload.entries at manifest/archive verification time: every
 * entry must be an object with a safe relative POSIX path and a SHA-256 hex
 * digest. The path check rejects traversal, absolute paths, backslashes,
 * Windows-reserved names, and case/Unicode-normalization collisions are
 * detected by readZip when the SDK payload itself is an archive.
 */
function validateSdkPayloadEntries(entries, label) {
  for (let index = 0; index < entries.length; index++) {
    const entry = entries[index];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new ToolchainError(
        `${label}: sdkPayload.entries[${index}] must be an object`,
        'invalid-manifest'
      );
    }
    let validated;
    try {
      validated = validateEntryName(entry.path);
    } catch (err) {
      throw new ToolchainError(
        `${label}: unsafe sdkPayload.entries[${index}].path ` +
          `${JSON.stringify(entry.path)}: ${err.message}`,
        'invalid-manifest'
      );
    }
    if (validated.isDirectory) {
      throw new ToolchainError(
        `${label}: sdkPayload.entries[${index}].path must name a file, not a directory: ` +
          JSON.stringify(entry.path),
        'invalid-manifest'
      );
    }
    if (typeof entry.sha256 !== 'string' || !/^[0-9a-f]{64}$/i.test(entry.sha256)) {
      throw new ToolchainError(
        `${label}: sdkPayload entry ${JSON.stringify(entry.path)} must have a ` +
          '64-character hex sha256 digest',
        'invalid-manifest'
      );
    }
  }
}

function validateSdkPayloadDir(sdkDir, manifest, platform = process.platform, options = {}) {
  const required = requiredSdkEntryPaths(manifest, platform);
  const missing = [];
  const records = [];
  for (const entry of required) {
    const absolute = assertInsideRoot(sdkDir, entry.path, 'SDK payload');
    let stat = null;
    try {
      stat = fs.statSync(absolute);
    } catch (_) {
      stat = null;
    }
    if (!stat || !stat.isFile()) {
      missing.push(entry.path);
      continue;
    }
    const data = fs.readFileSync(absolute);
    const digest = sha256(data);
    if (
      options.verifyManifestHash &&
      entry.sha256 &&
      digest !== entry.sha256.toLowerCase()
    ) {
      throw new ToolchainError(
        `SDK payload file ${entry.path} does not match the toolchain manifest checksum`,
        'sdk-checksum-mismatch'
      );
    }
    records.push({ path: entry.path, bytes: data.length, sha256: digest });
  }
  if (missing.length > 0) {
    throw new ToolchainError(
      `Missing Android SDK payload file(s) in ${sdkDir}: ${missing.join(', ')}`,
      'missing-sdk-payload'
    );
  }
  return records;
}

function validateInstallRecordSdk(dir, record, manifest) {
  if (!record || !record.sdk || !record.sdk.dirRelative) {
    return null;
  }
  const sdkDir = path.resolve(dir, record.sdk.dirRelative);
  const required = requiredSdkEntryPaths(manifest);
  const recorded = new Map(
    (Array.isArray(record.sdk.entries) ? record.sdk.entries : []).map((entry) => [
      entry.path,
      entry,
    ])
  );
  const missing = [];
  const records = [];
  for (const entry of required) {
    const absolute = assertInsideRoot(sdkDir, entry.path, 'SDK payload');
    let stat = null;
    try {
      stat = fs.statSync(absolute);
    } catch (_) {
      stat = null;
    }
    if (!stat || !stat.isFile()) {
      missing.push(entry.path);
      continue;
    }
    const digest = sha256(fs.readFileSync(absolute));
    const expected = recorded.get(entry.path);
    if (expected && expected.sha256) {
      if (digest !== String(expected.sha256).toLowerCase()) {
        throw new ToolchainError(
          `Android SDK payload file ${entry.path} has changed since install; ` +
            'rerun "ai2cli toolchain install --sdk <dir>"',
          'sdk-checksum-mismatch'
        );
      }
    }
    records.push({ path: entry.path, sha256: digest });
  }
  if (missing.length > 0) {
    throw new ToolchainError(
      `Android SDK payload is incomplete at ${sdkDir}: missing ${missing.join(', ')}. ` +
        'Rerun "ai2cli toolchain install --sdk <dir>" or pass --sdk to repair it.',
      'missing-sdk-payload'
    );
  }
  return { dir: sdkDir, entries: records };
}

function readInstallRecord(dir) {
  const recordPath = path.join(dir, INSTALL_RECORD);
  if (!fs.existsSync(recordPath)) {
    return null;
  }
  try {
    const record = JSON.parse(fs.readFileSync(recordPath, 'utf8'));
    return record && typeof record === 'object' ? record : null;
  } catch (_) {
    return null;
  }
}

function validateToolchainDir(dir, options = {}) {
  const resolved = path.resolve(dir);
  const libDir = path.join(resolved, 'run', 'lib');
  const mainJar = path.join(libDir, 'BuildServer.jar');
  let stat = null;
  try {
    stat = fs.statSync(mainJar);
  } catch (_) {
    stat = null;
  }
  if (!stat || !stat.isFile() || stat.size === 0) {
    throw missingToolchainError(`Resolved toolchain path: ${resolved}`);
  }
  const manifest = readToolchainManifest(resolved);
  const legacy = !manifest || manifest.schema === undefined || manifest.schema === 1;
  if (legacy) {
    return {
      dir: resolved,
      libDir,
      mainJar,
      manifest,
      source: options.source || 'legacy',
      variant: manifest && manifest.variant ? manifest.variant : 'legacy',
      capabilities: ['apk', 'aab'],
      sdkClasspathDir: options.sdkClasspathDir ? path.resolve(options.sdkClasspathDir) : null,
      sdkPayloadRecords: [],
      legacy: true,
      platform: manifest && manifest.platform ? manifest.platform : undefined,
    };
  }

  const platform = options.platformId || platformIdFor();
  if (manifest.platform !== platform) {
    throw new ToolchainError(
      `Toolchain at ${resolved} is for platform ${manifest.platform}, not ${platform}. ` +
        'Install the matching platform archive with "ai2cli toolchain install".',
      'platform-mismatch'
    );
  }
  const mainData = fs.readFileSync(mainJar);
  if (sha256(mainData) !== manifest.buildServer.sha256.toLowerCase()) {
    throw new ToolchainError(
      `Toolchain manifest checksum mismatch for ${mainJar}; the installation is corrupt. ` +
        'Reinstall with "ai2cli toolchain install --from <archive>".',
      'invalid-manifest'
    );
  }

  let sdkClasspathDir = null;
  let sdkPayloadRecords = [];
  if (manifest.sdkPayload && manifest.sdkPayload.required) {
    const explicitSdk = options.sdkClasspathDir || process.env.AI2CLI_SDK_CLASSPATH;
    if (explicitSdk) {
      sdkClasspathDir = path.resolve(explicitSdk);
      sdkPayloadRecords = validateSdkPayloadDir(sdkClasspathDir, manifest, process.platform);
    } else {
      const record = readInstallRecord(resolved);
      const validatedSdk = validateInstallRecordSdk(resolved, record, manifest);
      if (!validatedSdk) {
        throw new ToolchainError(
          `Toolchain at ${resolved} requires an external Android SDK payload, but no SDK is recorded. ` +
            'Install with "ai2cli toolchain install --sdk <dir>" or set AI2CLI_SDK_CLASSPATH.',
          'missing-sdk-payload'
        );
      }
      sdkClasspathDir = validatedSdk.dir;
      sdkPayloadRecords = validatedSdk.entries;
    }
  }

  return {
    dir: resolved,
    libDir,
    mainJar,
    manifest,
    source: options.source || 'user-cache',
    variant: manifest.variant,
    capabilities: manifest.capabilities.slice(),
    sdkClasspathDir,
    sdkPayloadRecords,
    legacy: false,
    platform: manifest.platform,
  };
}

function capabilityInstallHint(capability) {
  if (capability === 'aab') {
    return 'ai2cli toolchain install --variant full (or ai2cli toolchain install --aab)';
  }
  return 'ai2cli toolchain install';
}

function assertCapability(toolchain, capability) {
  if (!capability) {
    return toolchain;
  }
  if (!toolchain.capabilities.includes(capability)) {
    const label = capability === 'aab' ? 'AAB builds' : `${capability.toUpperCase()} builds`;
    throw new ToolchainError(
      `Toolchain at ${toolchain.dir} (variant ${toolchain.variant}) does not support ${label}. ` +
        `Install a variant with the "${capability}" capability: ` +
        `${capabilityInstallHint(capability)}`,
      'missing-capability'
    );
  }
  return toolchain;
}

function listCacheToolchains(cacheRoot, platformId) {
  const toolchainRoot = path.join(cacheRoot, 'toolchain');
  const found = [];
  let commits = [];
  try {
    commits = fs.readdirSync(toolchainRoot, { withFileTypes: true });
  } catch (_) {
    return found;
  }
  for (const commitEntry of commits) {
    if (!commitEntry.isDirectory()) {
      continue;
    }
    const commitDir = path.join(toolchainRoot, commitEntry.name);
    let variants = [];
    try {
      variants = fs.readdirSync(commitDir, { withFileTypes: true });
    } catch (_) {
      continue;
    }
    for (const variantEntry of variants) {
      if (!variantEntry.isDirectory()) {
        continue;
      }
      const dir = path.join(commitDir, variantEntry.name, platformId);
      if (fs.existsSync(path.join(dir, MANIFEST_FILE))) {
        found.push({ dir, commit: commitEntry.name, variant: variantEntry.name });
      }
    }
  }
  return found;
}

function variantPreference(capability, variant) {
  if (capability === 'apk') {
    if (variant === 'apk') return 0;
    if (variant === 'full') return 1;
    return 2;
  }
  if (variant === 'full') return 0;
  if (variant === 'apk') return 2;
  return 1;
}

function missingToolchainError(extra) {
  return new ToolchainError(
    [
      'Buildserver toolchain not found.',
      'Install the pinned OSS toolchain and supply an Android SDK payload (network is used only for install):',
      '  ai2cli toolchain install --sdk <local-android-sdk-or-payload-dir>',
      'Or install offline from a downloaded archive:',
      '  ai2cli toolchain install --from <archive.zip> --sdk <dir>',
      'Legacy source provisioning (maintainers only) is still available via scripts/provision-buildserver.sh,',
      'or point at an existing directory with --toolchain <dir> / AI2CLI_TOOLCHAIN.',
      'No JDK or toolchain? Use "ai2cli export" and a hosted/CI build instead (see README "Release builds").',
      ...(extra ? [extra] : []),
    ].join('\n'),
    'missing-toolchain'
  );
}

/**
 * Resolve the buildserver toolchain using the shared precedence order.
 * @param {object} options
 * @param {string} [options.toolchainDir] Explicit directory (--toolchain)
 * @param {string} [options.capability] Required capability: 'apk' or 'aab'
 * @param {string} [options.cacheRoot]
 * @param {object} [options.env]
 * @param {string} [options.platformId]
 * @param {string} [options.legacyDir]
 * @param {string} [options.sdkClasspathDir] Explicit external SDK payload
 */
function resolveToolchain(options = {}) {
  const env = options.env || process.env;
  const platformId = options.platformId || platformIdFor();
  const explicit = options.toolchainDir || env.AI2CLI_TOOLCHAIN;
  if (explicit) {
    const dir = path.resolve(explicit);
    const toolchain = validateToolchainDir(dir, {
      source: 'explicit',
      platformId,
      sdkClasspathDir: options.sdkClasspathDir,
    });
    return assertCapability(toolchain, options.capability);
  }

  const cacheRoot = resolveCacheRoot({ cacheRoot: options.cacheRoot, env });
  const candidates = listCacheToolchains(cacheRoot, platformId).sort((a, b) => {
    const aPinned = a.commit === UPSTREAM_COMMIT ? 0 : 1;
    const bPinned = b.commit === UPSTREAM_COMMIT ? 0 : 1;
    if (aPinned !== bPinned) return aPinned - bPinned;
    const aPref = variantPreference(options.capability, a.variant);
    const bPref = variantPreference(options.capability, b.variant);
    if (aPref !== bPref) return aPref - bPref;
    return a.dir.localeCompare(b.dir);
  });
  const failures = [];
  for (const candidate of candidates) {
    let toolchain;
    try {
      toolchain = validateToolchainDir(candidate.dir, {
        source: 'user-cache',
        platformId,
        sdkClasspathDir: options.sdkClasspathDir,
      });
    } catch (err) {
      failures.push(err);
      continue;
    }
    if (options.capability && !toolchain.capabilities.includes(options.capability)) {
      try {
        assertCapability(toolchain, options.capability);
      } catch (err) {
        failures.push(err);
      }
      continue;
    }
    return toolchain;
  }
  if (failures.length > 0) {
    // Prefer an actionable capability/SDK error over a generic missing message.
    const capabilityFailure = failures.find((err) => err.code === 'missing-capability');
    if (capabilityFailure) {
      throw capabilityFailure;
    }
    throw failures[0];
  }

  const legacyDir = path.resolve(options.legacyDir || DEFAULT_LEGACY_TOOLCHAIN_DIR);
  if (fs.existsSync(path.join(legacyDir, 'run', 'lib', 'BuildServer.jar'))) {
    const toolchain = validateToolchainDir(legacyDir, {
      source: 'legacy',
      platformId,
      sdkClasspathDir: options.sdkClasspathDir,
    });
    return assertCapability(toolchain, options.capability);
  }
  throw missingToolchainError();
}

// ---------------------------------------------------------------------------
// Release metadata and archive installation
// ---------------------------------------------------------------------------

function readReleaseMetadata(metadataPath = DEFAULT_RELEASE_METADATA) {
  const metadata = readJsonFile(metadataPath, 'toolchain release metadata');
  if (!metadata || typeof metadata !== 'object' || metadata.schema !== 1) {
    throw new ToolchainError(
      `Unsupported toolchain release metadata at ${metadataPath}`,
      'invalid-release-metadata'
    );
  }
  if (!metadata.archives || typeof metadata.archives !== 'object') {
    metadata.archives = {};
  }
  return metadata;
}

function releaseArchiveEntry(metadata, variant, platformId) {
  const variantArchives = metadata.archives && metadata.archives[variant];
  if (!variantArchives || typeof variantArchives !== 'object') {
    return null;
  }
  const entry = variantArchives[platformId];
  if (!entry || typeof entry !== 'object') {
    return null;
  }
  return entry;
}

/**
 * Default variant for an unspecified online install: prefer the lighter apk
 * variant when that platform's apk archive is published, else the full variant.
 */
function defaultInstallVariant(metadata, platformId) {
  return releaseArchiveEntry(metadata, 'apk', platformId) ? 'apk' : 'full';
}

function validateReleaseEntry(entry, variant, platformId) {
  if (!entry.url || typeof entry.url !== 'string' || !/^https?:\/\//i.test(entry.url)) {
    throw new ToolchainError(
      `Release metadata for ${variant}/${platformId} is missing an http(s) url`,
      'invalid-release-metadata'
    );
  }
  if (!/^[0-9a-f]{64}$/i.test(String(entry.sha256 || ''))) {
    throw new ToolchainError(
      `Release metadata for ${variant}/${platformId} is missing a SHA-256 checksum`,
      'invalid-release-metadata'
    );
  }
  return entry;
}

function downloadArchive(url, destination, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 5) {
      reject(new ToolchainError(`Too many redirects downloading ${url}`, 'download-failed'));
      return;
    }
    const client = url.startsWith('https:') ? https : http;
    const request = client.get(url, (response) => {
      const status = response.statusCode || 0;
      if (status >= 300 && status < 400 && response.headers.location) {
        const next = new URL(response.headers.location, url).toString();
        response.resume();
        downloadArchive(next, destination, redirects + 1).then(resolve, reject);
        return;
      }
      if (status !== 200) {
        response.resume();
        reject(
          new ToolchainError(
            `Download failed (${status}) for ${url}`,
            'download-failed'
          )
        );
        return;
      }
      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('error', (err) =>
        reject(new ToolchainError(`Download failed for ${url}: ${err.message}`, 'download-failed'))
      );
      response.on('end', () => {
        const buffer = Buffer.concat(chunks);
        try {
          fs.mkdirSync(path.dirname(destination), { recursive: true });
          fs.writeFileSync(destination, buffer);
          resolve(buffer);
        } catch (err) {
          reject(
            new ToolchainError(`Cannot write downloaded archive: ${err.message}`, 'install-failed')
          );
        }
      });
    });
    request.on('error', (err) =>
      reject(new ToolchainError(`Download failed for ${url}: ${err.message}`, 'download-failed'))
    );
    request.setTimeout(60000, () => {
      request.destroy(new Error('request timed out'));
    });
  });
}

/**
 * Verify an OSS toolchain archive buffer against its embedded manifest and
 * return its validated file entries. Rejects unexpected extra files.
 */
function verifyToolchainArchive(buffer, options = {}) {
  let entries;
  try {
    entries = readZip(buffer);
  } catch (err) {
    throw new ToolchainError(`Invalid toolchain archive: ${err.message}`, 'invalid-archive');
  }
  const fileEntries = entries.filter((entry) => !entry.isDirectory);
  const manifestEntry = fileEntries.find((entry) => entry.name === MANIFEST_FILE);
  if (!manifestEntry) {
    throw new ToolchainError(
      'Invalid toolchain archive: manifest.json is missing',
      'invalid-archive'
    );
  }
  let manifest;
  try {
    manifest = JSON.parse(manifestEntry.data.toString('utf8'));
  } catch (err) {
    throw new ToolchainError(
      `Invalid toolchain manifest in archive: ${err.message}`,
      'invalid-manifest'
    );
  }
  if (!manifest || manifest.schema !== 2) {
    throw new ToolchainError(
      'Invalid toolchain manifest in archive: expected schema 2',
      'invalid-manifest'
    );
  }
  if (
    typeof manifest.upstreamCommit !== 'string' ||
    !/^[0-9a-f]{40}$/i.test(manifest.upstreamCommit)
  ) {
    throw new ToolchainError(
      'Invalid toolchain manifest in archive: upstreamCommit must be a 40-character hex commit hash',
      'invalid-manifest'
    );
  }
  for (const entry of fileEntries) {
    validateEntryName(entry.name);
  }
  if (!Array.isArray(manifest.files) || manifest.files.length === 0) {
    throw new ToolchainError(
      'Invalid toolchain manifest in archive: missing files list',
      'invalid-manifest'
    );
  }
  if (!Array.isArray(manifest.capabilities) || manifest.capabilities.length === 0) {
    throw new ToolchainError(
      'Invalid toolchain manifest in archive: missing capabilities',
      'invalid-manifest'
    );
  }
  assertManifestVariantCapabilities(manifest, 'archive manifest.json');
  if (
    !manifest.buildServer ||
    typeof manifest.buildServer.sha256 !== 'string' ||
    !/^[0-9a-f]{64}$/i.test(manifest.buildServer.sha256)
  ) {
    throw new ToolchainError(
      'Invalid toolchain manifest in archive: missing buildServer.sha256',
      'invalid-manifest'
    );
  }
  if (!manifest.sdkPayload || !Array.isArray(manifest.sdkPayload.entries)) {
    throw new ToolchainError(
      'Invalid toolchain manifest in archive: missing sdkPayload.entries',
      'invalid-manifest'
    );
  }
  validateSdkPayloadEntries(
    manifest.sdkPayload.entries,
    'Invalid toolchain manifest in archive'
  );
  if (options.variant && manifest.variant !== options.variant) {
    throw new ToolchainError(
      `Toolchain archive variant "${manifest.variant}" does not match requested variant "${options.variant}"`,
      'variant-mismatch'
    );
  }
  if (options.platformId && manifest.platform !== options.platformId) {
    throw new ToolchainError(
      `Toolchain archive platform "${manifest.platform}" does not match host platform "${options.platformId}"`,
      'platform-mismatch'
    );
  }
  const expected = new Map(manifest.files.map((record) => [record.path, record]));
  const actual = new Map(
    fileEntries.filter((entry) => entry.name !== MANIFEST_FILE).map((entry) => [entry.name, entry])
  );
  const unexpected = [...actual.keys()].filter((name) => !expected.has(name));
  if (unexpected.length > 0) {
    throw new ToolchainError(
      `Toolchain archive contains files not listed in its manifest: ${unexpected.join(', ')}`,
      'invalid-archive'
    );
  }
  const missing = [];
  const mismatched = [];
  for (const record of manifest.files) {
    const entry = actual.get(record.path);
    if (!entry) {
      missing.push(record.path);
      continue;
    }
    if (
      entry.data.length !== record.bytes ||
      sha256(entry.data) !== String(record.sha256 || '').toLowerCase()
    ) {
      mismatched.push(record.path);
    }
  }
  if (missing.length > 0 || mismatched.length > 0) {
    const parts = [];
    if (missing.length > 0) parts.push(`missing ${missing.join(', ')}`);
    if (mismatched.length > 0) parts.push(`checksum mismatch for ${mismatched.join(', ')}`);
    throw new ToolchainError(
      `Toolchain archive failed manifest verification: ${parts.join('; ')}`,
      'invalid-archive'
    );
  }
  if (!actual.has('run/lib/BuildServer.jar')) {
    throw new ToolchainError(
      'Invalid toolchain archive: run/lib/BuildServer.jar is missing',
      'invalid-archive'
    );
  }
  const buildServerData = actual.get('run/lib/BuildServer.jar').data;
  if (sha256(buildServerData) !== manifest.buildServer.sha256.toLowerCase()) {
    throw new ToolchainError(
      'Toolchain archive BuildServer.jar does not match manifest.buildServer.sha256',
      'invalid-archive'
    );
  }
  return { manifest, entries: fileEntries };
}

function sortedBuildTools(androidSdkRoot) {
  const buildToolsRoot = path.join(androidSdkRoot, 'build-tools');
  let names = [];
  try {
    names = fs
      .readdirSync(buildToolsRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
      .reverse();
  } catch (_) {
    names = [];
  }
  return names.map((name) => path.join(buildToolsRoot, name));
}

function sortedPlatforms(androidSdkRoot) {
  const platformsRoot = path.join(androidSdkRoot, 'platforms');
  let names = [];
  try {
    names = fs
      .readdirSync(platformsRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
      .reverse();
  } catch (_) {
    names = [];
  }
  return names.map((name) => path.join(platformsRoot, name));
}

function firstExisting(candidates) {
  for (const candidate of candidates) {
    if (candidate) {
      try {
        if (fs.statSync(candidate).isFile()) {
          return candidate;
        }
      } catch (_) {
        // Try next candidate.
      }
    }
  }
  return null;
}

/**
 * Map a standard Android SDK root (ANDROID_HOME / ANDROID_SDK_ROOT) onto the
 * payload paths the buildserver expects. Tools not present in a stock SDK
 * (bundletool, legacy dx) are reported as missing.
 */
function mapAndroidSdkRoot(androidSdkRoot, requiredEntries, platform = process.platform) {
  const platforms = sortedPlatforms(androidSdkRoot);
  const buildTools = sortedBuildTools(androidSdkRoot);
  const toolDir = hostToolDir(platform);
  const mappings = {};
  for (const entry of requiredEntries) {
    const p = entry.path;
    let candidates = [];
    if (p === 'files/android.jar') {
      candidates = platforms.map((dir) => path.join(dir, 'android.jar'));
    } else if (p.startsWith('tools/') && p.split('/').length === 2) {
      const base = path.basename(p);
      if (base === 'org.apache.http.legacy.jar') {
        candidates = platforms.map((dir) =>
          path.join(dir, 'optional', 'org.apache.http.legacy.jar')
        );
      } else if (base === 'bundletool.jar') {
        candidates = buildTools.flatMap((dir) => [
          path.join(dir, 'lib', 'bundletool.jar'),
          path.join(dir, 'lib', 'bundletool-all.jar'),
          path.join(dir, 'bundletool.jar'),
          path.join(dir, 'bundletool-all.jar'),
        ]);
        candidates.push(path.join(androidSdkRoot, 'bundletool.jar'));
        candidates.push(path.join(androidSdkRoot, 'bundletool-all.jar'));
      } else if (base === 'd8.jar' || base === 'apksigner.jar' || base === 'dx.jar') {
        candidates = buildTools.map((dir) => path.join(dir, 'lib', base));
      } else {
        candidates = buildTools.map((dir) => path.join(dir, 'lib', base));
        candidates.push(...buildTools.map((dir) => path.join(dir, base)));
      }
    } else if (p.startsWith('tools/') && toolDir && p.startsWith(`tools/${toolDir}/`)) {
      const rest = p.slice(`tools/${toolDir}/`.length);
      const base = path.basename(rest);
      if (base === 'libc++.so') {
        candidates = buildTools.map((dir) => path.join(dir, 'lib64', 'libc++.so'));
      } else if (base === 'libwinpthread-1.dll') {
        candidates = buildTools.map((dir) => path.join(dir, 'lib64', 'libwinpthread-1.dll'));
      } else if (base === 'aapt' || base === 'aapt2' || base === 'zipalign') {
        candidates = buildTools.flatMap((dir) => [
          path.join(dir, base),
          path.join(dir, 'lib', base),
        ]);
        if (base === 'aapt') {
          candidates.push(...buildTools.map((dir) => path.join(dir, 'lib', 'aapt')));
        }
      } else {
        candidates = [path.join(androidSdkRoot, 'tools', rest)];
      }
    }
    const hit = firstExisting(candidates);
    if (hit) {
      mappings[p] = hit;
    }
  }
  return mappings;
}

function isAndroidSdkRoot(dir) {
  for (const marker of ['platforms', 'build-tools', 'cmdline-tools']) {
    try {
      if (fs.statSync(path.join(dir, marker)).isDirectory()) {
        return true;
      }
    } catch (_) {
      // Not this marker.
    }
  }
  return false;
}

function looksLikeSdkPayloadDir(dir, requiredEntries) {
  if (requiredEntries.length === 0) {
    return false;
  }
  return requiredEntries.some((entry) => {
    const absolute = assertInsideRoot(dir, entry.path, 'SDK payload');
    try {
      return fs.statSync(absolute).isFile();
    } catch (_) {
      return false;
    }
  });
}

function resolveSdkSource(sdkPath, requiredEntries, platform) {
  const resolved = path.resolve(sdkPath);
  let stat;
  try {
    stat = fs.statSync(resolved);
  } catch (_) {
    throw new ToolchainError(
      `Android SDK payload path not found: ${sdkPath}`,
      'missing-sdk-payload'
    );
  }
  if (stat.isDirectory()) {
    if (looksLikeSdkPayloadDir(resolved, requiredEntries)) {
      const missing = requiredEntries
        .map((entry) => entry.path)
        .filter((entryPath) => {
          const absolute = assertInsideRoot(resolved, entryPath, 'SDK payload');
          try {
            return !fs.statSync(absolute).isFile();
          } catch (_) {
            return true;
          }
        });
      if (missing.length > 0) {
        throw new ToolchainError(
          `Android SDK payload directory ${resolved} is missing: ${missing.join(', ')}`,
          'missing-sdk-payload'
        );
      }
      return {
        sourceType: 'directory',
        sdkRoot: resolved,
        files: Object.fromEntries(
          requiredEntries.map((entry) => [
            entry.path,
            assertInsideRoot(resolved, entry.path, 'SDK payload'),
          ])
        ),
      };
    }
    if (isAndroidSdkRoot(resolved)) {
      const mappings = mapAndroidSdkRoot(resolved, requiredEntries, platform);
      const missing = requiredEntries
        .map((entry) => entry.path)
        .filter((entryPath) => !mappings[entryPath]);
      if (missing.length > 0) {
        throw new ToolchainError(
          `Android SDK at ${resolved} is missing the buildserver payload file(s): ${missing.join(', ')}.\n` +
            'A stock Android SDK may not include bundletool.jar or legacy dx.jar. Supply a prepared payload ' +
            'directory with --sdk <dir> (files/android.jar and tools/**), or install bundletool into the SDK.',
          'missing-sdk-payload'
        );
      }
      return { sourceType: 'android-sdk', sdkRoot: resolved, files: mappings };
    }
    throw new ToolchainError(
      `Directory ${resolved} is neither an Android SDK payload (files/android.jar + tools/**) ` +
        'nor an Android SDK root (platforms/ and build-tools/).',
      'missing-sdk-payload'
    );
  }
  if (stat.isFile() && /\.zip$/i.test(resolved)) {
    let entries;
    try {
      entries = readZip(fs.readFileSync(resolved));
    } catch (err) {
      throw new ToolchainError(
        `Invalid Android SDK payload archive ${sdkPath}: ${err.message}`,
        'invalid-archive'
      );
    }
    const files = {};
    for (const entry of entries) {
      if (entry.isDirectory) continue;
      if (requiredEntries.some((required) => required.path === entry.name)) {
        files[entry.name] = entry.data;
      }
    }
    const missing = requiredEntries
      .map((entry) => entry.path)
      .filter((entryPath) => !files[entryPath]);
    if (missing.length > 0) {
      throw new ToolchainError(
        `Android SDK payload archive ${sdkPath} is missing: ${missing.join(', ')}`,
        'missing-sdk-payload'
      );
    }
    return { sourceType: 'archive', sdkRoot: resolved, inlineFiles: files };
  }
  throw new ToolchainError(
    `Android SDK payload path must be a directory or .zip archive: ${sdkPath}`,
    'missing-sdk-payload'
  );
}

function runSdkmanager(sdkmanagerPath, androidSdkRoot, platform, options = {}) {
  const { spawnSync } = require('child_process');
  const packages = [
    `platforms;${HOST_SDK_PLATFORM_ID}`,
    `build-tools;${HOST_SDK_BUILD_TOOLS}`,
  ];
  const env = { ...(options.env || process.env), ANDROID_SDK_ROOT: androidSdkRoot };
  options.log &&
    options.log(
      `Running sdkmanager to install ${packages.join(', ')} into ${androidSdkRoot} (Android SDK License acceptance required)`
    );
  const result = spawnSync(sdkmanagerPath, packages, {
    input: 'y\n'.repeat(10),
    encoding: 'utf8',
    env,
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error) {
    throw new ToolchainError(
      `Failed to run sdkmanager (${sdkmanagerPath}): ${result.error.message}. ` +
        'Install Android command-line tools or pass --sdk <dir> with a prepared payload.',
      'sdkmanager-failed'
    );
  }
  if (result.status !== 0) {
    const tail = String(result.stderr || result.stdout || '')
      .trim()
      .split(/\r?\n/)
      .filter(Boolean)
      .slice(-10)
      .join('\n');
    throw new ToolchainError(
      `sdkmanager exited with status ${result.status}.${tail ? `\n${tail}` : ''}`,
      'sdkmanager-failed'
    );
  }
  return { packages, platform };
}

function sdkLicenseNotice() {
  return [
    'Android SDK License notice:',
    '  ai2cli does not redistribute or mirror Android SDK binaries.',
    '  To install the required Android SDK platform and build-tools, ai2cli will run',
    "  sdkmanager and download them from Google's official SDK repository.",
    '  You must accept the Android SDK License Agreement yourself:',
    '  https://developer.android.com/studio/terms',
    '  A stock Android SDK does not include bundletool.jar; see README "Release builds".',
  ].join('\n');
}

/**
 * Show the Android SDK License notice and ask for explicit acceptance.
 * Defaults to No: only "y"/"yes" proceeds. Resolves false on EOF or decline.
 */
function promptSdkLicense(options = {}) {
  const input = options.input || process.stdin;
  const output = options.output || process.stdout;
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input, output });
    let settled = false;
    const finish = (value) => {
      if (settled) {
        return;
      }
      settled = true;
      rl.close();
      resolve(value);
    };
    rl.on('close', () => finish(false));
    output.write(`${sdkLicenseNotice()}\n`);
    rl.question('Accept Android SDK License? [y/N] ', (answer) => {
      finish(/^y(es)?$/i.test(String(answer).trim()));
    });
  });
}

function findSdkmanager(options, env) {
  if (options.sdkmanagerPath) {
    return options.sdkmanagerPath;
  }
  if (env.AI2CLI_SDKMANAGER) {
    return env.AI2CLI_SDKMANAGER;
  }
  const roots = [];
  if (env.ANDROID_HOME) roots.push(env.ANDROID_HOME);
  if (env.ANDROID_SDK_ROOT) roots.push(env.ANDROID_SDK_ROOT);
  for (const root of roots) {
    for (const rel of [
      path.join('cmdline-tools', 'latest', 'bin', 'sdkmanager'),
      path.join('tools', 'bin', 'sdkmanager'),
      path.join('bin', 'sdkmanager'),
    ]) {
      const candidate = path.join(root, rel);
      try {
        if (fs.statSync(candidate).isFile()) {
          return candidate;
        }
      } catch (_) {
        // Try next location.
      }
    }
  }
  return 'sdkmanager';
}

function detectLocalAndroidSdk(env) {
  for (const candidate of [env.ANDROID_HOME, env.ANDROID_SDK_ROOT]) {
    if (candidate && fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function copySdkPayload(source, requiredEntries, stagingDir) {
  const records = [];
  for (const entry of requiredEntries) {
    const target = assertInsideRoot(stagingDir, entry.path, 'SDK payload');
    fs.mkdirSync(path.dirname(target), { recursive: true });
    let data;
    if (source.inlineFiles && source.inlineFiles[entry.path]) {
      data = source.inlineFiles[entry.path];
    } else {
      const from = source.files[entry.path];
      if (!from) {
        throw new ToolchainError(
          `Missing Android SDK payload file: ${entry.path}`,
          'missing-sdk-payload'
        );
      }
      data = fs.readFileSync(from);
    }
    fs.writeFileSync(target, data);
    if (/^(aapt|aapt2|zipalign)(\.exe)?$/i.test(path.basename(entry.path))) {
      try {
        fs.chmodSync(target, 0o755);
      } catch (_) {
        // Windows / filesystems without POSIX modes.
      }
    }
    const digest = sha256(data);
    if (entry.sha256 && digest === entry.sha256.toLowerCase()) {
      // Matches the upstream pinned payload hash.
    }
    records.push({ path: entry.path, bytes: data.length, sha256: digest });
  }
  return records;
}

function sdkSourceKey(sourceType, records) {
  const digest = sha256(
    Buffer.from(
      JSON.stringify(
        records
          .slice()
          .sort((a, b) => a.path.localeCompare(b.path))
          .map((record) => [record.path, record.sha256])
      )
    )
  );
  return `${sourceType}-${digest.slice(0, 12)}`;
}

async function prepareSdkPayload(options) {
  const manifest = options.manifest;
  const platform = options.platform || process.platform;
  const env = options.env || process.env;
  const requiredEntries = requiredSdkEntryPaths(manifest, platform);
  if (requiredEntries.length === 0) {
    return null;
  }
  const log = options.log || (() => {});
  let source = null;
  let sourceDetail = null;
  let licenseAccepted = false;

  if (options.sdkPath) {
    source = resolveSdkSource(options.sdkPath, requiredEntries, platform);
    sourceDetail = path.resolve(options.sdkPath);
  } else {
    const localSdk = detectLocalAndroidSdk(env);
    if (localSdk) {
      source = resolveSdkSource(localSdk, requiredEntries, platform);
      sourceDetail = localSdk;
    } else {
      let accepted = Boolean(options.acceptSdkLicense);
      if (!accepted && options.interactive) {
        accepted = Boolean(
          options.sdkLicensePrompt
            ? await options.sdkLicensePrompt()
            : await promptSdkLicense({ input: options.input, output: options.output })
        );
        if (!accepted) {
          throw new ToolchainError(
            [
              'Android SDK License was not accepted; no Android SDK components were downloaded.',
              'To continue later:',
              '  ai2cli toolchain install --accept-android-sdk-license',
              'or supply an existing payload with --sdk <dir> (or ANDROID_HOME/ANDROID_SDK_ROOT).',
            ].join('\n'),
            'sdk-license-declined'
          );
        }
      }
      if (!accepted) {
        throw new ToolchainError(
          [
            'No Android SDK payload found. ai2cli does not redistribute Android SDK binaries.',
            'Provide one of:',
            '  --sdk <dir>          prepared payload (files/android.jar + tools/**), Android SDK root, or .zip archive',
            '  ANDROID_HOME / ANDROID_SDK_ROOT  existing local Android SDK',
            '  --accept-android-sdk-license    accept the Android SDK License and install platform/build-tools via sdkmanager',
            'The Android SDK License must be accepted separately from ai2cli.',
          ].join('\n'),
          'missing-sdk-payload'
        );
      }
      const sdkRoot = path.join(options.cacheRoot, 'sdk', 'sdkmanager', platformIdFor());
      fs.mkdirSync(sdkRoot, { recursive: true });
      const sdkmanagerPath = findSdkmanager(options, env);
      runSdkmanager(sdkmanagerPath, sdkRoot, platform, { env, log });
      source = resolveSdkSource(sdkRoot, requiredEntries, platform);
      sourceDetail = sdkRoot;
      licenseAccepted = true;
    }
  }

  const sdkRoot = path.join(options.cacheRoot, 'sdk');
  fs.mkdirSync(sdkRoot, { recursive: true });
  const sdkStaging = fs.mkdtempSync(path.join(sdkRoot, '.stage-'));
  let records;
  try {
    records = copySdkPayload(source, requiredEntries, sdkStaging);
  } catch (err) {
    fs.rmSync(sdkStaging, { recursive: true, force: true });
    throw err;
  }
  const finalKey = sdkSourceKey(source.sourceType, records);
  const sdkTarget = path.join(sdkRoot, finalKey);
  if (fs.existsSync(sdkTarget)) {
    fs.rmSync(sdkStaging, { recursive: true, force: true });
  } else {
    fs.renameSync(sdkStaging, sdkTarget);
  }
  // Record whether the supplied payload exactly matches the upstream manifest hashes.
  const matchesManifestPayload = requiredEntries.every((entry) => {
    const record = records.find((item) => item.path === entry.path);
    return (
      !entry.sha256 ||
      (record && record.sha256 === entry.sha256.toLowerCase())
    );
  });
  return {
    sdkDir: sdkTarget,
    sourceType: source.sourceType,
    sourceDetail,
    licenseAccepted,
    entries: records,
    matchesManifestPayload,
  };
}

function replaceDirectoryAtomically(stagingDir, targetDir) {
  fs.mkdirSync(path.dirname(targetDir), { recursive: true });
  if (!fs.existsSync(targetDir)) {
    fs.renameSync(stagingDir, targetDir);
    return;
  }
  const backupDir = `${targetDir}.backup-${process.pid}-${Date.now()}`;
  fs.renameSync(targetDir, backupDir);
  try {
    fs.renameSync(stagingDir, targetDir);
  } catch (err) {
    try {
      fs.renameSync(backupDir, targetDir);
    } catch (_) {
      // Keep the backup if restoration fails; the error still surfaces.
    }
    throw err;
  }
  fs.rmSync(backupDir, { recursive: true, force: true });
}

/**
 * Read the declared variant from an archive's manifest.json without trusting or
 * fully validating the archive yet. Used to make an unspecified --from install
 * default to the archive's own variant.
 */
function peekArchiveVariant(buffer) {
  try {
    const entries = readZip(buffer);
    const manifestEntry = entries.find(
      (entry) => !entry.isDirectory && entry.name === MANIFEST_FILE
    );
    if (!manifestEntry) {
      return null;
    }
    const manifest = JSON.parse(manifestEntry.data.toString('utf8'));
    return manifest && typeof manifest.variant === 'string' ? manifest.variant : null;
  } catch (_) {
    return null;
  }
}

/**
 * Install an OSS toolchain archive (local or downloaded) plus an external
 * Android SDK payload into the user cache.
 */
async function installToolchain(options = {}) {
  const env = options.env || process.env;
  const log = options.log || (() => {});
  const cacheRoot = resolveCacheRoot({ cacheRoot: options.cacheRoot, env });
  const platformId = options.platformId || platformIdFor();
  const metadataPath = path.resolve(options.releaseMetadataPath || DEFAULT_RELEASE_METADATA);
  const metadata = readReleaseMetadata(metadataPath);

  let archiveBuffer;
  let archiveSha256;
  let archiveSource;
  let fromPath;
  if (options.from) {
    fromPath = path.resolve(options.from);
    try {
      archiveBuffer = fs.readFileSync(fromPath);
    } catch (err) {
      throw new ToolchainError(
        `Cannot read toolchain archive ${fromPath}: ${err.message}`,
        'missing-archive'
      );
    }
    archiveSha256 = sha256(archiveBuffer);
    archiveSource = fromPath;
  }

  // Default variant: explicit --variant/--aab wins; a local archive uses its
  // own manifest variant; an online install prefers the lighter apk variant
  // when that platform's apk archive is published, else falls back to full.
  let variant = options.variant;
  if (!variant && options.from) {
    variant = peekArchiveVariant(archiveBuffer);
  }
  if (!variant) {
    variant = defaultInstallVariant(metadata, platformId);
  }
  if (!VARIANT_CAPABILITIES[variant]) {
    throw new ToolchainError(
      `Unsupported toolchain variant "${variant}" (supported: ${SUPPORTED_VARIANTS.join(', ')})`,
      'variant-mismatch'
    );
  }
  const metadataEntry = releaseArchiveEntry(metadata, variant, platformId);

  if (options.from) {
    if (metadataEntry) {
      validateReleaseEntry(metadataEntry, variant, platformId);
      if (archiveSha256 !== metadataEntry.sha256.toLowerCase()) {
        throw new ToolchainError(
          `SHA-256 mismatch for ${fromPath}: expected ${metadataEntry.sha256} ` +
            `(from ${metadataPath}), got ${archiveSha256}`,
          'checksum-mismatch'
        );
      }
    } else {
      log(
        `No tracked release checksum for ${variant}/${platformId}; accepting local archive ${fromPath} with computed SHA-256 ${archiveSha256}`
      );
    }
  } else {
    if (!metadataEntry) {
      throw new ToolchainError(
        [
          `No published toolchain archive is configured for ${variant}/${platformId} in ${metadataPath}.`,
          'Install offline from a downloaded archive instead:',
          '  ai2cli toolchain install --from <archive.zip> --sdk <local-sdk-or-payload-dir>',
          'Or build the archive from source with scripts/package-toolchain.js (maintainers).',
        ].join('\n'),
        'missing-release'
      );
    }
    const entry = validateReleaseEntry(metadataEntry, variant, platformId);
    log(`Downloading ${variant} toolchain for ${platformId} from ${entry.url}`);
    const tmpDownload = path.join(
      cacheRoot,
      'downloads',
      `toolchain-${variant}-${platformId}-${process.pid}.zip`
    );
    try {
      archiveBuffer = await downloadArchive(entry.url, tmpDownload);
    } finally {
      try {
        fs.rmSync(tmpDownload, { force: true });
      } catch (_) {
        // Best effort cleanup.
      }
    }
    archiveSha256 = sha256(archiveBuffer);
    archiveSource = entry.url;
    if (archiveSha256 !== entry.sha256.toLowerCase()) {
      throw new ToolchainError(
        `SHA-256 mismatch for downloaded archive ${entry.url}: expected ${entry.sha256}, got ${archiveSha256}`,
        'checksum-mismatch'
      );
    }
  }

  const { manifest, entries: archiveEntries } = verifyToolchainArchive(archiveBuffer, {
    variant,
    platformId,
  });

  // Prepare and stage the toolchain directory next to the final location so the
  // rename is atomic. Existing installs stay intact until everything validates.
  const toolchainRoot = path.join(cacheRoot, 'toolchain');
  const targetDir = path.resolve(toolchainRoot, manifest.upstreamCommit, variant, platformId);
  assertInsideRoot(toolchainRoot, path.relative(toolchainRoot, targetDir), 'toolchain install target');
  fs.mkdirSync(path.dirname(targetDir), { recursive: true });
  const stagingDir = fs.mkdtempSync(path.join(path.dirname(targetDir), '.install-'));
  let sdkInfo = null;
  try {
    for (const entry of archiveEntries) {
      if (entry.name === MANIFEST_FILE) continue;
      const target = assertInsideRoot(stagingDir, entry.name, 'toolchain archive entry');
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, entry.data);
      if (/^(aapt|aapt2|zipalign)(\.exe)?$/i.test(path.basename(entry.name))) {
        try {
          fs.chmodSync(target, 0o755);
        } catch (_) {
          // Ignore on platforms without POSIX modes.
        }
      }
    }
    fs.writeFileSync(
      path.join(stagingDir, MANIFEST_FILE),
      Buffer.from(JSON.stringify(manifest, null, 2) + '\n')
    );

    if (manifest.sdkPayload.required) {
      sdkInfo = await prepareSdkPayload({
        manifest,
        platform: process.platform,
        env,
        cacheRoot,
        sdkPath: options.sdkPath,
        acceptSdkLicense: options.acceptSdkLicense,
        interactive: options.interactive,
        input: options.input,
        output: options.output,
        sdkLicensePrompt: options.sdkLicensePrompt,
        sdkmanagerPath: options.sdkmanagerPath,
        log,
      });
    }

    const record = {
      schema: 1,
      installedAt: new Date().toISOString(),
      variant,
      platform: platformId,
      upstreamCommit: manifest.upstreamCommit,
      archive: {
        source: archiveSource,
        sha256: archiveSha256,
        releaseMetadata: metadataPath,
      },
      sdk: sdkInfo
        ? {
            dirRelative: path.relative(stagingDir, sdkInfo.sdkDir),
            sourceType: sdkInfo.sourceType,
            sourceDetail: sdkInfo.sourceDetail,
            licenseAccepted: sdkInfo.licenseAccepted,
            matchesManifestPayload: sdkInfo.matchesManifestPayload,
            entries: sdkInfo.entries,
          }
        : null,
    };
    fs.writeFileSync(
      path.join(stagingDir, INSTALL_RECORD),
      Buffer.from(JSON.stringify(record, null, 2) + '\n')
    );

    // Validate the staged install through the same resolver path a build uses
    // before replacing any previous install.
    const resolved = validateToolchainDir(stagingDir, {
      source: 'user-cache',
      platformId,
      sdkClasspathDir: sdkInfo ? sdkInfo.sdkDir : undefined,
    });
    replaceDirectoryAtomically(stagingDir, targetDir);
    resolved.dir = targetDir;
    return {
      ok: true,
      toolchainDir: targetDir,
      variant,
      platform: platformId,
      capabilities: resolved.capabilities,
      upstreamCommit: manifest.upstreamCommit,
      archive: record.archive,
      sdk: record.sdk
        ? {
            dir: sdkInfo.sdkDir,
            sourceType: sdkInfo.sourceType,
            sourceDetail: sdkInfo.sourceDetail,
            entries: sdkInfo.entries.length,
            matchesManifestPayload: sdkInfo.matchesManifestPayload,
          }
        : null,
    };
  } catch (err) {
    try {
      fs.rmSync(stagingDir, { recursive: true, force: true });
    } catch (_) {
      // Best effort cleanup.
    }
    throw err;
  }
}

module.exports = {
  REPO_ROOT,
  DEFAULT_LEGACY_TOOLCHAIN_DIR,
  DEFAULT_RELEASE_METADATA,
  HOST_SDK_PLATFORM_ID,
  HOST_SDK_BUILD_TOOLS,
  VARIANT_CAPABILITIES,
  ToolchainError,
  sha256,
  platformIdFor,
  hostToolDir,
  defaultCacheRoot,
  resolveCacheRoot,
  toolchainFingerprint,
  defaultDexCacheDir,
  resolveDexCacheDir,
  readToolchainManifest,
  requiredSdkEntryPaths,
  validateSdkPayloadDir,
  validateToolchainDir,
  resolveToolchain,
  readReleaseMetadata,
  defaultInstallVariant,
  verifyToolchainArchive,
  mapAndroidSdkRoot,
  installToolchain,
  missingToolchainError,
  sdkLicenseNotice,
  promptSdkLicense,
};
