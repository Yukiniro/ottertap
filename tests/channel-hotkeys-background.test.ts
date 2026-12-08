import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mock, test } from 'node:test';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { defineBackground } from 'wxt/utils/define-background';
import { readFlatMessages } from '../lib/message-catalog';
import { defaultSettings, type MediaCommand } from '../lib/types';

const settingsKey = 'ottertap-settings-v1';

const messages = readFlatMessages(readFileSync(new URL('../locales/zh_CN.yml', import.meta.url), 'utf8'));

test('页内声道键和扩展命令走同一条循环，失败说明与面板相同，已记住的站点跟着更新', async () => {
  Object.defineProperty(globalThis, 'browser', { value: fakeBrowser, configurable: true });
  const getMessage = fakeBrowser.i18n.getMessage;
  fakeBrowser.i18n.getMessage = (name: string) => messages[name] ?? '';
  Object.defineProperty(globalThis, 'defineBackground', { value: defineBackground, configurable: true });
  const listeners: Array<(command: string, tab?: { id?: number; url?: string }) => Promise<unknown> | void> = [];
  const commands = fakeBrowser.commands as { onCommand: { addListener(callback: (command: string, tab?: { id?: number; url?: string }) => Promise<unknown> | void): void } };
  const original = commands.onCommand;
  commands.onCommand = { addListener(callback) { listeners.push(callback); } };
  await fakeBrowser.windows.create({ focused: true });
  const tab = await fakeBrowser.tabs.create({ url: 'https://example.com/watch', active: true });
  let media = [{ id: '1', kind: 'audio', paused: false, muted: false, volume: 1, maxVolume: 1, rate: 1, channel: 'stereo', channelAvailable: true }];
  let typing = false;
  let reject = '';
  const attempts: MediaCommand[] = [];
  const hints: string[] = [];
  const sendMessage = mock.method(fakeBrowser.tabs, 'sendMessage', async (_tabId: number, message: { type: string; command?: MediaCommand; key?: string }) => {
    if (message.type === 'snapshot') return { media, typing };
    if (message.type === 'actionHint') { hints.push(message.key ?? ''); return { ok: true }; }
    if (message.type === 'command' && message.command) {
      attempts.push(message.command);
      if (message.command.type === 'channel' && reject) return { error: reject };
      if (message.command.type === 'channel') media = [{ ...media[0]!, channel: message.command.value }];
    }
    return { ok: true };
  });
  const stored = async () => ((await fakeBrowser.storage.local.get(settingsKey))[settingsKey] as { sitePrefs?: Record<string, { volume?: number; channel?: string }> } | undefined)?.sitePrefs;
  try {
    await fakeBrowser.storage.local.set({ [settingsKey]: { ...defaultSettings, sitePrefs: { 'example.com': { volume: .5 } } } });
    const background = await import('../entrypoints/background');
    background.default.main();
    const fire = (name: string) => Promise.all(listeners.map(listener => listener(name, { id: tab.id, url: 'https://example.com/watch' })));
    const sender = { id: fakeBrowser.runtime.id, tab, frameId: 0 };
    const hotkey = () => new Promise<{ handled?: boolean; error?: string }>(resolve => {
      void fakeBrowser.runtime.onMessage.trigger({ namespace: 'ottertap', type: 'hotkey', action: { type: 'channel' } }, sender, resolve);
    });

    await fire('channel-next');
    assert.deepEqual(attempts.at(-1), { type: 'channel', value: 'mono' });
    assert.equal(hints.at(-1), 'channelMode:mono');
    assert.deepEqual(await stored(), { 'example.com': { volume: .5, channel: 'mono' } });
    const page = await hotkey();
    assert.equal(page.handled, true);
    assert.deepEqual(attempts.at(-1), { type: 'channel', value: 'left' });
    assert.equal(hints.at(-1), 'channelMode:left');
    await hotkey();
    assert.deepEqual(attempts.at(-1), { type: 'channel', value: 'right' });
    assert.equal(hints.at(-1), 'channelMode:right');
    await hotkey();
    assert.deepEqual(attempts.at(-1), { type: 'channel', value: 'stereo' });
    assert.equal(hints.at(-1), 'channelMode:stereo');
    assert.deepEqual(await stored(), { 'example.com': { volume: .5 } }, '切回立体声删掉声道字段');

    const reasons = ['channelCrossOrigin', 'channelTakenOver', 'channelNeedsGesture'] as const;
    for (const key of reasons) {
      reject = messages[key] ?? '';
      const before = (await stored())?.['example.com'];
      await hotkey();
      assert.equal(hints.at(-1), key, key);
      assert.deepEqual((await stored())?.['example.com'], before, '失败不改已记住的声道');
    }
    reject = 'frame send failed';
    const hinted = hints.length;
    const sent = attempts.length;
    const refused = await hotkey();
    assert.equal(typeof refused.error, 'string');
    assert.equal(attempts.length, sent + 1);
    assert.equal(hints.length, hinted, '面板没有的错误不另做说明');

    reject = '';
    typing = true;
    const blocked = attempts.length;
    await fire('channel-next');
    const typed = await hotkey();
    assert.equal(typed.handled, false);
    assert.equal(attempts.length, blocked, '输入框聚焦时页内键和扩展命令都不切换声道');
    await fire('play-pause');
    assert.deepEqual(attempts.at(-1), { type: 'pause' }, '其它扩展命令仍可在输入时执行');

    typing = false;
    media = [];
    const withoutMedia = attempts.length;
    await hotkey();
    await fire('channel-next');
    assert.equal(attempts.length, withoutMedia, '没有媒体时不发送');

    media = [{ id: '1', kind: 'audio', paused: false, muted: false, volume: 1, maxVolume: 1, rate: 1, channel: 'stereo', channelAvailable: true }];
    await fakeBrowser.storage.local.set({ [settingsKey]: { ...defaultSettings, sitePrefs: {} } });
    await hotkey();
    assert.deepEqual(attempts.at(-1), { type: 'channel', value: 'mono' });
    assert.deepEqual(await stored(), {}, '没记住此站点时不写入声道');
  } finally {
    commands.onCommand = original;
    fakeBrowser.i18n.getMessage = getMessage;
    sendMessage.mock.restore();
    fakeBrowser.reset();
  }
});
