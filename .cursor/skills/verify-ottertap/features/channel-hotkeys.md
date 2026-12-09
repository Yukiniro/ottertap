# 声道可绑定页内快捷键与扩展命令

设置页「Keyboard shortcuts」里有一条动作 `Switch to the next channel mode`（切换到下一档声道）。页内键和扩展命令列表各有一行，默认都不占键。绑上之后不必打开单键模式。按一下走一档：立体声 → 单声道 → 只听左声道 → 只听右声道 → 回到立体声。和弹出面板、音量药丸里的「更多」是同一条声道切换，不另做四个独立命令。

输入框或可编辑区域聚焦时，这个页内键不触发，扩展命令这时也不切换。成功时页面顶部的短提示和倍速、镜像同一块字样，文案是 `Channels: Mono` 这种当前声道。失败用原来的跨域、被接管或需要先点击网页的说明，不显示成功字样。没打开「记住此站点」时不写入站点记忆。已经记住的站点会跟着更新这一档，和面板改声道相同。

## Sub-features

- 改键。页内快捷键里有 `Switch to the next channel mode`。没绑定时按钮写 `Not set`。点一下再按新键，已打开的网页立即生效。
- 冲突和恢复。录到已经被占用的键时，提示和现有改键一样，写明被谁占用，并且不保存。空着的键不算占用。`Restore default keys` 把这一项收回 `Not set`，其它默认键不动。
- 扩展命令。`channel-next` 出现在扩展快捷键列表和 `chrome.commands.getAll()` 里，说明是 `Switch to the next channel mode`，没有 `suggested_key`。建议键仍是原来四个。页内绑了键之后，扩展命令的快捷键仍是空的。
- 页内循环。绑了键之后，在左右声道不同的音色上按这个键，短提示依次是 `Channels: Mono`、`Channels: Left channel only`、`Channels: Right channel only`、`Channels: Stereo`。弹出面板的声道按钮跟着变。全屏时同一键仍能再走一档。
- 输入框。焦点在文本框里时，这个键交给网页，不切换声道，也不弹出说明。
- 不支持。跨域且没有 CORS 的媒体上，按键后的短句是 `This media is from another site, so its channels cannot be changed.`，不出现成功字样，弹出面板仍停在立体声并禁用。
- 导出导入。导出的设置带上 `keybinds.channelNext`。恢复默认后这一项回到未绑定。把刚才的文件导入，键回来，再按又能切换。

## How to get to it (user POV)

1. 打开 `chrome-extension://<extensionId>/options.html#shortcuts`。扩展快捷键和页内快捷键里的 `Switch to the next channel mode` 都是 `Not set`。`Restore default keys` 是灰的。
2. 给页内这一项录一个键。如果录到已经用于逐帧的 `,`，出现占用提示，键不变。换一个没人用的键，例如 `C`。再去给水平镜像录 `C`，会提示已被这条声道动作占用。
3. 打开左右声道不同的音频，不打开单键模式。按 `C`，听到下一档，页面上方短暂出现当前声道。再按，继续循环，直到回到立体声。全屏时再按一次，仍会换档。
4. 点进页面上的文本框再按 `C`，字打进文本框，声道不变。
5. 打开跨域且没有 CORS 的音频，按 `C`。页面上方是原来的跨域说明，声道仍是立体声。
6. 导出设置，点 `Restore default keys`，`C` 不再切换。把文件导入，`C` 又能切换。

## Driving it with Playwright

```bash
node .cursor/skills/verify-ottertap/scripts/session.mjs drive channel-hotkeys
```

会话已经 `launch` 且 `doctor` 通过之后跑。它会改写 profile，成功时把键位恢复成默认。同一会话只能跑一次，不要接在改过键位的旅程后面。

1. 从 service worker 读清单和 `chrome.commands.getAll()`。`channel-next` 没有 `suggested_key`，快捷键为空，说明是 `Switch to the next channel mode`。建议键仍是 `play-pause`、`skip-back`、`skip-forward`、`mute`。权限仍只有 `storage`。
2. 打开设置页 `#shortcuts`。扩展列表这一行是 `Not set`，页内按钮也是 `Not set`，`Restore default keys` 禁用，单键模式仍关，没有占用提示。截 `settings-unbound.png`。
3. 给 `Switch to the next channel mode` 录 `,`，冲突文案与现网改键一致，不保存。截 `settings-conflict.png`。再录 `C`。给 `Mirror horizontally` 录 `C`，提示已被这条声道动作占用，然后按 Esc 取消。单键模式仍关。截 `settings-bound.png`。扩展命令 `channel-next` 的快捷键仍是空的。
4. 打开 `/stereo`。单键模式关着时 `K` 不改变播放。`C` 依次走到单声道、只听左、只听右、立体声。每一步页面短提示是对应的 `Channels: …`。第一步截 `fixture-mono.png`。浏览器允许全屏时，在全屏里再按一次并截 `fixture-fullscreen.png`，然后退出全屏，后面的档位接着数。结束时弹出面板声道按钮是 `Channels: Stereo` 且未禁用。
5. 焦点放进文本框，输入几个字，再按 `C`。字符留在文本框里，不出现声道说明。截 `fixture-typing.png`。
6. 打开 `/cross`，按 `C`。短句是跨域那一句，没有 `Channels:` 成功字样。弹出面板按钮仍是 `Channels: Stereo`、禁用，说明与页内相同。截 `fixture-cross.png`。
7. 导出设置。文件里 `keybinds.channelNext` 是 `c`，`toggle` 仍是 `k`。点 `Restore default keys` 后 `C` 不再切换。把文件导入，`C` 再次走到单声道并出现短提示。再恢复默认。截 `settings-restored.png`。全程没有打开记住此站点，`sitePrefs` 仍是空对象，也没有新的存储键。

成功时 `state.json` 的 `ok` 为 `true`。证据在 `/opt/cursor/artifacts/verify-ottertap/channel-hotkeys/`：`settings-unbound.png`、`settings-conflict.png`、`settings-bound.png`、`fixture-mono.png`、`fixture-typing.png`、`fixture-cross.png`、`settings-restored.png`、`export.json`、`state.json`、`transcript.txt`。全屏可用时还有 `fixture-fullscreen.png`。

无头 Chromium 的按键不会派发扩展命令。两条路径都按当前声道发送下一档 `{ type: 'channel' }`、失败短句与面板那三句相同、输入框聚焦或没有媒体时不发送、没记住的站点不写存储，由 `tests/channel-hotkeys-background.test.ts` 覆盖。默认不占键、空键不算冲突、循环顺序、八语文案、导出导入和按住不连发，由 `tests/channel-hotkeys.test.ts` 覆盖。

## Gotchas

- 不要给扩展命令 `channel-next` 加 `suggested_key`。四个名额已经占满。也不要拆成四个独立命令。
- 空字符串表示未绑定。冲突检测要跳过它，否则和其它未绑定的动作会被当成互相占用，整组键位被打回默认。
- 这一项不要求单键模式。没绑定的键不会拦截页面。
- 短提示用的是切换之后的那一档，文案与音量药丸成功时的 `channelModeLabel` 相同。失败不显示这一句。
- `/stereo` 是 `data:` 音频，可以改声道。`/cross` 指向 `https://cdn.ottertap.test/tone.wav`，响应不带 CORS。不要改成同源。
- 全屏用文档全屏。无头浏览器拒绝时，页内键在普通页面上的循环仍然要成立，并记在 transcript 里。
- 设置页地址是 `chrome-extension://<extensionId>/options.html#shortcuts`。
