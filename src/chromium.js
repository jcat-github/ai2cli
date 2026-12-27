'use strict';

const fs = require('fs');
const { assertVendor, getScriptOrder } = require('./upstream');

const DEFAULT_CHROMIUM_TIMEOUT_MS = 60000;

function findChromiumExecutable() {
  const candidates = [
    process.env.AI2CLI_CHROME,
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  ].filter(Boolean);
  // Common system locations (PATH lookup is left to the caller's environment).
  const common = [
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/opt/google/chrome/chrome',
    '/snap/bin/chromium',
  ];
  for (const candidate of [...candidates, ...common]) {
    try {
      if (candidate && fs.existsSync(candidate)) {
        return candidate;
      }
    } catch (_) {
      // ignore candidate probe failures
    }
  }
  return null;
}

/**
 * Fallback runtime: launch a headless Chromium page, inject the same Stage 1
 * scripts, and execute the Stage 2-5 pipeline in page context.
 */
async function generateWithChromium({
  formName,
  formJsonText,
  formObject,
  bkyXml,
  packageName,
  forRepl,
  externalComponents = [],
  timeoutMs = DEFAULT_CHROMIUM_TIMEOUT_MS,
  signal = null,
}) {
  assertVendor();
  const executablePath = findChromiumExecutable();
  if (!executablePath) {
    throw new Error(
      'No Chromium executable found. Set AI2CLI_CHROME (or PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH) to a Chrome/Chromium binary.'
    );
  }
  let chromium;
  try {
    ({ chromium } = require('playwright-core'));
  } catch (err) {
    throw new Error(`playwright-core is not installed: ${err.message}`);
  }
  if (signal && signal.aborted) {
    throw new Error('Chromium fallback was cancelled');
  }
  const effectiveTimeoutMs =
    Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : DEFAULT_CHROMIUM_TIMEOUT_MS;
  let browser = null;
  let closing = null;
  let cancelled = false;
  let cancelReject = null;
  const cancelPromise = new Promise((_, reject) => {
    cancelReject = reject;
  });
  const cancel = (message) => {
    if (cancelled) {
      return;
    }
    cancelled = true;
    cancelReject(new Error(message));
  };
  const timer = setTimeout(
    () => cancel(`Chromium fallback timed out after ${effectiveTimeoutMs}ms`),
    effectiveTimeoutMs
  );
  if (typeof timer.unref === 'function') {
    timer.unref();
  }
  const onAbort = () => cancel('Chromium fallback was cancelled');
  if (signal) {
    signal.addEventListener('abort', onAbort, { once: true });
  }
  const closeBrowser = () => {
    if (!browser) {
      return Promise.resolve();
    }
    if (!closing) {
      closing = Promise.resolve()
        .then(() => browser.close())
        .catch(() => {});
    }
    return closing;
  };
  const work = (async () => {
    browser = await chromium.launch({
      executablePath,
      headless: true,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
      timeout: effectiveTimeoutMs,
    });
    if (cancelled) {
      await closeBrowser();
      return undefined;
    }
    try {
      const page = await browser.newPage();
      await page.setContent(
        '<!doctype html><html><body><div id="blocklyDiv" style="width:1024px;height:768px"></div></body></html>'
      );
      for (const file of getScriptOrder()) {
        await page.addScriptTag({ path: file });
      }
      const result = await page.evaluate(
        ({ formName, formJsonText, formObject, bkyXml, packageName, forRepl, externalComponents }) => {
        if (typeof window.FieldColour === 'function') {
          window.Blockly.FieldColour = window.FieldColour;
        } else if (typeof window.registerFieldColour === 'function') {
          window.registerFieldColour();
        }
        const container = document.getElementById('blocklyDiv');
        const ws = window.Blockly.BlocklyEditor.create(container, formName, false, false, false);
        ws.populateComponentTypes(JSON.stringify(window.componentTypeJson), {});
        if (Array.isArray(externalComponents) && externalComponents.length > 0) {
          ws.populateComponentTypes(JSON.stringify(externalComponents), {});
        }
        function define(component) {
          ws.addComponent(component.Uuid, component.$Name, component.$Type);
          if (Array.isArray(component.$Components)) {
            for (const child of component.$Components) {
              define(child);
            }
          }
        }
        define(formObject.Properties);

        const text = bkyXml && bkyXml.trim() ? bkyXml : '<xml></xml>';
        const xmlDoc = new DOMParser().parseFromString(text, 'text/xml');
        const parserErrors = xmlDoc.getElementsByTagName('parsererror');
        if (parserErrors.length > 0) {
          throw new Error(
            'Invalid .bky XML: ' +
              (parserErrors[0].textContent || 'XML parser error').trim().slice(0, 300)
          );
        }

        try {
          window.Blockly.Events.disable();
          window.Blockly.Block.isRenderingOn = false;
          window.Blockly.Versioning.upgrade(formJsonText, text, ws);
        } finally {
          window.Blockly.Block.isRenderingOn = true;
          window.Blockly.Events.enable();
        }

        const allBlocks = ws.getAllBlocks(false);
        const componentDb = ws.getComponentDatabase();
        for (const block of allBlocks) {
          if (block.category === 'Component' && typeof block.verify === 'function') {
            block.verify();
          }
        }
        const badBlocks = [];
        for (const block of allBlocks) {
          if (block.isBad) {
            badBlocks.push({
              reason: 'invalid component block or mutation',
              type: block.type,
              instanceName: block.instanceName,
              typeName: block.typeName,
              eventName: block.eventName,
              methodName: block.methodName,
            });
            continue;
          }
          if (block.category !== 'Component') {
            continue;
          }
          if (!block.isGeneric && block.instanceName) {
            const instance = componentDb.getInstance(block.instanceName);
            if (!instance) {
              badBlocks.push({
                reason: 'unknown component instance',
                type: block.type,
                instanceName: block.instanceName,
              });
            } else if (instance.typeName !== block.typeName) {
              badBlocks.push({
                reason: 'component type mismatch',
                type: block.type,
                instanceName: block.instanceName,
                expected: instance.typeName,
                actual: block.typeName,
              });
            }
          } else if (block.isGeneric && block.typeName && !componentDb.hasType(block.typeName)) {
            badBlocks.push({
              reason: 'unknown component type',
              type: block.type,
              typeName: block.typeName,
            });
          }
        }
        if (badBlocks.length > 0) {
          throw new Error(
            'Unresolved component or mutation bindings in .bky: ' + JSON.stringify(badBlocks)
          );
        }

        const code = window.AI.Yail.getFormYail(formJsonText, packageName, Boolean(forRepl), ws);
        return {
          code,
          blockCount: allBlocks.length,
          topLevelBlockCount: ws.getTopBlocks(false).length,
          hasEvents: allBlocks.some((block) => block.type === 'component_event'),
        };
        },
        { formName, formJsonText, formObject, bkyXml, packageName, forRepl, externalComponents }
      );
      if (typeof result.code !== 'string') {
        throw new Error('AI.Yail.getFormYail did not return a string');
      }
      return { ...result, runtime: 'chromium', executablePath };
    } finally {
      await closeBrowser();
    }
  })();
  try {
    const result = await Promise.race([work, cancelPromise]);
    if (!result) {
      throw new Error('Chromium fallback was cancelled');
    }
    return result;
  } catch (err) {
    cancelled = true;
    await closeBrowser();
    throw err;
  } finally {
    clearTimeout(timer);
    if (signal) {
      signal.removeEventListener('abort', onAbort);
    }
  }
}

module.exports = {
  findChromiumExecutable,
  generateWithChromium,
  DEFAULT_CHROMIUM_TIMEOUT_MS,
};
