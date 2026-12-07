import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Window } from 'happy-dom';
import { createElement, act, Fragment } from 'react';
import { readFlatMessages } from '../lib/message-catalog';
import { actionHintEvent } from '../lib/hotkey';
import { defaultSettings, type MediaClient, type MediaCommand, type MediaState, type Settings, type SettingsStore } from '../lib/types';

const video = (id: string, title: string, currentTime = 12): MediaState => ({
  id, title, label: title, host: 'example.com', kind: 'video', paused: true, muted: false, volume: 0.5, maxVolume: 1, rate: 1, currentTime, duration: 120, live: false, seekable: [{ start: 0, end: 120 }], pip: false, pipAvailable: true, pipBlock: '', channel: 'stereo', channelAvailable: true
});

test('八语的设标记和跳到标记都在，并和跳到接着看分开', () => {
  const files = readdirSync(new URL('../locales/', import.meta.url)).filter(name => name.endsWith('.yml')).sort();
  assert.deepEqual(files, ['de.yml', 'en.yml', 'es.yml', 'fr.yml', 'ja.yml', 'ko.yml', 'zh_CN.yml', 'zh_TW.yml']);
  for (const file of files) {
    const messages = readFlatMessages(readFileSync(new URL(`../locales/${file}`, import.meta.url), 'utf8'));
    for (const key of ['setMark', 'jumpToMark', 'markUnavailable', 'markMissing', 'markSetHint', 'markJumpHint', 'markAt', 'jumpToResume'] as const) {
      assert.equal(typeof messages[key], 'string', `${file} ${key}`);
      assert.ok((messages[key] ?? '').length > 0, `${file} ${key}`);
    }
    assert.notEqual(messages.setMark, messages.jumpToResume, `${file} 设标记不应叫跳到接着看`);
    assert.notEqual(messages.jumpToMark, messages.jumpToResume, `${file} 跳到标记不应叫跳到接着看`);
    assert.notEqual(messages.markJumpHint, messages.jumpToResume, `${file} 回到标记不应叫跳到接着看`);
    assert.notEqual(messages.markSetHint, messages.markJumpHint, `${file} 设下和跳回的短提示应分开`);
  }
});

