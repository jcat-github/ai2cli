'use strict';

const fs = require('fs');
const path = require('path');
const { parseScm } = require('./scm');
const {
  createLinkedomRuntime,
  createJsdomRuntime,
  preflightBkyXml,
} = require('./harness');
const { generateWithChromium } = require('./chromium');
const { loadExternalComponents } = require('./extensions');

const RUNTIME_MODES = ['auto', 'linkedom', 'jsdom', 'chromium'];

function safeRealpath(target) {
  const absolute = path.resolve(target);
  try {
    return fs.realpathSync(absolute);
  } catch (_) {
    try {
      return path.join(fs.realpathSync(path.dirname(absolute)), path.basename(absolute));
    } catch (_) {
      return absolute;
    }
  }
}

// Resolve the owning App Inventor project without an arbitrary directory
// depth cap; deeply nested Java packages are valid project layouts.
function findProjectRootForScm(scmPath) {
  let dir = path.dirname(path.resolve(scmPath));
  for (;;) {
    for (const rel of ['youngandroidproject/project.properties', 'project.properties']) {
      const candidate = path.join(dir, rel);
      try {
        if (fs.statSync(candidate).isFile()) {
          const propertiesDir = path.dirname(candidate);
          return path.basename(propertiesDir) === 'youngandroidproject' &&
            path.basename(candidate) === 'project.properties'
            ? path.dirname(propertiesDir)
            : propertiesDir;
        }
      } catch (_) {
        // Try the next candidate.
      }
    }
    const parent = path.dirname(dir);
    if (parent === dir) {
      return null;
    }
    dir = parent;
  }
}

function assertSafeOutputPath(outPath, scmPath, bkyPath) {
  const outReal = safeRealpath(outPath);
  const scmReal = safeRealpath(scmPath);
  const bkyReal = safeRealpath(bkyPath);
  if (outReal === scmReal || outReal === bkyReal) {
    throw new Error(
      `Refusing to overwrite an input source file with generated YAIL: --out ${outPath} ` +
        `resolves to ${outReal === scmReal ? scmPath : bkyPath}`
    );
  }
  let outStat = null;
  try {
    outStat = fs.statSync(outPath);
  } catch (_) {
    // A new output file is fine.
  }
  if (outStat) {
    if (outStat.isDirectory()) {
      throw new Error(`Refusing to write YAIL to a directory: ${outPath}`);
    }
    if (!outStat.isFile()) {
      throw new Error(`Refusing to overwrite non-regular output file: ${outPath}`);
    }
    if (!/\.yail$/i.test(outPath)) {
      throw new Error(
        `Refusing to overwrite existing non-.yail file with generated YAIL: ${outPath}`
      );
    }
  }
}

function validateGeneratedYail(code, options) {
  const { packageName, formName, forRepl, hasEvents, hasNonFormComponents } = options;
  if (typeof code !== 'string' || code.trim().length === 0) {
    throw new Error('YAIL generation produced an empty result');
  }
  if (!forRepl) {
    if (!code.includes('(require <com.google.youngandroid.runtime>)')) {
      throw new Error('Generated YAIL is missing the YAIL runtime require declaration');
    }
    if (!code.includes(`(define-form ${packageName} ${formName}`)) {
      throw new Error(
        `Generated YAIL is missing "(define-form ${packageName} ${formName} ...)"`
      );
    }
    if (!code.includes('(init-runtime)')) {
      throw new Error('Generated YAIL is missing "(init-runtime)"');
    }
  } else {
    // REPL forms are wrapped by AI.Yail.wrapForRepl and sent to the Companion,
    // which adds the runtime require and process-repl-input wrapper itself.
    if (!code.trimStart().startsWith('(begin')) {
      throw new Error('Generated REPL YAIL is missing its outer (begin ...) form');
    }
    if (!code.includes('(clear-current-form)')) {
      throw new Error('Generated REPL YAIL is missing "(clear-current-form)"');
    }
    if (!code.includes('(init-runtime)')) {
      throw new Error('Generated REPL YAIL is missing "(init-runtime)"');
    }
    if (!code.includes('(call-Initialize-of-components')) {
      throw new Error('Generated REPL YAIL is missing component initialization');
    }
  }
  if (hasNonFormComponents && !code.includes('(add-component ')) {
    throw new Error('Generated YAIL is missing "(add-component ...)" declarations');
  }
  if (hasEvents && !code.includes('(define-event ')) {
    throw new Error('Generated YAIL is missing "(define-event ...)" declarations');
  }
}

