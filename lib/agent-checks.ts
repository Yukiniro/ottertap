import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

export type AgentViolation = { rule: string; file: string; line: number; detail: string };

export const popupMaxHeightPx = 600;

/** Popup panel box is usable only while it stays within the browser popup limit. */
export function fitsPopup(heightPx: number) {
  return heightPx <= popupMaxHeightPx;
}

/**
 * `pnpm e2e` reads the extension build and the static site. Missing either one used to
 * fail later as a 404 or a missing manifest. Callers turn these booleans into that error.
 */
export function e2eInputErrors(paths: { extensionManifest: boolean; siteIndex: boolean }) {
  const errors: string[] = [];
  if (!paths.extensionManifest) errors.push('missing .output/chrome-mv3/manifest.json. Run pnpm build and pnpm verify-build before pnpm e2e. e2eInputErrors in lib/agent-checks.ts');
  if (!paths.siteIndex) errors.push('missing site/out/index.html. Run pnpm site:build before pnpm e2e. e2eInputErrors in lib/agent-checks.ts');
  return errors;
}

/** Cleanup may signal a pid only when its command line still contains this session's profile. A recycled pid must not match. */
export function mayKillRecordedProcess(input: { pid: number; selfPid: number; cmdline: string; profileDir: string; alive: boolean }) {
  if (!input.alive || !input.pid || input.pid === input.selfPid) return false;
  if (!input.profileDir) return false;
  return input.cmdline.includes(input.profileDir);
}

/**
 * `drive` loads the session script from disk. The serve process does not.
 * A missing stamp or a newer file means the running serve is stale.
 */
export function sessionScriptStale(loadedMtimeMs: number | undefined, currentMtimeMs: number) {
  if (typeof loadedMtimeMs !== 'number' || !Number.isFinite(loadedMtimeMs)) return true;
  if (!Number.isFinite(currentMtimeMs)) return true;
  return currentMtimeMs > loadedMtimeMs;
}

const emptyStatePhrases = ['No sites yet.', 'No sites match.', 'No hidden sites match.', 'No remembered sites match.', 'No sites remembered yet.'];
const plainBrowserDrivers = ['drivePipAutoHide', 'drivePipAutoScroll', 'drivePipAutoExit', 'drivePipAutoExcludedSites', 'drivePipAutoFeedback'];
const domAssertNames = ['equal', 'deepEqual', 'deepStrictEqual', 'notEqual', 'notDeepEqual', 'notDeepStrictEqual'];

export function scanAgentRepo(root: string): AgentViolation[] {
  const violations: AgentViolation[] = [];
  const read = (rel: string) => readFileSync(path.join(root, rel), 'utf8');
  violations.push(...settingsLayoutViolations('lib/types.ts', read('lib/types.ts')));
  violations.push(...settingsLayoutViolations('lib/settings-atoms.ts', read('lib/settings-atoms.ts')));
  for (const file of walk(root, ['.ts', '.tsx'], ['node_modules', '.output', 'tests'])) {
    if (file.endsWith('lib/types.ts') || file.endsWith('lib/settings-atoms.ts')) continue;
    violations.push(...atomDestructureViolations(file, readFileSync(path.join(root, file), 'utf8')));
  }
  for (const file of walk(root, ['.ts', '.tsx', '.mjs'], ['node_modules', '.output']).filter(file => file.startsWith('tests/') || file.startsWith('e2e/') || file === '.cursor/skills/verify-ottertap/scripts/session.mjs')) {
    if (file === 'tests/agent-checks.test.ts') continue;
    violations.push(...domAssertViolations(file, readFileSync(path.join(root, file), 'utf8')));
    violations.push(...emptyStateViolations(file, readFileSync(path.join(root, file), 'utf8')));
  }
  violations.push(...featureIndexViolations(root));
  violations.push(...extensionPageUrlViolations(root));
  violations.push(...broadStorageRegexViolations(root));
  violations.push(...storageKeyAllowlistViolations(root));
  const session = read('.cursor/skills/verify-ottertap/scripts/session.mjs');
  violations.push(...evidenceResetViolations('.cursor/skills/verify-ottertap/scripts/session.mjs', session));
  violations.push(...plainBrowserViolations('.cursor/skills/verify-ottertap/scripts/session.mjs', session));
  violations.push(...popoverTriggerViolations(root));
  violations.push(...hotkeyKeyupViolations(root));
  violations.push(...popupHeightViolations(root));
  violations.push(...contextLayoutViolations(root));
  return violations;
}

