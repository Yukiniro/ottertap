import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Window } from 'happy-dom';
import { createElement, act, Fragment } from 'react';
import { readFlatMessages } from '../lib/message-catalog';
import { actionHintEvent } from '../lib/hotkey';
import { defaultSettings, type MediaClient, type MediaCommand, type MediaState, type Settings, type SettingsStore } from '../lib/types';

const video = (id: string, title: string, mirrored = false): MediaState => ({
  id, title, label: title, host: 'example.com', kind: 'video', paused: true, muted: false, volume: 0.5, maxVolume: 1, rate: 1, currentTime: 12, duration: 80, live: false, seekable: [{ start: 0, end: 80 }], pip: false, pipAvailable: true, pipBlock: '', channel: 'stereo', channelAvailable: true, mirrored
});

test('八语都有水平镜像的开关名、音频说明和开关短提示', () => {
  const files = readdirSync(new URL('../locales/', import.meta.url)).filter(name => name.endsWith('.yml')).sort();
  assert.deepEqual(files, ['de.yml', 'en.yml', 'es.yml', 'fr.yml', 'ja.yml', 'ko.yml', 'zh_CN.yml', 'zh_TW.yml']);
  for (const file of files) {
    const messages = readFlatMessages(readFileSync(new URL(`../locales/${file}`, import.meta.url), 'utf8'));
    for (const key of ['mirror', 'mirrorUnavailableAudio', 'mirrorOnHint', 'mirrorOffHint'] as const) {
      assert.equal(typeof messages[key], 'string', `${file} ${key}`);
      assert.ok((messages[key] ?? '').length > 0, `${file} ${key}`);
    }
  }
});

