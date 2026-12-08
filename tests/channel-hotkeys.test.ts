import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Window } from 'happy-dom';
import { createElement, act } from 'react';
import { nextChannelMode } from '../lib/amplifier';
import { actionForCommand, extensionCommands, manifestCommands } from '../lib/commands';
import { actionHintKey, actionHintText, commandForHotkey, createHotkeyInput, hotkeyFromKeyboard, isHotkeyAction, planHotkey } from '../lib/hotkey';
import { defaultKeybinds, keybindOwner, normalizeKeybinds } from '../lib/keybinds';
import { readFlatMessages } from '../lib/message-catalog';
import { parseSettingsBackup, serializeSettings } from '../lib/settings-backup';
import { normalizeSettings } from '../lib/settings';
import { defaultSettings, type MediaState, type Settings, type SettingsStore } from '../lib/types';

const none = { altKey: false, shiftKey: false, ctrlKey: false, metaKey: false };
const press = (key: string, code: string, extra: Partial<typeof none> = {}) => ({ ...none, ...extra, key, code });
const video = { id: '1', kind: 'audio', paused: false, muted: false, volume: 1, maxVolume: 1, rate: 1, channel: 'stereo', channelAvailable: true } as MediaState;
const read = (file: string) => readFlatMessages(readFileSync(new URL(`../locales/${file}`, import.meta.url), 'utf8'));

test('切换到下一档声道默认不占键，空键不算冲突', () => {
  assert.equal(defaultKeybinds.channelNext, '');
  assert.equal(keybindOwner(defaultKeybinds, ''), null);
  assert.equal(keybindOwner(defaultKeybinds, 'c'), null, '没人绑的键不报占用');
  assert.equal(keybindOwner(defaultKeybinds, 'c', 'channelNext'), null);
  assert.equal(normalizeSettings({}).keybinds.channelNext, '');
  assert.equal(normalizeSettings({}).keybinds.toggle, 'k', '补上新键时不改已有默认键');
  assert.equal(normalizeKeybinds({ toggle: 'p' }).channelNext, '');
  assert.equal(normalizeKeybinds({ toggle: 'p' }).toggle, 'p');
  assert.deepEqual(normalizeKeybinds({ ...defaultKeybinds, channelNext: 'c' }), { ...defaultKeybinds, channelNext: 'c' });
  assert.deepEqual(normalizeKeybinds({ ...defaultKeybinds, channelNext: 'h', mirror: 'h' }), defaultKeybinds, '声道和镜像同一个键，整组回到默认');
  assert.deepEqual(normalizeKeybinds({ ...defaultKeybinds, channelNext: ',' }), defaultKeybinds, '不能占逐帧的默认键');
  assert.equal(keybindOwner({ ...defaultKeybinds, channelNext: 'c' }, 'c'), 'channelNext');
  assert.equal(keybindOwner({ ...defaultKeybinds, channelNext: 'c' }, 'c', 'channelNext'), null);
  assert.equal(keybindOwner({ ...defaultKeybinds, channelNext: '', mirror: '' }, ''), null);
});