export function settingsLayoutViolations(file: string, source: string): AgentViolation[] {
  const violations: AgentViolation[] = [];
  if (file.endsWith('lib/types.ts')) {
    const found = extractBlock(source, 'export interface Settings');
    if (!found) violations.push({ rule: 'settings-layout', file, line: 1, detail: 'export interface Settings is missing. settingsLayoutViolations in lib/agent-checks.ts' });
    else violations.push(...oneKeyPerLine(file, source, found, 'Settings'));
    const defaults = extractBlock(source, 'export const defaultSettings');
    if (!defaults) violations.push({ rule: 'settings-layout', file, line: 1, detail: 'export const defaultSettings is missing. settingsLayoutViolations in lib/agent-checks.ts' });
    else violations.push(...oneKeyPerLine(file, source, defaults, 'defaultSettings'));
  }
  if (file.endsWith('lib/settings-atoms.ts')) {
    const same = statementOf(source, 'sameSettings');
    if (!same) violations.push({ rule: 'settings-layout', file, line: 1, detail: 'sameSettings is missing. settingsLayoutViolations in lib/agent-checks.ts' });
    else {
      const start = lineOf(source, same.index);
      for (const [offset, line] of same.text.split('\n').entries()) {
        if (line.split('===').length - 1 > 1) {
          violations.push({ rule: 'settings-layout', file, line: start + offset, detail: 'sameSettings compares more than one settings key on one line. settingsLayoutViolations in lib/agent-checks.ts' });
        }
      }
    }
  }
  violations.push(...atomDestructureViolations(file, source));
  return violations;
}

export function atomDestructureViolations(file: string, source: string): AgentViolation[] {
  const violations: AgentViolation[] = [];
  const re = /\{([^{}]*)\}\s*=\s*useSettingsAtoms\(\)/g;
  for (const match of source.matchAll(re)) {
    const body = match[1] ?? '';
    if (body.includes(',') && !body.includes('\n')) {
      violations.push({ rule: 'settings-layout', file, line: lineOf(source, match.index ?? 0), detail: 'useSettingsAtoms() destructuring puts more than one atom on one line. settingsLayoutViolations in lib/agent-checks.ts' });
    }
  }
  return violations;
}

export function domAssertViolations(file: string, source: string): AgentViolation[] {
  const violations: AgentViolation[] = [];
  for (const call of assertCalls(source)) {
    if (!domAssertNames.includes(call.name)) continue;
    for (const arg of call.args) {
      if (isDomNodeValue(arg)) {
        violations.push({ rule: 'dom-assert', file, line: call.line, detail: `assert.${call.name} compares a DOM node. Use assert.ok or assert.strictEqual on a scalar. domAssertViolations in lib/agent-checks.ts` });
      }
    }
  }
  return violations;
}