test('音量药丸的更多里可水平镜像当前视频，音频禁用，换条默认不镜像，且不记住站点', async () => {
  const window = new Window({ url: 'https://example.com' });
  const globals = ['window', 'document', 'navigator', 'HTMLElement', 'HTMLButtonElement', 'HTMLInputElement', 'Element', 'Node', 'Event', 'MouseEvent', 'PointerEvent', 'KeyboardEvent', 'CustomEvent', 'MutationObserver', 'ResizeObserver'] as const;
  for (const name of globals) Object.defineProperty(globalThis, name, { value: name === 'window' ? window : window[name], configurable: true, writable: true });
  for (const name of ['getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame'] as const) Object.defineProperty(globalThis, name, { value: window[name].bind(window), configurable: true });
  Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { value: true, configurable: true });
  const { createRoot } = await import('react-dom/client');
  const { ThemeProvider } = await import('../components/theme');
  const { FloatingController } = await import('../components/floating');
  const { RateHint } = await import('../components/rate-hint');
  let items = [video('1', '预览'), video('2', '正片')];
  let selectedId = '1';
  let failMirror = false;
  const sent: MediaCommand[] = [];
  const hints: string[] = [];
  window.addEventListener(actionHintEvent, event => {
    const detail = (event as unknown as CustomEvent<string>).detail;
    if (typeof detail === 'string') hints.push(detail);
  });
  const client: MediaClient = {
    async read() { return { enabled: true, host: 'example.com', selectedId, media: items.map(item => ({ ...item })) }; },
    async command(target, value) {
      sent.push(value);
      if (value.type === 'mirror' && failMirror) throw new Error('这一下失败了');
      if (value.type === 'mirror') items = items.map(item => item.id === target.id ? { ...item, mirrored: value.value } : item);
    },
    async select(id) { selectedId = id; },
    async highlight() {}
  };
  let settings: Settings = { ...defaultSettings };
  const saves: Settings[] = [];
  const listeners = new Set<(value: Settings) => void>();
  const store: SettingsStore = {
    async load() { return settings; },
    async save(next) { settings = next; saves.push(next); listeners.forEach(listener => listener(next)); },
    watch(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; }
  };
  const host = window.document.createElement('div');
  window.document.body.append(host);
  const root = createRoot(host as unknown as HTMLElement);
  const button = (label: string) => host.querySelector(`button[aria-label="${label}"]`) as HTMLButtonElement | null;
  const mirror = () => host.querySelector('[role="switch"][aria-label="水平镜像"]');
  const checked = () => mirror()?.getAttribute('aria-checked') ?? '';
  const off = () => mirror()?.hasAttribute('data-disabled') === true;
  const click = async (element: HTMLButtonElement | null) => { await act(async () => { element?.click(); }); };
  const mirrorCount = () => sent.filter(item => item.type === 'mirror').length;
  try {
    await act(async () => { root.render(createElement(ThemeProvider, { store, children: createElement(Fragment, null, createElement(FloatingController, { client }), createElement(RateHint)) })); });
    const trigger = () => host.querySelector('[data-slot="popover-trigger"]')!;
    await act(async () => { trigger().dispatchEvent(new window.MouseEvent('click', { bubbles: true })); });
    const playback = host.querySelector('[role="group"][aria-label="播放"]');
    assert.ok(playback);
    assert.equal(playback.querySelector('[role="switch"]') == null, true);
    const more = button('更多');
    assert.ok(more);
    assert.equal(more.getAttribute('aria-expanded'), 'false');
    const panel = host.querySelector('#floating-more-panel');
    assert.ok(panel);
    assert.equal(panel.hasAttribute('hidden'), true);
    assert.equal(host.textContent?.includes('记住此站点'), false);

    await click(more);
    assert.equal(panel.hasAttribute('hidden'), false);
    assert.equal(checked(), 'false');
    assert.equal(off(), false);
    assert.equal(host.querySelector('#floating-mirror-hint') == null, true);

    await click(mirror() as HTMLButtonElement | null);
    assert.equal(items[0]?.mirrored, true);
    assert.equal(items[1]?.mirrored, false);
    assert.equal(checked(), 'true');
    assert.deepEqual(sent.filter(item => item.type === 'mirror'), [{ type: 'mirror', value: true }]);
    assert.deepEqual(hints, []);
    assert.deepEqual(settings.sitePrefs, {});
    assert.deepEqual(saves, []);
    assert.equal(items[0]?.volume, 0.5);
    assert.equal(items[0]?.rate, 1);

    await click(mirror() as HTMLButtonElement | null);
    assert.equal(items[0]?.mirrored, false);
    assert.equal(checked(), 'false');
    assert.deepEqual(hints, []);

    await click(mirror() as HTMLButtonElement | null);
    assert.equal(checked(), 'true');
    await click(button('下一条媒体'));
    assert.equal(selectedId, '2');
    assert.equal(checked(), 'false');
    assert.equal(items[1]?.mirrored, false);
    assert.equal(items[0]?.mirrored, true);
    assert.equal(mirrorCount(), 3, '换条不应再发镜像');
    await click(button('上一条媒体'));
    assert.equal(selectedId, '1');
    assert.equal(checked(), 'true');

    failMirror = true;
    const beforeFail = mirrorCount();
    await click(mirror() as HTMLButtonElement | null);
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
    assert.equal(mirrorCount(), beforeFail + 1);
    assert.equal(items[0]?.mirrored, true);
    assert.equal(checked(), 'true');
    assert.deepEqual(hints, []);
    assert.ok((host.querySelector('[role="alert"]')?.textContent ?? '').includes('这一下失败了'));

    failMirror = false;
    items = [{ ...video('3', '播客'), kind: 'audio', pip: false, pipAvailable: false, pipBlock: 'audio' }];
    selectedId = '3';
    await click(button('静音'));
    assert.equal(checked(), 'false');
    assert.equal(off(), true);
    assert.equal(host.querySelector('#floating-mirror-hint')?.textContent, '音频没有画面，不能水平镜像。');
    const blocked = mirrorCount();
    await click(mirror() as HTMLButtonElement | null);
    assert.equal(mirrorCount(), blocked, '音频上不下发镜像');
    assert.equal(items[0]?.mirrored, false);
    assert.deepEqual(hints, []);
    assert.deepEqual(settings.sitePrefs, {});
    assert.deepEqual(saves, []);
  } finally {
    await act(async () => { root.unmount(); });
    await window.happyDOM.close();
  }
});
