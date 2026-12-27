#!/usr/bin/env node
'use strict';

// Record published toolchain archives in scripts/toolchain-release.json.
//
// The Toolchain release workflow publishes each validated archive to a GitHub
// Release and then invokes this script. The URLs and checksums recorded here
// are what `ai2cli toolchain install` uses to download and verify archives.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const { readZip } = require('../src/zip');

const REPO_ROOT = path.resolve(__dirname, '..');
const DEFAULT_DIST_DIR = path.join(REPO_ROOT, 'dist');
const DEFAULT_METADATA_PATH = path.join(__dirname, 'toolchain-release.json');
const ARCHIVE_NAME_RE =
  /^ai2cli-toolchain-(apk|full)-(linux-x64|darwin-x64|darwin-arm64|win32-x64)\.zip$/;
const TAG_RE = /^[A-Za-z0-9._-]+$/;
const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function parseArgs(argv) {
  const options = {
    distDir: DEFAULT_DIST_DIR,
    metadataPath: DEFAULT_METADATA_PATH,
    tag: process.env.RELEASE_TAG || '',
    repo: process.env.GITHUB_REPOSITORY || '',
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const takeValue = () => {
      if (i + 1 >= argv.length) {
        throw new Error(`${arg} requires a value`);
      }
      return argv[++i];
    };
    switch (arg) {
      case '--dist':
        options.distDir = takeValue();
        break;
      case '--metadata':
        options.metadataPath = takeValue();
        break;
      case '--tag':
        options.tag = takeValue();
        break;
      case '--repo':
        options.repo = takeValue();
        break;
      case '-h':
      case '--help':
        options.help = true;
        break;
      default:
        throw new Error(`Unknown option: ${arg}`);
    }
  }
  return options;
}

function recordToolchainRelease(options = {}) {
  const distDir = path.resolve(options.distDir || DEFAULT_DIST_DIR);
  const metadataPath = path.resolve(options.metadataPath || DEFAULT_METADATA_PATH);
  const tag = String(options.tag || '').trim();
  const repo = String(options.repo || '').trim();
  if (!TAG_RE.test(tag)) {
    throw new Error(
      `Invalid release tag ${JSON.stringify(tag)}: use only letters, digits, ".", "_", and "-"`
    );
  }
  if (!REPO_RE.test(repo)) {
    throw new Error(`Invalid GitHub repository ${JSON.stringify(repo)}: expected owner/name`);
  }

  const before = fs.readFileSync(metadataPath, 'utf8');
  const metadata = JSON.parse(before);
  if (!metadata || typeof metadata !== 'object' || metadata.schema !== 1) {
    throw new Error(`Unsupported toolchain release metadata at ${metadataPath}`);
  }
  if (!metadata.archives || typeof metadata.archives !== 'object') {
    metadata.archives = {};
  }

  let entries;
  try {
    entries = fs.readdirSync(distDir);
  } catch (err) {
    throw new Error(`Cannot read archive directory ${distDir}: ${err.message}`);
  }
  const archiveNames = entries.filter((name) => ARCHIVE_NAME_RE.test(name)).sort();
  if (archiveNames.length === 0) {
    throw new Error(`No toolchain archives found in ${distDir}`);
  }

  const upstreamCommits = new Set();
  const recorded = [];
  for (const assetName of archiveNames) {
    const match = ARCHIVE_NAME_RE.exec(assetName);
    const variant = match[1];
    const platform = match[2];
    const archivePath = path.join(distDir, assetName);
    const buffer = fs.readFileSync(archivePath);
    const digest = sha256(buffer);

    const shaFilePath = `${archivePath}.sha256`;
    if (fs.existsSync(shaFilePath)) {
      const expected = fs.readFileSync(shaFilePath, 'utf8').trim().split(/\s+/)[0] || '';
      if (expected.toLowerCase() !== digest) {
        throw new Error(`Checksum file ${shaFilePath} does not match ${assetName}`);
      }
    }

    let zipEntries;
    try {
      zipEntries = readZip(buffer);
    } catch (err) {
      throw new Error(`Invalid toolchain archive ${assetName}: ${err.message}`);
    }
    const manifestEntry = zipEntries.find((entry) => entry.name === 'manifest.json');
    if (!manifestEntry) {
      throw new Error(`Toolchain archive ${assetName} is missing manifest.json`);
    }
    let embedded;
    try {
      embedded = JSON.parse(manifestEntry.data.toString('utf8'));
    } catch (err) {
      throw new Error(`Toolchain archive ${assetName} has invalid manifest.json: ${err.message}`);
    }
    if (embedded.variant !== variant || embedded.platform !== platform) {
      throw new Error(
        `Toolchain archive ${assetName} manifest does not match its filename ` +
          `(variant=${embedded.variant}, platform=${embedded.platform})`
      );
    }
    if (typeof embedded.upstreamCommit !== 'string' || !/^[0-9a-f]{40}$/i.test(embedded.upstreamCommit)) {
      throw new Error(`Toolchain archive ${assetName} has invalid upstreamCommit`);
    }
    upstreamCommits.add(embedded.upstreamCommit.toLowerCase());

    const url = `https://github.com/${repo}/releases/download/${tag}/${assetName}`;
    if (!metadata.archives[variant] || typeof metadata.archives[variant] !== 'object') {
      metadata.archives[variant] = {};
    }
    metadata.archives[variant][platform] = {
      url,
      sha256: digest,
      bytes: buffer.length,
    };
    recorded.push({ variant, platform, url, sha256: digest, bytes: buffer.length });
  }

  if (upstreamCommits.size !== 1) {
    throw new Error(
      `Toolchain archives disagree on upstreamCommit: ${[...upstreamCommits].join(', ')}`
    );
  }
  metadata.upstreamCommit = [...upstreamCommits][0];

  const after = `${JSON.stringify(metadata, null, 2)}\n`;
  if (after !== before) {
    fs.writeFileSync(metadataPath, after, 'utf8');
  }
  return {
    metadataPath,
    tag,
    repo,
    upstreamCommit: metadata.upstreamCommit,
    archives: recorded,
    changed: after !== before,
  };
}

function helpText() {
  return [
    'Usage: node scripts/record-toolchain-release.js --tag <tag> --repo <owner/name> [options]',
    '',
    'Options:',
    '  --dist <dir>       Directory containing ai2cli-toolchain-*.zip archives (default: dist)',
    '  --metadata <file>  Release metadata file (default: scripts/toolchain-release.json)',
    '  --tag <tag>        GitHub Release tag the archives were uploaded to',
    '  --repo <slug>      GitHub repository owner/name',
    '  -h, --help         Show this help',
  ].join('\n');
}

function main(argv = process.argv.slice(2)) {
  try {
    const options = parseArgs(argv);
    if (options.help) {
      process.stdout.write(`${helpText()}\n`);
      return 0;
    }
    const result = recordToolchainRelease(options);
    process.stdout.write(
      `${result.changed ? 'Updated' : 'Already current'}: ${result.metadataPath}\n`
    );
    for (const entry of result.archives) {
      process.stdout.write(
        `  ${entry.variant}/${entry.platform}: ${entry.url} ` +
          `(${entry.bytes} bytes, sha256 ${entry.sha256})\n`
      );
    }
    return 0;
  } catch (err) {
    process.stderr.write(`record-toolchain-release: ${err.message}\n`);
    return 1;
  }
}

if (require.main === module) {
  process.exitCode = main();
}

module.exports = {
  ARCHIVE_NAME_RE,
  parseArgs,
  recordToolchainRelease,
  helpText,
  main,
};