test('绑了键才循环声道，不需要单键模式；顺序与药丸相同', () => {
  assert.equal(hotkeyFromKeyboard(press('c', 'KeyC')), null);
  assert.equal(hotkeyFromKeyboard(press('c', 'KeyC'), { singleKey: true }), null);
  const bound = { ...defaultKeybinds, channelNext: 'c' };
  assert.deepEqual(hotkeyFromKeyboard(press('c', 'KeyC'), { keybinds: bound }), { type: 'channel' });
  assert.deepEqual(hotkeyFromKeyboard(press('c', 'KeyC'), { singleKey: false, keybinds: bound }), { type: 'channel' });
  assert.equal(hotkeyFromKeyboard(press('k', 'KeyK'), { keybinds: bound }), null, '单键模式关着时，播放暂停仍不触发');
  assert.deepEqual(hotkeyFromKeyboard(press('с', 'KeyC'), { keybinds: bound }), { type: 'channel' }, '非拉丁布局按物理键');
  assert.equal(hotkeyFromKeyboard(press('c', 'KeyC', { altKey: true }), { keybinds: bound }), null, 'Alt 组合仍不走页内改键');
  assert.equal(hotkeyFromKeyboard(press('c', 'KeyC', { ctrlKey: true }), { keybinds: bound }), null, 'Ctrl 留给扩展命令');
  assert.equal(nextChannelMode('stereo'), 'mono');
  assert.equal(nextChannelMode('mono'), 'left');
  assert.equal(nextChannelMode('left'), 'right');
  assert.equal(nextChannelMode('right'), 'stereo');
  assert.equal(nextChannelMode(undefined), 'mono');
  assert.equal(nextChannelMode('surround'), 'mono');
  let media = video;
  const seen = ['stereo', 'mono', 'left', 'right'].map(() => {
    const command = commandForHotkey({ type: 'channel' }, media);
    assert.equal(command?.type, 'channel');
    if (command?.type === 'channel') media = { ...media, channel: command.value };
    return command;
  });
  assert.deepEqual(seen, [
    { type: 'channel', value: 'mono' },
    { type: 'channel', value: 'left' },
    { type: 'channel', value: 'right' },
    { type: 'channel', value: 'stereo' }
  ]);
  assert.deepEqual(commandForHotkey({ type: 'channel' }, { ...video, channel: 'stereo' }), { type: 'channel', value: 'mono' });
  assert.equal(isHotkeyAction({ type: 'channel' }), true);
  assert.equal(actionHintKey({ type: 'channel' }, video), 'channelMode:mono');
  assert.equal(actionHintKey({ type: 'channel' }, { ...video, channel: 'right' }), 'channelMode:stereo');
  const page = { host: 'example.com', enabled: true, media: [video], selectedId: '1' };
  assert.deepEqual(planHotkey(page, { type: 'channel' })?.command, { type: 'channel', value: 'mono' });
  assert.equal(planHotkey({ ...page, media: [] }, { type: 'channel' }), null);
  assert.equal(planHotkey({ ...page, enabled: false }, { type: 'channel' }), null);
});

test('扩展命令只加循环一档，不占建议键', () => {
  assert.deepEqual(actionForCommand('channel-next'), { type: 'channel' });
  assert.equal(extensionCommands.filter(command => 'suggestedKey' in command).length, 4);
  const command = extensionCommands.find(item => item.name === 'channel-next');
  assert.ok(command);
  assert.equal('suggestedKey' in command, false);
  const manifest = manifestCommands();
  assert.equal(manifest['channel-next']?.suggested_key, undefined);
  assert.equal(manifest['channel-next']?.description, '__MSG_cmdChannelNext__');
  assert.equal(Object.keys(manifest).filter(name => manifest[name]?.suggested_key).length, 4);
});

test('成功短提示是当前声道，失败沿用跨域、接管和手势说明', () => {
  assert.equal(actionHintText('channelMode:mono'), '声道：单声道');
  assert.equal(actionHintText('channelMode:left'), '声道：只听左声道');
  assert.equal(actionHintText('channelMode:right'), '声道：只听右声道');
  assert.equal(actionHintText('channelMode:stereo'), '声道：立体声');
  assert.equal(actionHintText('channelMode:surround'), '');
  assert.equal(actionHintText('channelCrossOrigin'), '此媒体来自其他域名，无法切换声道。');
  assert.equal(actionHintText('channelTakenOver'), '此媒体已被网页接管，无法切换声道。');
  assert.equal(actionHintText('channelNeedsGesture'), '请点击一次网页，声道会随即切换。');
});

test('八语都有这条动作，且没有占位符', () => {
  const files = readdirSync(new URL('../locales/', import.meta.url)).filter(name => name.endsWith('.yml')).sort();
  const expected: Record<string, string> = {
    'de.yml': 'Zum nächsten Kanalmodus wechseln',
    'en.yml': 'Switch to the next channel mode',
    'es.yml': 'Cambiar al siguiente modo de canal',
    'fr.yml': 'Passer au mode de canal suivant',
    'ja.yml': '次のチャンネルに切り替える',
    'ko.yml': '다음 채널로 전환',
    'zh_CN.yml': '切换到下一档声道',
    'zh_TW.yml': '切換到下一檔聲道'
  };
  assert.deepEqual(files, Object.keys(expected));
  for (const file of files) {
    const text = read(file).cmdChannelNext ?? '';
    assert.equal(text, expected[file], file);
    assert.equal(text.includes('{'), false, file);
  }
});

