import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Window } from 'happy-dom';
import { createElement, act } from 'react';
import { readFlatMessages } from '../lib/message-catalog';
import { actionHintEvent } from '../lib/hotkey';
import { defaultSettings, type MediaClient, type MediaCommand, type MediaState, type Settings, type SettingsStore } from '../lib/types';

const video = (id: string, title: string, extra: Partial<MediaState> = {}): MediaState => ({
  id, title, label: title, host: 'example.com', kind: 'video', paused: true, muted: false, volume: 0.5, maxVolume: 1, rate: 1, currentTime: 20, duration: 300, live: false, seekable: [{ start: 0, end: 300 }], pip: false, pipAvailable: true, pipBlock: '', channel: 'stereo', channelAvailable: true, ...extra
});

test('八语的跳到接着看和清除接着看都在，并和跳到标记分开', () => {
  const files = readdirSync(new URL('../locales/', import.meta.url)).filter(name => name.endsWith('.yml')).sort();
  assert.deepEqual(files, ['de.yml', 'en.yml', 'es.yml', 'fr.yml', 'ja.yml', 'ko.yml', 'zh_CN.yml', 'zh_TW.yml']);
  for (const file of files) {
    const messages = readFlatMessages(readFileSync(new URL(`../locales/${file}`, import.meta.url), 'utf8'));
    for (const key of ['jumpToResume', 'clearResume', 'resumeJumpHint', 'jumpToMark', 'setMark', 'clearMark', 'markJumpHint'] as const) {
      assert.strictEqual(typeof messages[key], 'string', `${file} ${key}`);
      assert.ok((messages[key] ?? '').length > 0, `${file} ${key}`);
    }
    assert.ok(messages.resumeJumpHint?.includes('{time}'), `${file} 跳回提示带时刻`);
    assert.notStrictEqual(messages.jumpToResume, messages.jumpToMark, `${file} 跳到接着看不应叫跳到标记`);
    assert.notStrictEqual(messages.jumpToResume, messages.setMark, `${file} 跳到接着看不应叫设标记`);
    assert.notStrictEqual(messages.jumpToResume, messages.markJumpHint, `${file} 跳到接着看不应叫回到标记`);
    assert.notStrictEqual(messages.clearResume, messages.clearMark, `${file} 清除接着看不应叫清除标记`);
    assert.notStrictEqual(messages.clearResume, messages.jumpToResume, `${file} 清除和跳回应分开`);
    assert.notStrictEqual(messages.resumeJumpHint, messages.markJumpHint, `${file} 从某时刻继续不应叫回到标记`);
  }
});

