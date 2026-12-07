# 音量药丸里的水平镜像

展开页面边缘的音量药丸后，点「更多」，可以开关当前选中视频的水平镜像。规则和弹出面板相同：只翻转这一条视频的画面，用元素上的 `scale: -1 1` 和 `data-ottertap-mirror`，不改 `transform`、布局盒子、音量、静音、倍速和进度。不写入「记住此站点」。换到另一条媒体时，那一条默认不镜像；已经翻转过的那一条还保持翻转。音频没有画面，开关禁用，说明与 `mirrorUnavailableAudio` 相同。成功时页面顶部出现和倍速提示同一块字样，文案是 `Mirror on` 或 `Mirror off`。这条短提示由镜像指令本身带出，和弹出面板、页内键、扩展命令是同一条，药丸不另发一次。

开关不放在播放那一排。它在已有的 `data-slot="floating-more"` 里，声道单选下面。按钮名仍是 `More`。开关的无障碍名是 `Mirror horizontally`，角色是 `switch`。

## Sub-features

- 收起。展开药丸后先看到播放、倍速和 `More`。`More` 的 `aria-expanded` 是 `false`。水平镜像开关不在可访问树里，也不在 `Playback` 那一组。
- 开启。打开 `More` 后开关默认关。点开后当前视频水平翻转，顶部状态是 `Mirror on`，弹出面板的同一开关也是开。
- 关闭。再点一次，画面恢复，顶部状态是 `Mirror off`，弹出面板的开关也是关。
- 换媒体。`/feed` 上只翻转当前选中的那一条。点药丸里的 `Next media` 后，新的那条开关是关的，画面不翻转，刚才那一条仍翻转。回到刚才那一条，开关重新为开。弹出面板跟着同一条。
- 音频。`/audio` 上开关禁用，`#floating-mirror-hint` 为 `Audio has no picture, so it cannot be mirrored.`。点不到，音频元素没有翻转标记，也没有 `Mirror on`。弹出面板的 `#mirror-hint` 是同一句。
- 不进站点记忆。整段旅程不出现 `Remember this site`。`sitePrefs` 保持为空。`floatingPosition` 与旅程开始时相同。没有新的存储键。

## How to get to it (user POV)

1. 打开带视频的页面，点页面边缘的小獭。
2. 点 `More`，再点 `Mirror horizontally`。
3. 画面左右对调，页面上方短暂出现 `Mirror on`。再点一次恢复。

## Driving it with Playwright

```bash
node .cursor/skills/verify-ottertap/scripts/session.mjs drive floating-mirror
```

会话已经 `launch` 且 `doctor` 通过之后跑。它不改 profile。夹具 `/video`、`/feed`、`/audio` 与水平镜像那条相同。

1. 打开 `/video`，等浮动入口。记下 `floatingPosition`。展开药丸。`Playback` 里没有这个开关，`More` 收着，开关不在可访问树里。点开 `More`。开关关着，没有 `#floating-mirror-hint`。截 `pill-before.png`。
2. 点开开关。当前视频水平翻转，音量、倍速、进度、布局盒子和 `transform` 不变。顶部状态是 `Mirror on`。截 `pill-on.png`。弹出面板的开关是开。
3. 再点一次。画面恢复，顶部状态是 `Mirror off`。弹出面板的开关是关。
4. 打开 `/feed`，暂停两条。只翻转当前选中的那一条，另一条不变。收起 `More` 后点 `Next media`，再打开 `More`。新的那条开关关着、画面不翻转，刚才那一条仍翻转。截 `feed-other.png`。弹出面板标题是新的那条，开关关着。再收起并点 `Next media` 回到刚才那一条，药丸和面板的开关都是开。
5. 打开 `/audio`。开关禁用，说明句与弹出面板 `#mirror-hint` 相同。点不到，元素没有翻转标记，没有 `Mirror on`。截 `audio-disabled.png`。
6. `sitePrefs` 仍为空，`floatingPosition` 与开始时相同，存储里没有新键。

成功时 `state.json` 的 `ok` 为 `true`。证据在 `/opt/cursor/artifacts/verify-ottertap/floating-mirror/`：`pill-before.png`、`pill-on.png`、`feed-other.png`、`audio-disabled.png`、`state.json`、`transcript.txt`。

下发 `{ type: 'mirror' }`、音频不下发、换条不把新目标标成已镜像、不写设置、组件不另发短提示，由 `tests/floating-mirror.test.ts` 覆盖。画面翻转和弹出面板那条仍由 `drive horizontal-mirror` 锁住。

## Gotchas

- 提示大约一秒后消失。截图要在 `Mirror on` 出现后马上拍。
- 开关在「更多」的浮层里。浮层盖住播放那一排，所以换媒体前先把 `More` 收起。`More` 收着时开关不在可访问树里。
- 短提示来自镜像指令，不是药丸自己派发的第二份。失败或禁用时不出 `Mirror on`。
- 镜像记在视频元素上。换走再换回来，已经翻转的那一条仍是翻转的。
- 这条旅程不写 profile。
