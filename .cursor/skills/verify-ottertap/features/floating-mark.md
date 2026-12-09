# 音量药丸里的进度标记

展开页面边缘的音量药丸后，点「更多」，可以给当前选中的媒体设标记，再跳回那一个时刻。规则和弹出面板相同：只留在这一页的这一条媒体上，用元素上的那一个时间点，不写入扩展存储，也不做多个标记。再设一次，只保留新的时间。清除标记仍只在弹出面板，药丸里没有清除标记。没有已存接着看进度时，也不出现「跳到接着看」。有进度时那是另一条入口，名称与「跳到标记」不同。

成功时页面顶部出现和倍速提示同一块字样，文案是 `Marked` 或 `Back to mark`。这条短提示由标记指令本身带出，和弹出面板、页内键、扩展命令是同一条，药丸不另发一次。还没有标记时，`Jump to mark` 禁用，进度不动，也不出现 `Back to mark`。直播或不能跳转时，两个按钮都禁用，说明与 `markUnavailable` 相同。

两个按钮不放在播放那一排。它们在已有的 `data-slot="floating-more"` 里，水平镜像下面，并排一行，免得把声道顶出药丸。按钮名仍是 `More`。设标记的无障碍名是 `Set mark`，跳到标记是 `Jump to mark`。

## Sub-features

- 收起。展开药丸后先看到播放、倍速和 `More`。`More` 的 `aria-expanded` 是 `false`。设标记和跳到标记不在可访问树里，也不在 `Playback` 那一组。没有 `Clear mark`。`More` 收着时也看不见 `Jump to the resume point`。
- 设标记。打开 `More` 后，`Set mark` 可点，`Jump to mark` 禁用。点设标记后进度停在设下的时间，状态是 `Mark at {time}`，顶部字样是 `Marked`。弹出面板的同一标记也在，清除仍在面板上可点。
- 跳到标记。把进度拨走，再点 `Jump to mark`，顶部字样是 `Back to mark`，进度回到设下的时间。
- 换媒体。`/feed` 上只给当前选中的那一条设标记。点 `Next media` 后，新的那条没有标记，跳转禁用，进度不跟着变。回到刚才那一条，标记还在。
- 关标签。关掉这个标签再打开，新的媒体没有标记，跳转禁用。
- 不可用。`/unseekable` 上两个按钮禁用，`#floating-mark-status` 与 `markUnavailable` 一致。点设标记不改进度，也不出现 `Marked`。
- 不进存储。整段旅程不出现 `Remember this site`。`sitePrefs` 保持为空。`floatingPosition` 与旅程开始时相同。存储文本里没有 `"mark"`。没有新的存储键。

## How to get to it (user POV)

1. 打开带视频的页面，点页面边缘的小獭。
2. 点 `More`，再点 `Set mark`。
3. 页面上方短暂出现 `Marked`。把进度往前拨，再点 `Jump to mark`，回到刚才的时刻，上方出现 `Back to mark`。

## Driving it with Playwright

```bash
node .cursor/skills/verify-ottertap/scripts/session.mjs drive floating-mark
```

会话已经 `launch` 且 `doctor` 通过之后跑。它不改 profile。夹具 `/long`、`/feed` 和 `/unseekable` 与进度标记那条相同。

1. 打开 `/long`，暂停在 12 秒。记下 `floatingPosition`。展开药丸。`Playback` 里没有设标记和跳到标记，`More` 收着。药丸里没有 `Clear mark`。`More` 收着时看不见 `Jump to the resume point`。点开 `More`。`Set mark` 可点，`Jump to mark` 禁用，没有说明句。若这一页没有接着看账本，也不出现 `Jump to the resume point` 和 `Clear the resume point`；若暂停已经写进账本，这两个按钮可以出现，名称必须与 `Jump to mark` 不同。截 `pill-before.png`。
2. 点 `Set mark`。进度仍约 12 秒。顶部状态是 `Marked`。`#floating-mark-status` 是 `Mark at 00:12`。截 `pill-set.png`。弹出面板能看到同一标记，`Clear mark` 可点。
3. 收起 `More`，点 `Forward 10 seconds`，进度大约到 22 秒。再打开 `More`，点 `Jump to mark`。顶部状态是 `Back to mark`，进度回到约 12 秒。截 `pill-jump.png`。
4. 关掉这个标签，新开 `/long` 并停在 12 秒。药丸里跳转禁用，没有标记。弹出面板也没有标记。
5. 打开 `/feed`，暂停两条。给当前选中的那一条设标记，另一条的进度不变。点 `Next media` 后，新的那条跳转禁用。截 `feed-other.png`。回到刚才那一条，把进度拨走再跳，只拉回原来那一条。
6. 打开 `/unseekable`。两个按钮禁用，说明句与弹出面板 `#progress-mark-status` 相同。点不到，进度不变，没有 `Marked`。截 `unseekable.png`。
7. `sitePrefs` 仍为空，`floatingPosition` 与开始时相同，存储里没有 `"mark"`，也没有新键。

成功时 `state.json` 的 `ok` 为 `true`。证据在 `/opt/cursor/artifacts/verify-ottertap/floating-mark/`：`pill-before.png`、`pill-set.png`、`pill-jump.png`、`feed-other.png`、`unseekable.png`、`state.json`、`transcript.txt`。

下发 `{ type: 'mark', action: 'set' | 'jump' }`、无标记或不能跳时不下发、换条不串标记、不写设置、组件不另发短提示，由 `tests/floating-mark.test.ts` 覆盖。画面上的时间点和弹出面板那条仍由 `drive progress-mark` 锁住。

## Gotchas

- 提示大约一秒后消失。截图要在 `Marked` 或 `Back to mark` 出现后马上拍。
- 按钮在「更多」的浮层里。浮层盖住播放那一排，所以快进或换媒体前先把 `More` 收起。`More` 收着时这两个按钮不在可访问树里。
- 短提示来自标记指令，不是药丸自己派发的第二份。失败、禁用或还没有标记时不出成功字样。
- 标记记在媒体元素上。关掉标签就没了。换走再换回来，已经设过的那一条还在。
- 这条旅程不写 profile。
- 暂停长视频会写入接着看。展开「更多」后，有账本条目就允许「跳到接着看」和「清除接着看」出现，没有条目则必须不出现。这两项的跳回和清除由 `drive floating-resume` 锁住。