function createRuntimeForMode(mode, verbose) {
  if (mode === 'linkedom') {
    return createLinkedomRuntime({ verbose });
  }
  if (mode === 'jsdom') {
    return createJsdomRuntime({ verbose });
  }
  throw new Error(`Unknown DOM runtime ${mode}`);
}

function runRuntime(runtime, context) {
  if (typeof runtime.registerExternalComponents === 'function') {
    runtime.registerExternalComponents(context.externalComponents || []);
  }
  runtime.hydrateComponents(context.formObject);
  const blocks = runtime.loadBlocks(context.formJsonText, context.bkyXml, {
    preflighted: true,
  });
  const code = runtime.generateYail(context.formJsonText, context.packageName, context.forRepl);
  return { code, ...blocks, runtime: runtime.name };
}

function resolveRuntimeMode(runtimeMode) {
  const mode = runtimeMode || 'auto';
  if (!RUNTIME_MODES.includes(mode)) {
    throw new Error(
      `Unknown runtime "${mode}" (expected auto, linkedom, jsdom, or chromium)`
    );
  }
  return mode;
}

/**
 * Reusable YAIL generation session. Keeps the initialized Blockly/YAIL runtime
 * warm across calls; each call clears/resets the workspace before loading new
 * project files, so watch reloads do not re-evaluate blockly-all.js.
 */
class YailSession {
  constructor({ runtime = 'auto', verbose = false } = {}) {
    this.mode = resolveRuntimeMode(runtime);
    this.verbose = Boolean(verbose);
    this.runtime = null;
    this.runtimeName = null;
    this.fallbackReason = undefined;
    this._runtimeErrors = [];
  }

  _acquireRuntime(formName) {
    if (this.mode === 'chromium') {
      return null;
    }
    if (this.runtime) {
      this.runtime.createWorkspace(formName);
      return this.runtime;
    }
    const candidates = this.mode === 'auto' ? ['linkedom', 'jsdom'] : [this.mode];
    const errors = [];
    for (const candidate of candidates) {
      let runtime = null;
      try {
        runtime = createRuntimeForMode(candidate, this.verbose);
        runtime.createWorkspace(formName);
        this.runtime = runtime;
        this.runtimeName = candidate;
        this._runtimeErrors = errors;
        if (errors.length > 0) {
          this.fallbackReason = errors
            .map((item) => `${item.name} unavailable: ${item.message}`)
            .join('; ');
        }
        return runtime;
      } catch (err) {
        if (runtime) {
          try {
            runtime.close();
          } catch (_) {
            // Ignore cleanup errors from a partially initialized runtime.
          }
        }
        if (this.mode !== 'auto') {
          throw err;
        }
        errors.push({ name: candidate, message: err && err.message ? err.message : String(err) });
      }
    }
    this._runtimeErrors = errors;
    this.runtimeName = 'chromium';
    this.fallbackReason = errors
      .map((item) => `${item.name} unavailable: ${item.message}`)
      .join('; ');
    return null;
  }

