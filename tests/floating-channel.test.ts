import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Window } from 'happy-dom';
import { createElement, act, Fragment } from 'react';
import { maxGain } from '../lib/amplifier';
import { defaultSettings, type MediaClient, type MediaCommand, type MediaState, type Settings, type SettingsStore } from '../lib/types';

test('展开音量药丸的更多后可切换声道，失败或跨域时不假装成功，且不记住站点', async () => {
  const window = new Window({ url: 'https://example.com' });
  const globals = ['window', 'document', 'navigator', 'HTMLElement', 'HTMLButtonElement', 'HTMLInputElement', 'Element', 'Node', 'Event', 'MouseEvent', 'PointerEvent', 'KeyboardEvent', 'CustomEvent', 'MutationObserver', 'ResizeObserver'] as const;
  for (const name of globals) Object.defineProperty(globalThis, name, { value: name === 'window' ? window : window[name], configurable: true, writable: true });
  for (const name of ['getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame'] as const) Object.defineProperty(globalThis, name, { value: window[name].bind(window), configurable: true });
  Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { value: true, configurable: true });
  const { createRoot } = await import('react-dom/client');
  const { ThemeProvider } = await import('../components/theme');
  const { FloatingController } = await import('../components/floating');
  const { RateHint } = await import('../components/rate-hint');
  let media: MediaState = { id: '1', title: '测试媒体', label: '测试媒体', host: 'example.com', kind: 'audio', paused: false, muted: false, volume: 1, maxVolume: maxGain, rate: 1, currentTime: 10, duration: 100, live: false, seekable: [{ start: 0, end: 100 }], pip: false, pipAvailable: false, pipBlock: 'audio', channel: 'stereo', channelAvailable: true };
  const sent: MediaCommand[] = [];
  let failChannel = false;
  const client: MediaClient = {
    async read() { return { enabled: true, host: 'example.com', selectedId: '1', media: [{ ...media }] }; },
    async command(_, value) {
      sent.push(value);
      if (value.type === 'channel' && failChannel) throw new Error('此媒体已被网页接管，无法切换声道。');
      if (value.type === 'channel') media = { ...media, channel: value.value };
      else if (value.type === 'volume') media = { ...media, volume: value.value, muted: false };
      else if (value.type === 'mute') media = { ...media, muted: !media.muted };
    },
    async select() {},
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
  const click = async (element: HTMLButtonElement) => { await act(async () => { element.click(); }); };
  const statuses = () => [...host.querySelectorAll('[role="status"]')].map(node => node.textContent ?? '');
  const channelCount = () => sent.filter(item => item.type === 'channel').length;
  try {
    await act(async () => { root.render(createElement(ThemeProvider, { store, children: createElement(Fragment, null, createElement(FloatingController, { client }), createElement(RateHint)) })); });
    const trigger = () => host.querySelector('[data-slot="popover-trigger"]')!;
    await act(async () => { trigger().dispatchEvent(new window.MouseEvent('click', { bubbles: true })); });
    const playback = host.querySelector('[role="group"][aria-label="播放"]');
    assert.ok(playback);
    assert.equal(playback.querySelectorAll('[role="radio"]').length, 0);
    const more = button('更多');
    assert.ok(more);
    assert.equal(more.getAttribute('aria-expanded'), 'false');
    assert.equal(more.getAttribute('aria-controls'), 'floating-more-panel');
    const panel = host.querySelector('#floating-more-panel');
    assert.ok(panel);
    assert.equal(panel.getAttribute('role'), 'group');
    assert.equal(panel.getAttribute('aria-label'), '更多');
    assert.equal(panel.hasAttribute('hidden'), true);
    assert.equal(host.textContent?.includes('记住此站点'), false);

    await click(more);
    assert.equal(button('更多')!.getAttribute('aria-expanded'), 'true');
    assert.equal(panel.hasAttribute('hidden'), false);
    const names = ['立体声', '单声道', '只听左声道', '只听右声道'];
    assert.deepEqual(names.map(name => button(name)?.getAttribute('aria-checked')), ['true', 'false', 'false', 'false']);
    assert.ok(names.every(name => button(name)?.disabled === false));
    assert.equal(host.querySelector('#floating-channel-hint') == null, true);

    await click(button('单声道')!);
    assert.equal(media.channel, 'mono');
    assert.equal(button('单声道')!.getAttribute('aria-checked'), 'true');
    assert.equal(button('立体声')!.getAttribute('aria-checked'), 'false');
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 30)); });
    assert.ok(statuses().includes('声道：单声道'));
    assert.deepEqual(settings.sitePrefs, {});
    assert.deepEqual(saves, []);

    await click(button('只听左声道')!);
    assert.equal(media.channel, 'left');
    await click(button('只听右声道')!);
    assert.equal(media.channel, 'right');
    await click(button('立体声')!);
    assert.equal(media.channel, 'stereo');
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 30)); });
    assert.ok(statuses().includes('声道：立体声'));
    const same = channelCount();
    await click(button('立体声')!);
    assert.equal(channelCount(), same, '已经是立体声时不再下发');

    const slider = host.querySelector('input[type="range"]')!;
    await act(async () => { slider.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, composed: true })); });
    assert.ok(media.volume > 1, '声道切回后音量仍可放大');
    assert.deepEqual(saves, []);

    await act(async () => { await new Promise(resolve => setTimeout(resolve, 1300)); });
    failChannel = true;
    const beforeFail = channelCount();
    await click(button('单声道')!);
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 30)); });
    assert.equal(channelCount(), beforeFail + 1);
    assert.equal(media.channel, 'stereo');
    assert.equal(button('单声道')!.getAttribute('aria-checked'), 'false');
    assert.ok(!statuses().includes('声道：单声道'));
    assert.ok((host.querySelector('[role="alert"]')?.textContent ?? '').includes('无法切换声道'));

    failChannel = false;
    media = { ...media, channel: 'stereo', channelAvailable: false, maxVolume: 1 };
    await click(button('静音')!);
    assert.ok(names.every(name => button(name)?.disabled === true));
    assert.equal(host.querySelector('#floating-channel-hint')?.textContent, '此媒体来自其他域名，无法切换声道。');
    const blocked = channelCount();
    await click(button('单声道')!);
    assert.equal(channelCount(), blocked, '不可用时不下发声道');
    assert.equal(media.channel, 'stereo');
    assert.ok(!statuses().includes('声道：单声道'));
    assert.deepEqual(settings.sitePrefs, {});
    assert.deepEqual(saves, []);
  } finally {
    await act(async () => { root.unmount(); });
    await window.happyDOM.close();
  }
});