test('音量药丸的更多里仅在有接着看进度时可以跳回或清除，且不自己发提示', async () => {
  const window = new Window({ url: 'https://example.com' });
  const globals = ['window', 'document', 'navigator', 'HTMLElement', 'HTMLButtonElement', 'HTMLInputElement', 'Element', 'Node', 'Event', 'MouseEvent', 'PointerEvent', 'KeyboardEvent', 'CustomEvent', 'MutationObserver', 'ResizeObserver'] as const;
  for (const name of globals) Object.defineProperty(globalThis, name, { value: name === 'window' ? window : window[name], configurable: true, writable: true });
  for (const name of ['getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame'] as const) Object.defineProperty(globalThis, name, { value: window[name].bind(window), configurable: true });
  Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { value: true, configurable: true });
  const { createRoot } = await import('react-dom/client');
  const { ThemeProvider } = await import('../components/theme');
  const { FloatingController } = await import('../components/floating');
  let items = [video('1', '正片', { resumeKey: 'ottertap-resume-v1:https://example.com/ dur:300' }), video('2', '下一条')];
  let selectedId = '1';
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
      if (value.type === 'resume' && value.action === 'jump') items = items.map(item => item.id === target.id ? { ...item, currentTime: Math.max(0, (item.resume ?? 0) - 3) } : item);
      if (value.type === 'resume' && value.action === 'clear') items = items.map(item => {
        if (item.id !== target.id) return item;
        const next = { ...item };
        delete next.resume;
        return next;
      });
      if (value.type === 'mark' && value.action === 'set') items = items.map(item => item.id === target.id ? { ...item, mark: item.currentTime } : item);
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
  const present = (label: string) => button(label) != null;
  const click = async (element: HTMLButtonElement | null) => { await act(async () => { element?.click(); }); };
  const resumeCount = () => sent.filter(item => item.type === 'resume').length;
  try {
    await act(async () => { root.render(createElement(ThemeProvider, { store, children: createElement(FloatingController, { client }) })); });
    const trigger = () => host.querySelector('[data-slot="popover-trigger"]')!;
    await act(async () => { trigger().dispatchEvent(new window.MouseEvent('click', { bubbles: true })); });
    const playback = host.querySelector('[role="group"][aria-label="播放"]');
    assert.ok(playback);
    assert.strictEqual(playback.querySelector('button[aria-label="跳到接着看"]') == null, true);
    const more = button('更多');
    assert.strictEqual(more?.getAttribute('aria-expanded'), 'false');
    assert.strictEqual(present('跳到接着看'), false);
    assert.strictEqual(present('清除接着看'), false);

    await click(more);
    const panel = host.querySelector('#floating-more-panel');
    assert.strictEqual(panel?.hasAttribute('hidden'), false);
    assert.strictEqual(present('跳到接着看'), false, '没有进度不占位');
    assert.strictEqual(present('清除接着看'), false);
    assert.strictEqual(present('跳到标记'), true);
    assert.strictEqual(panel?.querySelector('button[aria-label="跳到接着看"]') == null, true);

    items = [video('1', '正片', { resume: 120, currentTime: 20 }), video('2', '下一条')];
    await click(button('静音'));
    const jump = button('跳到接着看');
    const clear = button('清除接着看');
    assert.strictEqual(present('跳到接着看'), true);
    assert.strictEqual(present('清除接着看'), true);
    assert.strictEqual(jump?.disabled, false);
    assert.strictEqual(jump?.title, '跳到接着看 · 02:00');
    assert.strictEqual(clear?.title, '清除接着看');
    assert.strictEqual(panel?.querySelector('button[aria-label="跳到接着看"]') == null, false);
    assert.strictEqual(playback.querySelector('button[aria-label="跳到接着看"]') == null, true);
    assert.notStrictEqual(button('跳到标记')?.textContent, jump?.textContent);

    await click(jump);
    assert.deepEqual(sent.filter(item => item.type === 'resume'), [{ type: 'resume', action: 'jump' }]);
    assert.strictEqual(items[0]?.currentTime, 117);
    assert.strictEqual(items[0]?.resume, 120);
    assert.strictEqual(present('跳到接着看'), true, '跳回不清进度，入口还在');
    assert.deepEqual(hints, []);
    assert.deepEqual(saves, []);

    await click(button('设标记'));
    assert.strictEqual(items[0]?.mark, 117);
    await click(clear);
    assert.deepEqual(sent.filter(item => item.type === 'resume'), [{ type: 'resume', action: 'jump' }, { type: 'resume', action: 'clear' }]);
    assert.strictEqual(items[0]?.resume, undefined);
    assert.strictEqual(items[0]?.mark, 117, '清除接着看不动标记');
    assert.strictEqual(present('跳到接着看'), false, '清除后入口消失');
    assert.strictEqual(present('清除接着看'), false);
    assert.strictEqual(present('跳到标记'), true);
    assert.deepEqual(hints, []);
    assert.deepEqual(settings.sitePrefs, {});
    assert.strictEqual(settings.resumeJump, true);

    await click(button('下一条媒体'));
    assert.strictEqual(selectedId, '2');
    assert.strictEqual(present('跳到接着看'), false, '另一条没有进度不占位');
    items = [video('1', '正片', { resume: 90 }), video('2', '下一条')];
    selectedId = '1';
    await click(button('上一条媒体'));
    assert.strictEqual(present('跳到接着看'), true);
    assert.strictEqual(button('跳到接着看')?.title, '跳到接着看 · 01:30');

    items = [video('3', '不能跳', { resume: 40, seekable: [], duration: null, currentTime: 0 })];
    selectedId = '3';
    await click(button('静音'));
    assert.strictEqual(button('跳到接着看')?.disabled, true);
    assert.strictEqual(present('清除接着看'), true);
    const blocked = resumeCount();
    await click(button('跳到接着看'));
    assert.strictEqual(resumeCount(), blocked, '不能跳转时不下发跳到接着看');
    assert.deepEqual(hints, []);
    assert.deepEqual(saves, []);
    assert.deepEqual(settings.sitePrefs, {});
  } finally {
    await act(async () => { root.unmount(); });
    await window.happyDOM.close();
  }
});
