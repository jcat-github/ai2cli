#!/usr/bin/env node
'use strict';

// Render GitHub Release notes for published toolchain archives.

const fs = require('fs');
const path = require('path');

const { readZip } = require('../src/zip');

const REPO_ROOT = path.resolve(__dirname, '..');
const DEFAULT_DIST_DIR = path.join(REPO_ROOT, 'dist');
const ARCHIVE_NAME_RE =
  /^ai2cli-toolchain-(apk|full)-(linux-x64|darwin-x64|darwin-arm64|win32-x64)\.zip$/;

function parseArgs(argv) {
  const options = {
    distDir: DEFAULT_DIST_DIR,
    tag: process.env.RELEASE_TAG || '',
    repo: process.env.GITHUB_REPOSITORY || '',
    sha: process.env.GITHUB_SHA || '',
    outPath: '',
    titleOutPath: '',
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
      case '--tag':
        options.tag = takeValue();
        break;
      case '--repo':
        options.repo = takeValue();
        break;
      case '--sha':
        options.sha = takeValue();
        break;
      case '--out':
        options.outPath = takeValue();
        break;
      case '--title-out':
        options.titleOutPath = takeValue();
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

function readManifest(archivePath) {
  const entries = readZip(fs.readFileSync(archivePath));
  const manifestEntry = entries.find((entry) => entry.name === 'manifest.json');
  if (!manifestEntry) {
    throw new Error(`${path.basename(archivePath)} is missing manifest.json`);
  }
  return JSON.parse(manifestEntry.data.toString('utf8'));
}

function collectToolchainReleaseData(options = {}) {
  const distDir = path.resolve(options.distDir || DEFAULT_DIST_DIR);
  const repo = String(options.repo || '').trim();
  const sha = String(options.sha || '').trim();
  const packageJson = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8')
  );
  const archiveNames = fs
    .readdirSync(distDir)
    .filter((name) => ARCHIVE_NAME_RE.test(name))
    .sort();
  if (archiveNames.length === 0) {
    throw new Error(`No toolchain archives found in ${distDir}`);
  }

  const archives = [];
  let upstreamRepo = null;
  let upstreamCommit = null;
  for (const archiveName of archiveNames) {
    const manifest = readManifest(path.join(distDir, archiveName));
    if (upstreamRepo === null) {
      upstreamRepo = manifest.upstreamRepo;
      upstreamCommit = manifest.upstreamCommit;
    } else if (
      manifest.upstreamRepo !== upstreamRepo ||
      manifest.upstreamCommit !== upstreamCommit
    ) {
      throw new Error('Toolchain archives disagree on upstream source or commit');
    }
    archives.push({
      name: archiveName,
      variant: manifest.variant,
      platform: manifest.platform,
      capabilities: manifest.capabilities || [],
    });
  }
  if (!upstreamRepo || !upstreamCommit) {
    throw new Error('Toolchain manifests are missing upstreamRepo or upstreamCommit');
  }
  return { repo, sha, packageJson, upstreamRepo, upstreamCommit, archives };
}

function renderTitleFromData(data, tag) {
  const tagPart = tag ? ` — ${tag}` : '';
  return (
    `ai2cli ${data.packageJson.version} toolchain archives${tagPart} ` +
    `(upstream ${data.upstreamCommit.slice(0, 12)})`
  );
}

function renderNotesFromData(data) {
  const { repo, sha, packageJson, upstreamRepo, upstreamCommit, archives } = data;
  const lines = [];
  lines.push(`- **ai2cli version:** ${packageJson.version}`);
  if (repo && sha) {
    lines.push(
      `- **Built from:** [${repo}@${sha.slice(0, 12)}](https://github.com/${repo}/tree/${sha})`
    );
  }
  lines.push(
    `- **Upstream source:** [${upstreamRepo.replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '')}@${upstreamCommit.slice(0, 12)}](https://github.com/${upstreamRepo.replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '')}/tree/${upstreamCommit})`
  );
  lines.push(`- **Upstream commit:** \`${upstreamCommit}\``);
  lines.push('');
  lines.push(
    'OSS-only App Inventor buildserver toolchain archives. Android SDK binaries are **not** included; install with an external SDK payload:'
  );
  lines.push('');
  lines.push('```sh');
  lines.push('ai2cli toolchain install --sdk /path/to/android-sdk');
  lines.push('```');
  lines.push('');
  lines.push('## Archives');
  lines.push('');
  for (const archive of archives) {
    lines.push(
      `- \`${archive.name}\` — variant \`${archive.variant}\`, platform \`${archive.platform}\`, capabilities: ${archive.capabilities.map((cap) => `\`${cap}\``).join(', ')}`
    );
  }
  lines.push('');
  return lines.join('\n');
}

function renderToolchainReleaseMetadata(options = {}) {
  const data = collectToolchainReleaseData(options);
  const tag = String(options.tag || '').trim();
  return {
    title: renderTitleFromData(data, tag),
    body: renderNotesFromData(data),
  };
}

function renderToolchainReleaseTitle(options = {}) {
  return renderToolchainReleaseMetadata(options).title;
}

function renderToolchainReleaseNotes(options = {}) {
  return renderToolchainReleaseMetadata(options).body;
}

function main(argv = process.argv.slice(2)) {
  try {
    const options = parseArgs(argv);
    if (options.help) {
      process.stdout.write(
        'Usage: node scripts/render-toolchain-release-notes.js [--dist <dir>] [--tag <tag>] [--repo <owner/name>] [--sha <commit>] [--out <file>] [--title-out <file>]\n'
      );
      return 0;
    }
    const { title, body } = renderToolchainReleaseMetadata(options);
    if (options.titleOutPath) {
      fs.writeFileSync(path.resolve(options.titleOutPath), `${title}\n`, 'utf8');
    }
    if (options.outPath) {
      fs.writeFileSync(path.resolve(options.outPath), body, 'utf8');
    } else {
      process.stdout.write(body);
    }
    return 0;
  } catch (err) {
    process.stderr.write(`render-toolchain-release-notes: ${err.message}\n`);
    return 1;
  }
}

if (require.main === module) {
  process.exitCode = main();
}

module.exports = {
  ARCHIVE_NAME_RE,
  parseArgs,
  renderToolchainReleaseMetadata,
  renderToolchainReleaseTitle,
  renderToolchainReleaseNotes,
  main,
};
