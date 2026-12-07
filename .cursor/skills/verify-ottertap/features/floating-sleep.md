# 音量药丸里的睡眠定时

展开页面边缘的音量药丸后，点「更多」，可以操作这一页的睡眠定时。药丸只做入口：开始走现有的 `sleep`，取消走 `sleepCancel`，再续走 `sleepExtend`。时长用设置里的「Shortcut sleep length」，和页内快捷键、扩展命令同一档，出厂 30 分钟。进行中再点开始不会出现，因为未开始只露开始，进行中只露取消和再续 15 分钟。

不做自定义分钟，也不把面板里的 15 / 30 / 45 / 60 和自定义框搬进药丸。不淡出、不关标签、不停别的标签。倒计时仍留在这个标签的顶层页面里，不写扩展存储，不新增权限。旁注倒计时仍由「Countdown while sleeping」决定，默认关；打开后，收起药丸能看见 `Sleep mm:ss`。

取消和再续的短说明用面板里已有的两句。开始和取消成功时，页面顶部仍是原来的 `Sleep {minutes} min` 和 `Sleep cancelled`。药丸不另发一份。

## Sub-features

- 收起。展开药丸后先看到播放、倍速和 `More`。`More` 的 `aria-expanded` 是 `false`。开始、取消、续时都不在可访问树里，也不在 `Playback` 那一组。没有 `Custom minutes`，也没有 `Pause in 15 minutes` 这类档位。
- 开始。打开 `More` 后只有 `Start the sleep timer at the default length`。点下去按当时的默认时长从现在起计时。出厂是 30 分钟，顶部字样是 `Sleep 30 min`。按钮换成 `Cancel sleep` 和 `Add 15 minutes`，开始不再出现。
- 旁注。设置里打开 `Countdown while sleeping` 后，收起药丸，入口旁注是 `Sleep mm:ss`，`data-kind="sleep"`。无障碍名仍是 `Sleep left` 加上同一时刻。
- 续时。点 `Add 15 minutes`，`#floating-sleep-feedback` 是 `Added 15 minutes.`。旁注剩余大约增加 15 分钟。播放、音量不变。
- 取消。点 `Cancel sleep`，反馈是 `Sleep cancelled. Playback is unchanged.`，顶部字样是 `Sleep cancelled`。倒计时消失，旁注回到音量。播放不变。
- 默认时长。把「Shortcut sleep length」改成 15 分钟后，不刷新页面，下一次开始是 `Sleep 15 min`，旁注大约 15 分钟。面板里的四档和自定义分钟还在。
- 无媒体。`/silent` 上没有音量药丸，因此不能从药丸开始。弹出面板的月亮仍是原来的不可用，说明仍是 `No media to pause on this page.`。若开始被拒绝成这一句，药丸里 `#floating-sleep-hint` 用和声道、镜像相同的短说明，按钮不可用，不出现取消和续时。
- 不进存储。`sitePrefs` 保持为空。`floatingPosition` 与旅程开始时相同。存储文本里没有 `sleepAt`。没有新的存储键，权限仍是 `["storage"]`。

## How to get to it (user POV)

1. 打开正在播放的视频，点页面边缘的小獭。
2. 点 `More`，再点 `Start the sleep timer at the default length`。
3. 收起药丸。若打开了睡眠旁注，旁边出现剩余时间。
4. 再打开 `More`，点 `Add 15 minutes` 或 `Cancel sleep`。

## Driving it with Playwright

```bash
node .cursor/skills/verify-ottertap/scripts/session.mjs drive floating-sleep
```

会话已经 `launch` 且 `doctor` 通过之后跑。改过 `scripts/session.mjs` 要先 `cleanup` 再 `launch`。它会打开睡眠旁注，并把默认时长临时改成 15 分钟。成功结束时两样都改回去，并取消定时。中途失败要 `cleanup` 再 `launch`。

1. 权限仍是 `["storage"]`。设置里 `Countdown while sleeping` 打开，`Shortcut sleep length` 仍是 `30 min`。
2. `/long` 设成循环并播放。记下 `floatingPosition`。展开药丸。`Playback` 里没有睡眠按钮，`More` 收着。点开 `More`。只有开始，没有取消、续时、档位和自定义分钟。截 `pill-start.png`。
3. 点开始。顶部字样是 `Sleep 30 min`。`More` 里换成取消和续时。截 `pill-running.png`。弹出面板倒计时约 30 分钟，打开后仍有四个档位和自定义分钟。截 `popup-presets.png`。
4. 收起药丸。旁注匹配 `Sleep mm:ss`，大约 30 分钟。截 `note-countdown.png`。另一标签的 `/video` 仍在播，这个标签也没关。
5. 再打开 `More`，点 `Add 15 minutes`。反馈是 `Added 15 minutes.`。截 `pill-extended.png`。收起后旁注大约多了 15 分钟。截 `note-extended.png`。音量和播放不变。
6. 点 `Cancel sleep`。反馈是 `Sleep cancelled. Playback is unchanged.`，顶部字样是 `Sleep cancelled`。截 `pill-cancelled.png`。旁注回到音量。截 `note-restored.png`。视频仍在播。
7. 设置里把默认时长改成 `15 min`。回到页面再开始，不刷新，顶部字样是 `Sleep 15 min`，旁注大约 15 分钟。截 `note-15.png`。取消。
8. 打开 `/silent`。没有音量药丸。弹出面板说明仍是 `No media to pause on this page.`，没有档位。截 `silent-page.png` 和 `silent-popup.png`。
9. 旁注开关关回去，默认时长回到 30。`sitePrefs` 为空，`floatingPosition` 不变，存储里没有 `sleepAt`，没有新键。

成功时 `state.json` 的 `ok` 为 `true`。证据在 `/opt/cursor/artifacts/verify-ottertap/floating-sleep/`：`pill-start.png`、`pill-running.png`、`popup-presets.png`、`note-countdown.png`、`pill-extended.png`、`note-extended.png`、`pill-cancelled.png`、`note-restored.png`、`note-15.png`、`silent-page.png`、`silent-popup.png`、`state.json`、`transcript.txt`。

按默认分钟开始、进行中只露取消和续时、续时不加自定义分钟、无媒体说明、不写设置，由 `tests/floating-sleep.test.ts` 覆盖。到点暂停、面板档位和自定义分钟仍由 `drive sleep-timer` 锁住。

## Gotchas

- 开始和取消的页内字样大约一秒后消失。截图要在字样出现后马上拍。续时没有第二份页内字样，短说明留在 `#floating-sleep-feedback`。
- 按钮在「更多」的浮层里，可能要滚进浮层才看得见。浮层盖住播放那一排。`More` 收着时这些按钮不在可访问树里。
- 旁注默认关闭。这一程会打开它，否则收起药丸看不到倒计时。倒计时大约每 700 毫秒从页面读一次，秒数在本地往下走。
- 弹出面板打开时会变成当前标签的控制对象。看完档位要关掉面板，再回到夹具页。
- 这一程会写 profile。成功时 `floatingSleepNote` 回到 `false`，`sleepDefaultMinutes` 回到 30，定时已取消。失败时先 `cleanup`。