  async generate(options) {
    if (typeof options.scmPath !== 'string' || options.scmPath.length === 0) {
      throw new Error('scmPath is required');
    }
    if (typeof options.bkyPath !== 'string' || options.bkyPath.length === 0) {
      throw new Error('bkyPath is required');
    }
    if (typeof options.packageName !== 'string' || options.packageName.length === 0) {
      throw new Error('packageName is required');
    }
    const forRepl = Boolean(options.forRepl);
    const scmPath = path.resolve(options.scmPath);
    const bkyPath = path.resolve(options.bkyPath);
    const outPath = options.outPath ? path.resolve(options.outPath) : undefined;
    if (outPath) {
      // Guard before reading/generating so the input .scm/.bky can never be
      // truncated by a self-referential --out.
      assertSafeOutputPath(outPath, scmPath, bkyPath);
    }
    let externalComponents = options.externalComponents;
    if (!Array.isArray(externalComponents)) {
      const projectRoot = options.projectRoot || findProjectRootForScm(scmPath);
      externalComponents = projectRoot
        ? loadExternalComponents(projectRoot).components
        : [];
    }

    const scmSource = fs.readFileSync(scmPath, 'utf8');
    const parsed = parseScm(scmSource);
    // Fast pre-parse DOM check: malformed XML / missing mutator tags fail
    // before any Blockly/DOM bootstrap work starts.
    const bkyXml = preflightBkyXml(fs.readFileSync(bkyPath, 'utf8'));
    const context = {
      formName: parsed.formName,
      formJsonText: parsed.jsonText,
      formObject: parsed.formObject,
      bkyXml,
      packageName: options.packageName,
      forRepl,
      externalComponents,
    };
    const hasNonFormComponents = parsed.components.some((component) => component.type !== 'Form');

    let result;
    if (this.mode === 'chromium') {
      result = await generateWithChromium(context);
      result.runtime = 'chromium';
    } else {
      const runtime = this._acquireRuntime(parsed.formName);
      if (runtime) {
        result = runRuntime(runtime, context);
        if (this.fallbackReason) {
          result.fallbackReason = this.fallbackReason;
        }
      } else {
        try {
          result = await generateWithChromium(context);
          result.runtime = 'chromium';
          if (this.fallbackReason) {
            result.fallbackReason = this.fallbackReason;
          }
        } catch (chromiumError) {
          const details = [
            ...this._runtimeErrors.map(
              (item) => `- ${item.name}: ${item.message}`
            ),
            `- chromium fallback: ${chromiumError.message}`,
          ].join('\n');
          throw new Error(`YAIL generation failed.\n${details}`);
        }
      }
    }

    validateGeneratedYail(result.code, {
      packageName: options.packageName,
      formName: parsed.formName,
      forRepl,
      hasEvents: result.hasEvents,
      hasNonFormComponents,
    });

    if (outPath) {
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      const tmpPath = `${outPath}.tmp-${process.pid}`;
      fs.writeFileSync(tmpPath, result.code, 'utf8');
      fs.renameSync(tmpPath, outPath);
    }

    return {
      code: result.code,
      runtime: result.runtime,
      fallbackReason: result.fallbackReason,
      blockCount: result.blockCount,
      topLevelBlockCount: result.topLevelBlockCount,
      hasEvents: result.hasEvents,
      formName: parsed.formName,
      components: parsed.components,
      scmPath,
      bkyPath,
      outPath,
      packageName: options.packageName,
      forRepl,
    };
  }

  close() {
    if (this.runtime) {
      try {
        this.runtime.close();
      } catch (_) {
        // Best-effort cleanup.
      }
      this.runtime = null;
    }
  }
}

function createYailSession(options = {}) {
  return new YailSession(options);
}

/**
 * Generate YAIL for one screen from local .scm + .bky files.
 *
 * @param {object} options
 * @param {string} options.scmPath path to <Screen>.scm
 * @param {string} options.bkyPath path to <Screen>.bky
 * @param {string} options.packageName package/qualified form name passed to define-form
 * @param {string} [options.outPath] output .yail path (when omitted, no file is written)
 * @param {boolean} [options.forRepl=false]
 * @param {'auto'|'linkedom'|'jsdom'|'chromium'} [options.runtime='auto']
 */
async function generateYail(options) {
  const session = createYailSession({ runtime: options.runtime, verbose: options.verbose });
  try {
    return await session.generate(options);
  } finally {
    session.close();
  }
}

module.exports = { generateYail, createYailSession, validateGeneratedYail };
