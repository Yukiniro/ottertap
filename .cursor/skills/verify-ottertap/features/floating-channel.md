# 音量药丸里的声道

展开页面边缘的音量药丸后，点「更多」，可以在立体声、单声道、只听左声道、只听右声道之间切换。规则和弹出面板相同：可与音量放大叠在同一条 Web Audio 链路上；跨域且没有 CORS 时四个选项都禁用，说明句与 `channelCrossOrigin` 相同。成功时页面顶部出现和倍速提示同一块字样，文案是 `Channels: Mono` 这种 `channelModeLabel`。没有点过「记住此站点」时，不会因此写入站点记忆，药丸里也没有那个开关。

声道不放在播放那一排。收纳壳是 `data-slot="floating-more"`：按钮名是 `More`，`aria-expanded` 控制 `floating-more-panel`。面板是 `group`，名字也是 `More`。声道是里面的 `radiogroup`，名字是 `Channels`，四项是 `radio`，文案与弹出面板菜单去掉 `Channels: ` 前缀后相同。

## Sub-features

- 收起。展开药丸后先看到播放、倍速和 `More`。`More` 的 `aria-expanded` 是 `false`。四个声道选项不在可访问树里，也不在 `Playback` 那一组。
- 切换。打开 `More` 后，`Stereo` 为选中。点 `Mono`、`Left channel only`、`Right channel only`，再点回 `Stereo`。每次成功，顶部状态变成对应的 `Channels: …`，并且输出电平跟着变。还没选过非立体声时，媒体没有被 `createMediaElementSource` 占住。选过之后切回立体声，电平回到左右不同，链路留在那里，和弹出面板一样。
- 叠加放大。停在单声道时，音量滑块可以超过 100%。放到 200% 后，两侧电平约为 100% 单声道的两倍，峰值不超过满幅。
- 与面板一致。药丸改成单声道后，弹出面板的声道按钮是 `Channels: Mono`，且未禁用。
- 跨域。`/cross` 的音频来自另一个源，不带 `crossorigin`。打开 `More` 后四项禁用，`#floating-channel-hint` 为 `This media is from another site, so its channels cannot be changed.`。输出链路不建立。弹出面板的 `#channel-hint` 是同一句，按钮同样禁用。
- 不记住。整段旅程不出现 `Remember this site`。`sitePrefs` 保持为空。`floatingPosition` 与旅程开始时相同。

## How to get to it (user POV)

1. 打开左右声道不同的音频，点页面边缘的小獭。
2. 点音量条旁边的 `More`，再点 `Mono` 或某一侧。
3. 听到两侧变成同一种声音，页面上方短暂出现当前声道。

## Driving it with Playwright

```bash
node .cursor/skills/verify-ottertap/scripts/session.mjs drive floating-channel
```

会话已经 `launch` 且 `doctor` 通过之后跑。它不改 profile。夹具 `/stereo` 是一段左右不同的循环音色；`/cross` 指向 `https://cdn.ottertap.test/tone.wav`，响应不带 CORS。不要改用静音单声道夹具来假装电平对了。

1. 打开 `/stereo`，等浮动入口。记下 `floatingPosition`。展开药丸后再记入口的屏幕位置。`Playback` 里没有声道单选，`More` 收着。截 `pill-before.png`。
2. 点 `More`。`Stereo` 选中且可点，没有 `#floating-channel-hint`。点药丸里的 `Play`，开始播放。此时还没有输出链路。
3. 点 `Mono`。顶部状态是 `Channels: Mono`，两侧电平接近，并高于静音。截 `pill-mono.png`。再点 `Left channel only`、`Right channel only`、`Stereo`。切回立体声时电平回到左右不同。
4. 再点 `Mono`，把音量滑块放到 200%（`End`）。电平约为刚才单声道的两倍，峰值不超过 1。截 `pill-boost.png`。
5. 打开弹出面板。声道按钮是 `Channels: Mono`，未禁用。关掉面板。
6. `sitePrefs` 仍为空，`floatingPosition` 与展开前相同，入口屏幕位置与展开后相同，存储里没有新键。
7. 打开 `/cross`，等 `#media` 的地址落到 cdn。展开药丸，点 `More`。四项禁用，说明句与弹出面板 `#channel-hint` 相同。媒体仍未被占住，也没有 `Channels: Mono` 这种成功字样。截 `pill-cross.png`。

成功时 `state.json` 的 `ok` 为 `true`。证据在 `/opt/cursor/artifacts/verify-ottertap/floating-channel/`：`pill-before.png`、`pill-mono.png`、`pill-boost.png`、`pill-cross.png`、`state.json`、`transcript.txt`。

按钮收在「更多」里、下发 `{ type: 'channel' }`、成功才出短提示、失败或禁用时不改声道也不出成功字样、不写设置，由 `tests/floating-channel.test.ts` 覆盖。电平与弹出面板那三条仍由 `e2e/smoke.spec.ts` 锁住。

## Gotchas

- 提示大约一秒后消失。截图要在 `Channels: Mono` 出现后马上拍。
- 电平要在药丸里的 `Play` 开始播放之后读。暂停时的 analyser 接近静音，不能用来证明声道。
- `/stereo` 是 `data:` 音频，可以改声道。`/cross` 是另一个源且没有 CORS；夹具没配好就应失败，不要改成同源。
- 默认立体声不要预先把媒体接进 Web Audio。
- 声道单选在「更多」的浮层里，角色是 `radio`，不是弹出面板里的 `menuitemradio`。
- 这条旅程不写 profile。
