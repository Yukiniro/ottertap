import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import {
  atomDestructureViolations,
  broadStorageRegexIn,
  domAssertViolations,
  e2eInputErrors,
  emptyStateViolations,
  extensionPageUrlIn,
  fitsPopup,
  hotkeyKeyupIn,
  mayKillRecordedProcess,
  popupMaxHeightPx,
  scanAgentRepo,
  sessionScriptStale,
  settingsLayoutViolations
} from '../lib/agent-checks';

const root = path.resolve(import.meta.dirname, '..');

test('弹出面板高度超过 600 不通过，刚好 600 通过', () => {
  assert.equal(popupMaxHeightPx, 600);
  assert.equal(fitsPopup(601), false);
  assert.equal(fitsPopup(600), true);
});

test('e2e 缺少构建产物时报出要先跑的命令，齐了就通过', () => {
  const missing = e2eInputErrors({ extensionManifest: false, siteIndex: false });
  assert.equal(missing.length, 2);
  assert.equal(missing.some(line => line.includes('pnpm site:build')), true);
  assert.equal(missing.some(line => line.includes('pnpm build')), true);
  assert.deepEqual(e2eInputErrors({ extensionManifest: true, siteIndex: true }), []);
});

test('命令行不含本次 profile 的 pid 不能杀，含 profile 的可以', () => {
  const profile = '/tmp/ottertap-verify/current/profile';
  assert.equal(mayKillRecordedProcess({ pid: 42, selfPid: 7, cmdline: '/usr/bin/chrome --other', profileDir: profile, alive: true }), false);
  assert.equal(mayKillRecordedProcess({ pid: 7, selfPid: 7, cmdline: profile, profileDir: profile, alive: true }), false);
  assert.equal(mayKillRecordedProcess({ pid: 42, selfPid: 7, cmdline: profile, profileDir: profile, alive: false }), false);
  assert.equal(mayKillRecordedProcess({ pid: 42, selfPid: 7, cmdline: `chrome --user-data-dir=${profile}`, profileDir: profile, alive: true }), true);
});

test('serve 没记下脚本时间，或脚本比 serve 新，drive 必须先重开', () => {
  assert.equal(sessionScriptStale(undefined, 20), true);
  assert.equal(sessionScriptStale(10, 20), true);
  assert.equal(sessionScriptStale(20, 20), false);
  assert.equal(sessionScriptStale(30, 20), false);
});

test('设置键挤在一行会失败，一行一个键可以通过', () => {
  const packed = 'export interface Settings {\n  theme: Theme; floating: boolean;\n}\nexport const defaultSettings: Settings = {\n  theme: \'system\', floating: true,\n};\n';
  const packedHits = settingsLayoutViolations('lib/types.ts', packed);
  assert.equal(packedHits.length >= 2, true);
  const spaced = 'export interface Settings {\n  theme: Theme;\n  floating: boolean;\n}\nexport const defaultSettings: Settings = {\n  theme: \'system\',\n  floating: true,\n};\n';
  assert.deepEqual(settingsLayoutViolations('lib/types.ts', spaced), []);
  const atoms = 'const { themeAtom, writeSettingsAtom } = useSettingsAtoms();\n';
  assert.equal(atomDestructureViolations('site/components/theme-toggle.tsx', atoms).length, 1);
  const broken = 'const {\n  themeAtom,\n  writeSettingsAtom\n} = useSettingsAtoms();\n';
  assert.deepEqual(atomDestructureViolations('site/components/theme-toggle.tsx', broken), []);
});

test('对 DOM 节点 deep equal 会失败，取出属性再比较可以通过', () => {
  const bad = 'assert.equal(document.body, other);\nassert.deepEqual(host.querySelector(\'.x\'), other);\n';
  assert.equal(domAssertViolations('tests/sample.test.ts', bad).length, 2);
  const good = 'assert.equal(host.querySelector(\'.x\')?.getAttribute(\'title\'), \'ok\');\nassert.strictEqual(document.body.textContent, \'ok\');\nassert.ok(document.pictureInPictureElement === video);\n';
  assert.deepEqual(domAssertViolations('tests/sample.test.ts', good), []);
});

test('名单空态不挂容器会失败，挂在 #floating 可以通过', () => {
  const bad = 'await page.getByText(\'No sites yet.\').waitFor();\n';
  assert.equal(emptyStateViolations('e2e/sample.spec.ts', bad).length, 1);
  const good = 'const floating = settings.locator(\'#floating\');\nawait floating.getByText(\'No sites yet.\').waitFor();\n';
  assert.deepEqual(emptyStateViolations('e2e/sample.spec.ts', good), []);
});

test('扩展页写成 https 会失败，chrome-extension 可以通过', () => {
  const bad = '打开 https://example.com/options.html#backup\n';
  assert.equal(extensionPageUrlIn('REVIEW.md', bad).length, 1);
  assert.deepEqual(extensionPageUrlIn('REVIEW.md', '打开 `chrome-extension://<extensionId>/options.html#backup`\n'), []);
});

test('宽泛存储正则会失败，断言为 false 的排除可以通过', () => {
  const bad = 'assert.equal(/sleep/i.test(storage), true);\n';
  assert.equal(broadStorageRegexIn('e2e/sample.spec.ts', bad).length, 1);
  const allowed = 'assert.equal(/sleep/i.test(key), false);\n';
  assert.deepEqual(broadStorageRegexIn('tests/sample.test.ts', allowed), []);
});

test('拦截了 keydown 却没有 keyup 会失败，成对监听可以通过', () => {
  const bad = 'const onKey = (event) => { hotkeys.key(event); };\nwindow.addEventListener(\'keydown\', onKey, true);\nwindow.removeEventListener(\'keydown\', onKey, true);\n';
  assert.equal(hotkeyKeyupIn('lib/demo.ts', bad).length, 2);
  const good = 'const onKey = (event) => { hotkeys.key(event); };\nwindow.addEventListener(\'keydown\', onKey, true);\nwindow.addEventListener(\'keyup\', onKey, true);\nwindow.removeEventListener(\'keydown\', onKey, true);\nwindow.removeEventListener(\'keyup\', onKey, true);\n';
  assert.deepEqual(hotkeyKeyupIn('lib/demo.ts', good), []);
});

test('仓库里的 agent 检查全部通过', () => {
  const violations = scanAgentRepo(root);
  assert.deepEqual(violations, []);
});
