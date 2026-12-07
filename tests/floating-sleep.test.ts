import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Window } from 'happy-dom';
import { createElement, act, Fragment } from 'react';
import { readFlatMessages } from '../lib/message-catalog';
import { actionHintEvent } from '../lib/hotkey';
import { mediaPresenceEvent } from '../lib/media';
import { sleepExtendMinutes } from '../lib/sleep-timer';
import { defaultSettings, type MediaClient, type MediaState, type Settings, type SettingsStore } from '../lib/types';
import type { SleepTimerClient } from '../lib/sleep-timer';

const video = (): MediaState => ({
  id: '1', title: '预览', label: '预览', host: 'example.com', kind: 'video', paused: false, muted: false, volume: 0.5, maxVolume: 1, rate: 1, currentTime: 12, duration: 120, live: false, seekable: [{ start: 0, end: 120 }], pip: false, pipAvailable: true, pipBlock: '', channel: 'stereo', channelAvailable: true
});

test('八语都有药丸睡眠入口要用的开始、取消、续时和不可用说明', () => {
  const files = readdirSync(new URL('../locales/', import.meta.url)).filter(name => name.endsWith('.yml')).sort();
  assert.deepEqual(files, ['de.yml', 'en.yml', 'es.yml', 'fr.yml', 'ja.yml', 'ko.yml', 'zh_CN.yml', 'zh_TW.yml']);
  const keys = ['cmdSleepStart', 'sleepTimerCancel', 'sleepTimerExtend', 'sleepTimerCancelled', 'sleepTimerExtended', 'sleepTimerNoMedia', 'sleepStartHint', 'sleepCancelHint'] as const;
  for (const file of files) {
    const messages = readFlatMessages(readFileSync(new URL(`../locales/${file}`, import.meta.url), 'utf8'));
    for (const key of keys) {
      assert.strictEqual(typeof messages[key], 'string', `${file} ${key}`);
      assert.ok((messages[key] ?? '').length > 0, `${file} ${key}`);
    }
    assert.notStrictEqual(messages.sleepTimerCancelled, messages.sleepTimerExtended, `${file} 取消和续时的短说明应分开`);
    assert.ok(messages.sleepStartHint?.includes('{minutes}'), `${file} 开始提示带分钟`);
    assert.notStrictEqual(messages.cmdSleepStart, messages.sleepTimerPreset, `${file} 药丸开始不应变成档位按钮`);
  }
});