test('音量药丸的更多里可设标记并跳回，无标记或不能跳时不假装成功，且不写入存储', async () => {
  const window = new Window({ url: 'https://example.com' });
  const globals = ['window', 'document', 'navigator', 'HTMLElement', 'HTMLButtonElement', 'HTMLInputElement', 'Element', 'Node', 'Event', 'MouseEvent', 'PointerEvent', 'KeyboardEvent', 'CustomEvent', 'MutationObserver', 'ResizeObserver'] as const;
  for (const name of globals) Object.defineProperty(globalThis, name, { value: name === 'window' ? window : window[name], configurable: true, writable: true });
  for (const name of ['getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame'] as const) Object.defineProperty(globalThis, name, { value: window[name].bind(window), configurable: true });
  Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { value: true, configurable: true });
  const { createRoot } = await import('react-dom/client');
  const { ThemeProvider } = await import('../components/theme');
  const { FloatingController } = await import('../components/floating');
  const { RateHint } = await import('../components/rate-hint');
  let items = [video('1', '预览', 12), video('2', '正片', 4)];
  let selectedId = '1';
  let failMark = false;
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
      if (value.type === 'mark' && failMark) throw new Error('这一下失败了');
      if (value.type === 'mark' && value.action === 'set') items = items.map(item => item.id === target.id ? { ...item, mark: item.currentTime } : item);
      else if (value.type === 'mark' && value.action === 'jump') items = items.map(item => item.id === target.id && typeof item.mark === 'number' ? { ...item, currentTime: item.mark } : item);
      else if (value.type === 'skip') items = items.map(item => item.id === target.id ? { ...item, currentTime: item.currentTime + value.value } : item);
      else if (value.type === 'mute') items = items.map(item => item.id === target.id ? { ...item, muted: !item.muted } : item);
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
  const click = async (element: HTMLButtonElement | null) => { await act(async () => { element?.click(); }); };
  const status = () => host.querySelector('#floating-mark-status')?.textContent ?? '';
  const markCount = () => sent.filter(item => item.type === 'mark').length;
  try {
    await act(async () => { root.render(createElement(ThemeProvider, { store, children: createElement(Fragment, null, createElement(FloatingController, { client }), createElement(RateHint)) })); });
    const trigger = () => host.querySelector('[data-slot="popover-trigger"]')!;
    await act(async () => { trigger().dispatchEvent(new window.MouseEvent('click', { bubbles: true })); });
    const playback = host.querySelector('[role="group"][aria-label="播放"]');
    assert.ok(playback);
    assert.equal(playback.querySelector('button[aria-label="设标记"]') == null, true);
    assert.equal(playback.querySelector('button[aria-label="跳到标记"]') == null, true);
    const more = button('更多');
    assert.ok(more);
    assert.equal(more.getAttribute('aria-expanded'), 'false');
    const panel = host.querySelector('#floating-more-panel');
    assert.ok(panel);
    assert.equal(panel.hasAttribute('hidden'), true);
    assert.equal(host.textContent?.includes('清除标记'), false);
    assert.equal(host.textContent?.includes('跳到接着看'), false);
    assert.equal(host.textContent?.includes('记住此站点'), false);

    await click(more);
    assert.equal(panel.hasAttribute('hidden'), false);
    assert.ok(panel.querySelector('button[aria-label="设标记"]'));
    assert.ok(panel.querySelector('button[aria-label="跳到标记"]'));
    assert.equal(button('设标记')?.disabled, false);
    assert.equal(button('跳到标记')?.disabled, true);
    assert.equal(button('设标记')?.getAttribute('data-set'), null);
    assert.equal(status(), '');
    assert.equal(button('清除标记'), null);
    const blockedJump = markCount();
    await click(button('跳到标记'));
    assert.equal(markCount(), blockedJump, '没有标记时不下发跳转');
    assert.equal(items[0]?.currentTime, 12);
    assert.deepEqual(hints, []);

    await click(button('设标记'));
    assert.equal(items[0]?.mark, 12);
    assert.equal(items[0]?.currentTime, 12);
    assert.equal(items[1]?.mark, undefined);
    assert.equal(button('设标记')?.getAttribute('data-set'), '');
    assert.equal(button('跳到标记')?.disabled, false);
    assert.equal(status(), '标记在 00:12');
    assert.deepEqual(sent.filter(item => item.type === 'mark'), [{ type: 'mark', action: 'set' }]);
    assert.deepEqual(hints, []);
    assert.deepEqual(settings.sitePrefs, {});
    assert.deepEqual(saves, []);

    await click(button('前进 10 秒'));
    assert.equal(items[0]?.currentTime, 22);
    assert.equal(items[0]?.mark, 12);
    assert.equal(status(), '标记在 00:12');
    await click(button('跳到标记'));
    assert.equal(items[0]?.currentTime, 12);
    assert.deepEqual(sent.filter(item => item.type === 'mark'), [{ type: 'mark', action: 'set' }, { type: 'mark', action: 'jump' }]);
    assert.deepEqual(hints, []);
    assert.equal(sent.some(item => (item.type === 'mark' && item.action === 'clear') || item.type === 'resume'), false);

    await click(button('下一条媒体'));
    assert.equal(selectedId, '2');
    assert.equal(button('跳到标记')?.disabled, true);
    assert.equal(status(), '');
    assert.equal(items[1]?.currentTime, 4);
    assert.equal(items[0]?.mark, 12);
    const otherJump = markCount();
    await click(button('跳到标记'));
    assert.equal(markCount(), otherJump, '另一条没有标记时不下发跳转');
    await click(button('上一条媒体'));
    assert.equal(selectedId, '1');
    assert.equal(button('跳到标记')?.disabled, false);
    assert.equal(status(), '标记在 00:12');

    failMark = true;
    const beforeFail = markCount();
    await click(button('设标记'));
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
    assert.equal(markCount(), beforeFail + 1);
    assert.equal(items[0]?.mark, 12);
    assert.equal(items[0]?.currentTime, 12);
    assert.deepEqual(hints, []);
    assert.ok((host.querySelector('[role="alert"]')?.textContent ?? '').includes('这一下失败了'));
    assert.deepEqual(saves, []);

    failMark = false;
    items = [{ ...video('3', '直播', 20), live: true, duration: null, seekable: [{ start: 20, end: 40 }], mark: 30 }];
    selectedId = '3';
    await click(button('静音'));
    assert.equal(button('设标记')?.disabled, true);
    assert.equal(button('跳到标记')?.disabled, true);
    assert.equal(button('设标记')?.getAttribute('data-set'), null);
    assert.equal(status(), '直播和无法跳转的媒体不能设标记。');
    const liveSent = markCount();
    await click(button('设标记'));
    await click(button('跳到标记'));
    assert.equal(markCount(), liveSent, '直播不下发标记');
    assert.deepEqual(hints, []);

    items = [{ ...video('4', '不能跳', 0), seekable: [], duration: null, mark: 8 }];
    selectedId = '4';
    await click(button('静音'));
    assert.equal(button('设标记')?.disabled, true);
    assert.equal(button('跳到标记')?.disabled, true);
    assert.equal(status(), '直播和无法跳转的媒体不能设标记。');
    const blocked = markCount();
    await click(button('设标记'));
    assert.equal(markCount(), blocked, '不能跳转时不下发标记');
    assert.equal(items[0]?.currentTime, 0);
    assert.deepEqual(hints, []);
    assert.equal(host.textContent?.includes('清除标记'), false);
    assert.equal(host.textContent?.includes('跳到接着看'), false);
    assert.deepEqual(settings.sitePrefs, {});
    assert.deepEqual(saves, []);
  } finally {
    await act(async () => { root.unmount(); });
    await window.happyDOM.close();
  }
});