test('绑定随导出导入往返，旧备份补成未绑定', () => {
  const bound = { ...defaultSettings, keybinds: { ...defaultKeybinds, channelNext: 'c' } };
  const text = serializeSettings(bound, '1.9.0');
  assert.match(text, /"channelNext": "c"/);
  const restored = parseSettingsBackup(text);
  assert.equal(restored.ok && restored.settings.keybinds.channelNext, 'c');
  assert.equal(restored.ok && restored.settings.keybinds.toggle, 'k');
  const older = parseSettingsBackup(JSON.stringify({ format: 'ottertap-settings', version: 1, extensionVersion: '1.8.0', settings: { theme: 'dark', keybinds: { toggle: 'p' } } }));
  assert.equal(older.ok && older.settings.keybinds.channelNext, '');
  assert.equal(older.ok && older.settings.keybinds.toggle, 'p', '旧备份里的已有键保留');
});

test('按住声道键不会连着触发', async () => {
  const window = new Window();
  Object.defineProperty(globalThis, 'window', { value: window, configurable: true, writable: true });
  let frame: FrameRequestCallback | undefined;
  Object.defineProperty(window, 'requestAnimationFrame', { value: (callback: FrameRequestCallback) => { frame = callback; return 1; } });
  const sent: unknown[] = [];
  const input = createHotkeyInput(action => { sent.push(action); });
  const keybinds = { ...defaultKeybinds, channelNext: 'c' };
  const event = (type: string, repeat = false) => {
    let prevented = false;
    const handled = input.key({ ...none, type, repeat, key: 'c', code: 'KeyC', preventDefault() { prevented = true; }, stopPropagation() {} }, { keybinds });
    return { handled, prevented };
  };
  try {
    assert.deepEqual(event('keydown'), { handled: true, prevented: true });
    assert.deepEqual(event('keydown', true), { handled: true, prevented: true });
    assert.deepEqual(event('keyup'), { handled: true, prevented: true });
    frame?.(0);
    assert.deepEqual(sent, [{ type: 'channel' }]);
  } finally {
    input.dispose();
    await window.happyDOM.close();
  }
});

test('设置页能看见未绑定的切换到下一档声道', async () => {
  const window = new Window({ url: 'https://example.com/options' });
  for (const name of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLButtonElement', 'HTMLInputElement', 'Element', 'Node', 'Event', 'MouseEvent', 'PointerEvent', 'KeyboardEvent', 'FocusEvent', 'MutationObserver', 'ResizeObserver'] as const) {
    Object.defineProperty(globalThis, name, { value: name === 'window' ? window : window[name], configurable: true, writable: true });
  }
  for (const name of ['getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame'] as const) Object.defineProperty(globalThis, name, { value: window[name].bind(window), configurable: true });
  Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { value: true, configurable: true });
  const { createRoot } = await import('react-dom/client');
  const { ThemeProvider } = await import('../components/theme');
  const { SettingsPage } = await import('../components/settings-page');
  let value: Settings = { ...defaultSettings };
  const listeners = new Set<(settings: Settings) => void>();
  const store: SettingsStore = {
    async load() { return value; },
    async save(next) { value = next; listeners.forEach(listener => listener(next)); },
    watch(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; }
  };
  const host = window.document.createElement('div');
  window.document.body.append(host);
  const root = createRoot(host as unknown as HTMLElement);
  try {
    await act(async () => { root.render(createElement(ThemeProvider, { store, children: createElement(SettingsPage) })); });
    const shortcuts = host.querySelector('#shortcuts');
    assert.ok(shortcuts);
    const pageRows = [...shortcuts.querySelectorAll('dl[aria-label="页内快捷键"] > div')];
    const rowText = (row: (typeof pageRows)[number], part: 'dt' | 'dd') => row.querySelector(part)?.textContent ?? '';
    const row = pageRows.find(item => rowText(item, 'dd') === '切换到下一档声道');
    if (!row) throw new Error('设置页没有切换到下一档声道');
    assert.equal(rowText(row, 'dt'), '未设置');
    const labels = [...shortcuts.querySelectorAll('button')].map(button => button.getAttribute('aria-label') ?? '');
    assert.ok(labels.some(label => label.includes('切换到下一档声道') && label.includes('未设置')));
    const descriptions = [...shortcuts.querySelectorAll('dd')].map(node => node.textContent ?? '');
    assert.equal(descriptions.filter(text => text === '切换到下一档声道').length, 2, '页内键和扩展命令各一行');
    assert.equal(shortcuts.querySelector('#keybind-error') == null, true);
  } finally {
    await act(async () => { root.unmount(); });
    await window.happyDOM.close();
  }
});