test('音量药丸的更多里按默认时长开始睡眠，进行中只取消或续时，无媒体时不可用', async () => {
  const window = new Window({ url: 'https://example.com' });
  const globals = ['window', 'document', 'navigator', 'HTMLElement', 'HTMLButtonElement', 'HTMLInputElement', 'Element', 'Node', 'Event', 'MouseEvent', 'PointerEvent', 'KeyboardEvent', 'CustomEvent', 'MutationObserver', 'ResizeObserver'] as const;
  for (const name of globals) Object.defineProperty(globalThis, name, { value: name === 'window' ? window : window[name], configurable: true, writable: true });
  for (const name of ['getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame'] as const) Object.defineProperty(globalThis, name, { value: window[name].bind(window), configurable: true });
  Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { value: true, configurable: true });
  const { createRoot } = await import('react-dom/client');
  const { ThemeProvider } = await import('../components/theme');
  const { FloatingController } = await import('../components/floating');
  let item = video();
  let empty = false;
  let sleepAt: number | undefined;
  let reject = '';
  const calls: Array<{ type: 'start'; minutes: number } | { type: 'cancel' } | { type: 'extend' }> = [];
  const hints: string[] = [];
  window.addEventListener(actionHintEvent, event => {
    const detail = (event as unknown as CustomEvent<string>).detail;
    if (typeof detail === 'string') hints.push(detail);
  });
  const client: MediaClient = {
    async read() {
      if (empty) return { enabled: true, host: 'example.com', selectedId: '', media: [] };
      return { enabled: true, host: 'example.com', selectedId: '1', media: [{ ...item }], ...(sleepAt == null ? {} : { sleepAt }) };
    },
    async command() { throw new Error('睡眠不应改走媒体指令'); },
    async select() {},
    async highlight() {}
  };
  const sleep: SleepTimerClient = {
    async start(minutes) {
      calls.push({ type: 'start', minutes });
      if (reject) throw new Error(reject);
      sleepAt = Date.now() + minutes * 60_000;
    },
    async cancel() {
      calls.push({ type: 'cancel' });
      if (reject) throw new Error(reject);
      if (sleepAt == null) throw new Error('现在没有睡眠定时。');
      sleepAt = undefined;
    },
    async extend() {
      calls.push({ type: 'extend' });
      if (reject) throw new Error(reject);
      if (sleepAt == null) throw new Error('现在没有睡眠定时。');
      sleepAt += sleepExtendMinutes * 60_000;
    }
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
  const click = async (element: HTMLButtonElement | null) => { await act(async () => { element?.click(); }); };
  const absent = (label: string) => button(label) == null;
  try {
    await act(async () => { root.render(createElement(ThemeProvider, { store, children: createElement(FloatingController, { client, sleep }) })); });
    const trigger = () => host.querySelector('[data-slot="popover-trigger"]')!;
    await act(async () => { trigger().dispatchEvent(new window.MouseEvent('click', { bubbles: true })); });
    const playback = host.querySelector('[role="group"][aria-label="播放"]');
    assert.ok(playback);
    assert.strictEqual(playback.querySelector('button[aria-label="按默认时长开始睡眠定时"]') == null, true);
    const more = button('更多');
    assert.ok(more);
    assert.strictEqual(more.getAttribute('aria-expanded'), 'false');
    const panel = host.querySelector('#floating-more-panel');
    assert.ok(panel);
    assert.strictEqual(panel.hasAttribute('hidden'), true);

    await click(more);
    assert.strictEqual(panel.hasAttribute('hidden'), false);
    assert.ok(button('按默认时长开始睡眠定时'));
    assert.strictEqual(button('按默认时长开始睡眠定时')?.disabled, false);
    assert.strictEqual(absent('取消睡眠'), true);
    assert.strictEqual(absent('再续 +15 分钟'), true);
    assert.strictEqual(host.querySelector('#sleep-timer-custom') == null, true);
    assert.strictEqual(host.textContent?.includes('15 分钟后暂停'), false);
    assert.strictEqual(host.querySelector('#floating-sleep-hint') == null, true);
    assert.strictEqual(host.querySelector('#floating-sleep-feedback') == null, true);

    const before = item.volume;
    await click(button('按默认时长开始睡眠定时'));
    assert.deepEqual(calls, [{ type: 'start', minutes: 30 }]);
    assert.ok(typeof sleepAt === 'number');
    assert.strictEqual(absent('按默认时长开始睡眠定时'), true);
    assert.strictEqual(button('取消睡眠')?.disabled, false);
    assert.strictEqual(button('再续 +15 分钟')?.disabled, false);
    assert.strictEqual(item.paused, false);
    assert.strictEqual(item.volume, before);
    assert.deepEqual(saves, []);
    assert.deepEqual(hints, []);

    const armed = sleepAt ?? 0;
    await click(button('再续 +15 分钟'));
    assert.deepEqual(calls.at(-1), { type: 'extend' });
    assert.strictEqual(sleepAt, armed + sleepExtendMinutes * 60_000);
    assert.strictEqual(host.querySelector('#floating-sleep-feedback')?.textContent, '已再续 15 分钟。');
    assert.strictEqual(absent('按默认时长开始睡眠定时'), true);
    assert.strictEqual(item.paused, false);

    await click(button('取消睡眠'));
    assert.deepEqual(calls.at(-1), { type: 'cancel' });
    assert.strictEqual(sleepAt, undefined);
    assert.strictEqual(host.querySelector('#floating-sleep-feedback')?.textContent, '已取消睡眠，播放没有变化。');
    assert.ok(button('按默认时长开始睡眠定时'));
    assert.strictEqual(absent('取消睡眠'), true);
    assert.strictEqual(absent('再续 +15 分钟'), true);
    assert.strictEqual(item.paused, false);
    assert.deepEqual(hints, []);

    await act(async () => {
      settings = { ...settings, sleepDefaultMinutes: 15 };
      listeners.forEach(listener => listener(settings));
    });
    await click(button('按默认时长开始睡眠定时'));
    assert.deepEqual(calls.at(-1), { type: 'start', minutes: 15 });
    await click(button('取消睡眠'));

    reject = '这一页没有可暂停的媒体。';
    sleepAt = undefined;
    await click(button('按默认时长开始睡眠定时'));
    assert.strictEqual(host.querySelector('#floating-sleep-hint')?.textContent, '这一页没有可暂停的媒体。');
    assert.strictEqual(button('按默认时长开始睡眠定时')?.disabled, true);
    assert.strictEqual(button('按默认时长开始睡眠定时')?.getAttribute('aria-describedby'), 'floating-sleep-hint');
    assert.strictEqual(absent('取消睡眠'), true);
    assert.strictEqual(host.querySelector('#floating-sleep-feedback') == null, true);
    assert.strictEqual(sleepAt, undefined);
    assert.deepEqual(saves, []);

    await act(async () => { trigger().dispatchEvent(new window.MouseEvent('click', { bubbles: true })); });
    await act(async () => { trigger().dispatchEvent(new window.MouseEvent('click', { bubbles: true })); });
    await click(button('更多'));
    assert.strictEqual(host.querySelector('#floating-sleep-hint') == null, true);
    reject = '这一下失败了';
    await click(button('按默认时长开始睡眠定时'));
    assert.strictEqual(host.querySelector('[role="alert"]')?.textContent, '这一下失败了');
    assert.strictEqual(button('按默认时长开始睡眠定时')?.disabled, false);
    assert.deepEqual(hints, []);

    await act(async () => { root.render(createElement(ThemeProvider, { store, children: createElement(Fragment, null, createElement(FloatingController, { client })) })); });
    await act(async () => { trigger().dispatchEvent(new window.MouseEvent('click', { bubbles: true })); });
    await click(button('更多'));
    assert.strictEqual(absent('按默认时长开始睡眠定时'), true);

    empty = true;
    await act(async () => { root.render(createElement(ThemeProvider, { store, children: createElement(FloatingController, { client, sleep }) })); });
    await act(async () => { window.dispatchEvent(new window.Event(mediaPresenceEvent)); });
    assert.strictEqual(absent('按默认时长开始睡眠定时'), true);
    assert.strictEqual(host.querySelector('[data-slot="popover-trigger"]') == null, true);
    assert.deepEqual(settings.sitePrefs, {});
    assert.deepEqual(saves, []);
  } finally {
    await act(async () => { root.unmount(); });
    await window.happyDOM.close();
  }
});