export function emptyStateViolations(file: string, source: string): AgentViolation[] {
  const violations: AgentViolation[] = [];
  const re = /getByText\(\s*(['"`])([\s\S]*?)\1/g;
  for (const match of source.matchAll(re)) {
    const text = match[2] ?? '';
    if (!emptyStatePhrases.some(phrase => text.includes(phrase))) continue;
    const index = match.index ?? 0;
    const lineStart = source.lastIndexOf('\n', index) + 1;
    const statement = source.slice(lineStart, index);
    if (/locator\(\s*['"]#/.test(statement)) continue;
    const receiver = /(\w+)\s*\.\s*$/.exec(statement)?.[1];
    if (receiver && receiverScoped(source, index, receiver)) continue;
    violations.push({ rule: 'empty-state', file, line: lineOf(source, index), detail: `getByText(${JSON.stringify(text)}) is not scoped to a container locator('#...'). emptyStateViolations in lib/agent-checks.ts` });
  }
  return violations;
}

export function featureIndexViolations(root: string): AgentViolation[] {
  const violations: AgentViolation[] = [];
  const dir = path.join(root, '.cursor/skills/verify-ottertap/features');
  const readme = readFileSync(path.join(dir, 'README.md'), 'utf8');
  for (const name of readdirSync(dir)) {
    if (!name.endsWith('.md') || name === 'README.md') continue;
    if (!readme.includes(name)) violations.push({ rule: 'feature-index', file: `.cursor/skills/verify-ottertap/features/${name}`, line: 1, detail: `${name} is not linked from features/README.md. featureIndexViolations in lib/agent-checks.ts` });
  }
  const session = readFileSync(path.join(root, '.cursor/skills/verify-ottertap/scripts/session.mjs'), 'utf8');
  const list = /const supportedFeatures = \[([\s\S]*?)\]/.exec(session)?.[1] ?? '';
  for (const match of list.matchAll(/'([a-z0-9-]+)'/g)) {
    const feature = match[1] ?? '';
    const file = path.join(dir, `${feature}.md`);
    try { statSync(file); }
    catch { violations.push({ rule: 'feature-index', file: '.cursor/skills/verify-ottertap/scripts/session.mjs', line: lineOf(session, match.index ?? 0), detail: `supportedFeatures entry ${feature} has no features/${feature}.md. featureIndexViolations in lib/agent-checks.ts` }); }
  }
  return violations;
}

export function extensionPageUrlViolations(root: string): AgentViolation[] {
  const violations: AgentViolation[] = [];
  const files = walk(root, ['.md'], ['node_modules', '.output', '.agents']);
  for (const file of files) {
    violations.push(...extensionPageUrlIn(file, readFileSync(path.join(root, file), 'utf8')));
  }
  return violations;
}

export function extensionPageUrlIn(file: string, source: string): AgentViolation[] {
  const violations: AgentViolation[] = [];
  const re = /https?:\/\/[^\s)'"`]*?(?:options|popup)\.html/g;
  for (const match of source.matchAll(re)) {
    violations.push({ rule: 'extension-url', file, line: lineOf(source, match.index ?? 0), detail: `${match[0]} cannot open a packed extension page. Use chrome-extension://<extensionId>/... extensionPageUrlIn in lib/agent-checks.ts` });
  }
  return violations;
}

export function broadStorageRegexViolations(root: string): AgentViolation[] {
  const files = ['.cursor/skills/verify-ottertap/scripts/session.mjs', ...walk(path.join(root, 'e2e'), ['.ts'], []).map(file => path.join('e2e', file))];
  return files.flatMap(file => broadStorageRegexIn(file, readFileSync(path.join(root, file), 'utf8')));
}

export function broadStorageRegexIn(file: string, source: string): AgentViolation[] {
  const violations: AgentViolation[] = [];
  const re = /\/[A-Za-z][A-Za-z0-9]*(?:\|[A-Za-z][A-Za-z0-9]*)*\/i/g;
  for (const match of source.matchAll(re)) {
    const index = match.index ?? 0;
    const lineEnd = source.indexOf('\n', index);
    const line = source.slice(source.lastIndexOf('\n', index) + 1, lineEnd === -1 ? source.length : lineEnd);
    if (!/\.test\s*\(|toMatch\s*\(/.test(line)) continue;
    if (/,\s*false\b|===\s*false\b|toBe\(\s*false\s*\)|\.has\s*\(/.test(line)) continue;
    violations.push({ rule: 'storage-regex', file, line: lineOf(source, index), detail: `${match[0]} is a broad case-insensitive storage match. Compare exact keys or an allowlist. broadStorageRegexIn in lib/agent-checks.ts` });
  }
  return violations;
}

export function storageKeyAllowlistViolations(root: string): AgentViolation[] {
  const violations: AgentViolation[] = [];
  const sessionPath = '.cursor/skills/verify-ottertap/scripts/session.mjs';
  const session = readFileSync(path.join(root, sessionPath), 'utf8');
  const allow = /const knownStorageKeys = \{[\s\S]*?\}/.exec(session)?.[0] ?? '';
  if (!allow) violations.push({ rule: 'storage-allowlist', file: sessionPath, line: 1, detail: 'knownStorageKeys is missing. storageKeyAllowlistViolations in lib/agent-checks.ts' });
  const rooted = [
    ...readdirNames(path.join(root, 'lib')).map(name => path.join('lib', name)),
    ...readdirNames(path.join(root, 'entrypoints')).map(name => path.join('entrypoints', name))
  ];
  for (const file of rooted.filter(name => name.endsWith('.ts') || name.endsWith('.tsx'))) {
    const source = readFileSync(path.join(root, file), 'utf8');
    const re = /['"]ottertap-[a-z0-9-]+-v\d+:?['"]/g;
    for (const match of source.matchAll(re)) {
      const key = (match[0] ?? '').slice(1, -1);
      if (key.startsWith('ottertap-site-') || key.startsWith('ottertap-preview-')) continue;
      if (!allow.includes(key)) violations.push({ rule: 'storage-allowlist', file, line: lineOf(source, match.index ?? 0), detail: `${key} is not listed in knownStorageKeys. storageKeyAllowlistViolations in lib/agent-checks.ts` });
    }
  }
  return violations;
}

export function evidenceResetViolations(file: string, source: string): AgentViolation[] {
  const violations: AgentViolation[] = [];
  for (const drive of driveBodies(source)) {
    if (!drive.body.includes('rm(dir')) violations.push({ rule: 'evidence-reset', file, line: drive.line, detail: `${drive.name} does not clear its evidence directory with rm(dir) before writing. evidenceResetViolations in lib/agent-checks.ts` });
  }
  return violations;
}

export function plainBrowserViolations(file: string, source: string): AgentViolation[] {
  const violations: AgentViolation[] = [];
  const helper = namedFunction(source, 'launchPlainBrowser');
  if (!helper || (!helper.body.includes('noDefaults: true') && !helper.body.includes('noDefaults:true'))) {
    violations.push({ rule: 'plain-browser', file, line: helper?.line ?? 1, detail: 'launchPlainBrowser must connectOverCDP with { noDefaults: true }. Playwright focus emulation keeps visibilityState visible. plainBrowserViolations in lib/agent-checks.ts' });
  }
  const bodies = new Map(driveBodies(source).map(drive => [drive.name, drive]));
  for (const name of plainBrowserDrivers) {
    const drive = bodies.get(name);
    if (!drive) {
      violations.push({ rule: 'plain-browser', file, line: 1, detail: `${name} is missing. plainBrowserViolations in lib/agent-checks.ts` });
      continue;
    }
    if (!drive.body.includes('launchPlainBrowser(')) {
      violations.push({ rule: 'plain-browser', file, line: drive.line, detail: `${name} must call launchPlainBrowser. A session Playwright page stays visible. plainBrowserViolations in lib/agent-checks.ts` });
    }
    if (!drive.body.includes('Runtime.evaluate')) {
      violations.push({ rule: 'plain-browser', file, line: drive.line, detail: `${name} must read page state with CDP Runtime.evaluate. Playwright evaluate synthesizes a user gesture. plainBrowserViolations in lib/agent-checks.ts` });
    }
  }
  return violations;
}

export function popoverTriggerViolations(root: string): AgentViolation[] {
  const violations: AgentViolation[] = [];
  const files = ['e2e', '.cursor/skills/verify-ottertap/scripts'].flatMap(dir => walk(path.join(root, dir), ['.ts', '.mjs'], []).map(name => path.join(dir, name)));
  for (const file of files) {
    const source = readFileSync(path.join(root, file), 'utf8');
    let index = 0;
    while ((index = source.indexOf('popover-trigger', index)) !== -1) {
      const lineStart = source.lastIndexOf('\n', index) + 1;
      const lineEnd = source.indexOf('\n', index);
      const line = source.slice(lineStart, lineEnd === -1 ? source.length : lineEnd);
      const quoted = /(['"`])([^'"`]*popover-trigger[^'"`]*)\1/.exec(line)?.[2] ?? line;
      const bare = quoted.trim() === '[data-slot="popover-trigger"]' || quoted.trim() === "[data-slot='popover-trigger']";
      if (bare || line.includes('.first(')) {
        violations.push({ rule: 'popover-trigger', file, line: lineOf(source, index), detail: 'do not take the first [data-slot="popover-trigger"]. Qualify it with a stable ancestor, role, or accessible name. popoverTriggerViolations in lib/agent-checks.ts' });
      }
      index += 'popover-trigger'.length;
    }
  }
  return violations;
}

export function hotkeyKeyupViolations(root: string): AgentViolation[] {
  const violations: AgentViolation[] = [];
  for (const dir of ['lib', 'entrypoints', 'components', 'preview', 'site/components']) {
    let names: string[] = [];
    try { names = readdirNames(path.join(root, dir)).map(name => path.join(dir, name)); }
    catch { continue; }
    for (const file of names.filter(name => name.endsWith('.ts') || name.endsWith('.tsx'))) {
      violations.push(...hotkeyKeyupIn(file, readFileSync(path.join(root, file), 'utf8')));
    }
  }
  return violations;
}

export function hotkeyKeyupIn(file: string, source: string): AgentViolation[] {
  const violations: AgentViolation[] = [];
  const re = /addEventListener\(\s*(['"])keydown\1\s*,\s*(\w+)/g;
  for (const match of source.matchAll(re)) {
    const handler = match[2] ?? '';
    if (!handlerCallsKey(source, handler)) continue;
    const up = new RegExp(`addEventListener\\(\\s*(['"])keyup\\1\\s*,\\s*${handler}\\b`);
    if (!up.test(source)) {
      violations.push({ rule: 'hotkey-keyup', file, line: lineOf(source, match.index ?? 0), detail: `${handler} handles keydown through hotkeys.key but has no matching keyup listener. hotkeyKeyupIn in lib/agent-checks.ts` });
    }
    const removedDown = new RegExp(`removeEventListener\\(\\s*(['"])keydown\\1\\s*,\\s*${handler}\\b`).test(source);
    const removedUp = new RegExp(`removeEventListener\\(\\s*(['"])keyup\\1\\s*,\\s*${handler}\\b`).test(source);
    if (removedDown && !removedUp) violations.push({ rule: 'hotkey-keyup', file, line: lineOf(source, match.index ?? 0), detail: `${handler} removes keydown and leaves keyup. hotkeyKeyupIn in lib/agent-checks.ts` });
  }
  return violations;
}

export function popupHeightViolations(root: string): AgentViolation[] {
  const file = 'e2e/smoke.spec.ts';
  const source = readFileSync(path.join(root, file), 'utf8');
  if (!source.includes('layout.height') || !source.includes('toBeLessThanOrEqual(popupMaxHeightPx)')) {
    return [{ rule: 'popup-height', file, line: 1, detail: `single-media popup height must be asserted with toBeLessThanOrEqual(popupMaxHeightPx) (${popupMaxHeightPx}). popupHeightViolations in lib/agent-checks.ts` }];
  }
  return [];
}

export function contextLayoutViolations(root: string): AgentViolation[] {
  const violations: AgentViolation[] = [];
  const names = readdirSync(root);
  if (names.includes('CONTEXT-MAP.md')) violations.push({ rule: 'single-context', file: 'CONTEXT-MAP.md', line: 1, detail: 'this repo has one CONTEXT.md. contextLayoutViolations in lib/agent-checks.ts' });
  if (names.filter(name => name === 'CONTEXT.md').length !== 1) violations.push({ rule: 'single-context', file: 'CONTEXT.md', line: 1, detail: 'expected exactly one root CONTEXT.md. contextLayoutViolations in lib/agent-checks.ts' });
  return violations;
}

function oneKeyPerLine(file: string, source: string, found: { index: number; body: string }, label: string): AgentViolation[] {
  const violations: AgentViolation[] = [];
  let depth = 0;
  let quote: "'" | '"' | '`' | null = null;
  let keys = 0;
  let line = lineOf(source, found.index);
  const body = found.body;
  for (let i = 0; i < body.length; i++) {
    const c = body[i] ?? '';
    if (quote) {
      if (c === '\\') { i++; continue; }
      if (c === quote) quote = null;
      continue;
    }
    if (c === '/' && body[i + 1] === '/') { const next = body.indexOf('\n', i); i = next === -1 ? body.length : next; keys = 0; line++; continue; }
    if (c === '"' || c === "'" || c === '`') { quote = c; continue; }
    if (c === '\n') {
      if (depth === 1 && keys > 1) violations.push({ rule: 'settings-layout', file, line, detail: `${label} puts more than one key on one line. settingsLayoutViolations in lib/agent-checks.ts` });
      keys = 0;
      line++;
      continue;
    }
    if (c === '{' || c === '[') depth++;
    else if (c === '}' || c === ']') depth--;
    else if (depth === 1 && /[A-Za-z_]/.test(c)) {
      const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(body.slice(i))?.[0] ?? '';
      const rest = body.slice(i + id.length);
      if (/^\s*:/.test(rest) && id !== 'type') { keys++; i += id.length - 1; }
    }
  }
  if (depth === 1 && keys > 1) violations.push({ rule: 'settings-layout', file, line, detail: `${label} puts more than one key on one line. settingsLayoutViolations in lib/agent-checks.ts` });
  return violations;
}

function isDomNodeValue(arg: string) {
  const expr = arg.trim();
  if (!expr || /^(?:true|false|null|undefined|\d+)/.test(expr)) return false;
  if (/^!+/.test(expr)) return false;
  if (/[=!]=/.test(expr) || /&&|\|\|/.test(expr)) return false;
  let current = expr;
  let peeled = false;
  for (;;) {
    const next = peelScalar(current);
    if (next === current) break;
    current = next.trim();
    peeled = true;
  }
  if (peeled) return false;
  return /querySelector(?:All)?\s*\(|getElementById\s*\(|getElementsBy\w+\s*\(|\.closest\s*\(|(?:document|window\.document)\.(?:body|documentElement|head|pictureInPictureElement)\b|\.(?:firstElementChild|lastElementChild|parentElement|nextElementSibling|previousElementSibling|parentNode|firstChild|pictureInPictureElement)\b/.test(current);
}

const scalarMethods = new Set(['getAttribute', 'hasAttribute', 'getAttributeNS', 'startsWith', 'endsWith', 'includes', 'match', 'split', 'trim', 'toLowerCase', 'toUpperCase', 'toString', 'indexOf', 'slice', 'replace', 'replaceAll', 'padStart', 'charAt']);
const scalarProjections = new Set(['map', 'filter', 'find', 'some', 'every', 'flatMap', 'join']);

function peelScalar(expr: string) {
  const current = expr.trim().replace(/!+$/, '').trim();
  const dataset = current.match(/^(.*?)(?:\?\.|\.)(?:dataset|style|classList)(?:\?\.|\.)[A-Za-z_][A-Za-z0-9_]*$/);
  if (dataset?.[1]) return dataset[1];
  const prop = current.match(/^(.*?)(?:\?\.|\.)(?:textContent|innerText|innerHTML|outerHTML|className|id|value|checked|disabled|hidden|tagName|nodeName|localName|childElementCount|length|namespaceURI|nodeType|text|name|title|type|role|paused|volume|currentTime|duration|playbackRate|muted|ended|readyState|src|alt|href|placeholder)$/);
  if (prop?.[1]) return prop[1];
  if (!current.endsWith(')')) return current;
  const open = matchingOpen(current);
  if (open < 0) return current;
  const head = current.slice(0, open).trimEnd();
  const method = head.match(/(?:\?\.|\.)([A-Za-z_][A-Za-z0-9_]*)\s*$/);
  if (method?.[1] && scalarMethods.has(method[1])) return head.slice(0, method.index).trimEnd();
  const inside = current.slice(open + 1, -1);
  if (method?.[1] && scalarProjections.has(method[1]) && /textContent|getAttribute|innerText|\.id\b|\.title\b|\.name\b|\.text\b/.test(inside)) return head.slice(0, method.index).trimEnd();
  const called = head.match(/^(?:await\s+)?([A-Za-z_][A-Za-z0-9_]*)$/);
  if (called?.[1] && !/^(?:querySelector(?:All)?|getElementById|getElementsBy\w+|closest)$/.test(called[1])) return '';
  return current;
}

function matchingOpen(expr: string) {
  let depth = 0;
  let quote: string | null = null;
  for (let i = expr.length - 1; i >= 0; i--) {
    const c = expr[i];
    if (quote) {
      if (c === quote && expr[i - 1] !== '\\') quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') { quote = c; continue; }
    if (c === ')') depth++;
    else if (c === '(') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function assertCalls(source: string) {
  const calls: { name: string; args: string[]; line: number }[] = [];
  const re = /assert\.(notDeepStrictEqual|notDeepEqual|deepStrictEqual|deepEqual|notEqual|equal)\s*\(/g;
  for (const match of source.matchAll(re)) {
    const start = (match.index ?? 0) + match[0].length;
    const end = closeParen(source, start);
    const raw = source.slice(start, end);
    calls.push({ name: match[1] ?? '', args: splitArgs(raw), line: lineOf(source, match.index ?? 0) });
  }
  return calls;
}

function splitArgs(raw: string) {
  const args: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let start = 0;
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (quote) {
      if (c === '\\') { i++; continue; }
      if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') { quote = c; continue; }
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') depth--;
    else if (c === ',' && depth === 0) { args.push(raw.slice(start, i)); start = i + 1; }
  }
  args.push(raw.slice(start));
  return args.map(arg => arg.trim()).filter(arg => arg.length > 0);
}

function closeParen(source: string, openContent: number) {
  let depth = 1;
  let quote: string | null = null;
  for (let i = openContent; i < source.length; i++) {
    const c = source[i];
    if (quote) {
      if (c === '\\') { i++; continue; }
      if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') { quote = c; continue; }
    if (c === '(') depth++;
    else if (c === ')') { depth--; if (depth === 0) return i; }
  }
  return source.length;
}

function receiverScoped(source: string, index: number, receiver: string) {
  const head = source.slice(0, index);
  const marks = [...head.matchAll(/\n(?:async\s+)?function\s|\ntest(?:\.|\()/g)];
  const start = marks.length ? (marks[marks.length - 1]?.index ?? 0) : 0;
  const region = source.slice(start, index);
  const re = new RegExp(`(?:const|let)\\s+${receiver}\\s*=\\s*([^\\n]+)`, 'g');
  let assigned = '';
  for (const match of region.matchAll(re)) assigned = match[1] ?? '';
  return /locator\(\s*['"]#/.test(assigned);
}

function driveBodies(source: string) {
  const drives: { name: string; body: string; line: number }[] = [];
  const re = /^async function (drive[A-Z]\w*)\s*\(/gm;
  for (const match of source.matchAll(re)) {
    const brace = source.indexOf('{', (match.index ?? 0) + match[0].length);
    drives.push({ name: match[1] ?? '', body: sliceBrace(source, brace), line: lineOf(source, match.index ?? 0) });
  }
  return drives;
}

function handlerCallsKey(source: string, name: string) {
  const re = new RegExp(`(?:const|let|function)\\s+${name}\\b`);
  const match = re.exec(source);
  if (!match || match.index === undefined) return false;
  const brace = source.indexOf('{', match.index);
  if (brace === -1) return /\.key\s*\(/.test(source.slice(match.index, source.indexOf('\n', match.index)));
  return /\.key\s*\(/.test(sliceBrace(source, brace));
}

function extractBlock(source: string, marker: string) {
  const index = source.indexOf(marker);
  if (index < 0) return;
  const brace = source.indexOf('{', index);
  if (brace < 0) return;
  return { index, body: sliceBrace(source, brace) };
}

function statementOf(source: string, name: string) {
  const re = new RegExp(`(?:const|let)\\s+${name}\\s*=`);
  const match = re.exec(source);
  if (!match || match.index === undefined) return;
  const end = source.indexOf(';', match.index);
  if (end < 0) return;
  return { index: match.index, text: source.slice(match.index, end + 1) };
}

function namedFunction(source: string, name: string) {
  const re = new RegExp(`async function ${name}\\s*\\(`);
  const match = re.exec(source);
  if (!match || match.index === undefined) return;
  const brace = source.indexOf('{', match.index + match[0].length);
  return { body: sliceBrace(source, brace), line: lineOf(source, match.index) };
}

function sliceBrace(source: string, openIndex: number) {
  let depth = 0;
  let quote: string | null = null;
  for (let i = openIndex; i < source.length; i++) {
    const c = source[i];
    if (quote) {
      if (c === '\\') { i++; continue; }
      if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') { quote = c; continue; }
    if (c === '/' && source[i + 1] === '/') { const next = source.indexOf('\n', i); i = next === -1 ? source.length : next; continue; }
    if (c === '/' && source[i + 1] === '*') { const next = source.indexOf('*/', i + 2); i = next === -1 ? source.length : next + 1; continue; }
    if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) return source.slice(openIndex, i + 1);
    }
  }
  return source.slice(openIndex);
}

function lineOf(source: string, index: number) {
  return source.slice(0, index).split('\n').length;
}

function walk(dir: string, extensions: string[], skip: string[]) {
  const out: string[] = [];
  let entries: { name: string; dirent: boolean }[] = [];
  try {
    entries = readdirSync(dir, { withFileTypes: true }).map(entry => ({ name: entry.name, dirent: entry.isDirectory() }));
  } catch { return out; }
  for (const entry of entries) {
    if (skip.includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.dirent) out.push(...walk(full, extensions, skip).map(name => path.join(entry.name, name)));
    else if (extensions.some(ext => entry.name.endsWith(ext))) out.push(entry.name);
  }
  return out;
}

function readdirNames(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...readdirNames(full).map(name => path.join(entry.name, name)));
    else out.push(entry.name);
  }
  return out;
}
