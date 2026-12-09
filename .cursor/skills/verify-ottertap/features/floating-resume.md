# 音量药丸里的接着看

展开页面边缘的音量药丸后，点「更多」。仅当当前选中的媒体在接着看账本里已有进度时，出现「跳到接着看」和「清除接着看」。没有进度时这两个按钮不渲染，不占位。规则和弹出面板相同：跳回走 `{ type: 'resume', action: 'jump' }`，落到上次进度减三秒；清除走 `{ type: 'resume', action: 'clear' }`，只删这一条。跳回成功时页面顶部短暂显示和面板相同的 `Resuming from mm:ss`。药丸不另发一份。

不改自动跳回开关。不把本页的进度标记写进扩展存储。不新开存储键，不新增权限。账本仍是 `ottertap-resume-v1:`。

与「跳到标记」并排时，名称和落点都不同。跳到标记回到这一页这一条上刚设的时刻；跳到接着看回到账本里的时刻。清除接着看之后，标记还在。

## Sub-features

- 无进度。短片，或长视频还没写入账本时，打开 `More` 也没有 `Jump to the resume point` 和 `Clear the resume point`。它们不在 `Playback` 那一组。`More` 收着时也不在可访问树里。
- 有进度。暂停写入之后，两个按钮出现。跳转的 `title` 是 `Jump to the resume point · mm:ss`。不能跳转时跳转禁用，清除仍在。
- 跳回。点跳转后进度落到所存时刻减三秒，顶部字样是 `Resuming from mm:ss`。入口还在，因为这一条没被清掉。
- 不和标记混。旁边可以同时有 `Jump to mark`。先设标记再跳到接着看，进度去接着看的时刻，标记状态不变。再点 `Jump to mark`，只回到标记。两个名称不同。
- 清除。点 `Clear the resume point` 后两个按钮消失，账本里这一条没了。不出现 `Resuming from`。标记还在。关掉标签再打开，不再自动跳回，入口仍不出现。
- 不改开关。`resumeJump` 仍是开。`sitePrefs` 为空。`floatingPosition` 不变。没有新的存储键，权限仍是 `["storage"]`。

## How to get to it (user POV)

1. 打开长视频，看到上次看到的位置已经记下。
2. 点页面边缘的小獭，再点 `More`。
3. 点 `Jump to the resume point`，画面回到上次位置附近，上方出现 `Resuming from mm:ss`。
4. 记错了就点 `Clear the resume point`。两个按钮消失。下次打开这一页不会再自动跳回去。

## Driving it with Playwright

```bash
node .cursor/skills/verify-ottertap/scripts/session.mjs drive floating-resume
```

会话已经 `launch` 且 `doctor` 通过之后跑。改过 `scripts/session.mjs` 要先 `cleanup` 再 `launch`。它会写入然后清掉 `ottertap-resume-v1:` 下这一条。不改 `resumeJump`。中途失败要 `cleanup` 再 `launch`。

1. 权限仍是 `["storage"]`。记下 `floatingPosition` 和设置文本。`resumeJump` 为开。
2. 打开 `/video`。展开药丸，点开 `More`。没有跳到接着看，也没有清除接着看。截 `pill-empty.png`。
3. 打开 `/long`。还没暂停写入时，打开 `More` 同样没有这两项。截 `pill-before.png`。
4. 播放后停在约 80 秒，账本记下这一条。再拨到约 20 秒。打开 `More`，两项都在，跳转的 `title` 带所存时刻。`Jump to mark` 同时在，名称不同。播放那一组里没有这两项。截 `pill-ready.png`。
5. 设标记。点 `Jump to the resume point`。顶部字样是 `Resuming from` 加上减三秒后的时刻，进度落到那里，标记状态仍是约 20 秒。截 `pill-jumped.png`。
6. 点 `Jump to mark`。顶部字样是 `Back to mark`，进度回到约 20 秒，而不是接着看的时刻。截 `pill-mark.png`。
7. 点 `Clear the resume point`。两项消失，不出现新的 `Resuming from`。标记还在。账本里 `/long` 这一条没了。截 `pill-cleared.png`。
8. 关掉标签再打开 `/long`。进度停在开头附近，没有 `Resuming from`。打开 `More` 后两项仍不出现。截 `pill-reopened.png`。
9. 设置文本与开始时相同，`resumeJump` 仍开，`sitePrefs` 为空，`floatingPosition` 不变，没有新的存储键。

成功时 `state.json` 的 `ok` 为 `true`。证据在 `/opt/cursor/artifacts/verify-ottertap/floating-resume/`：`pill-empty.png`、`pill-before.png`、`pill-ready.png`、`pill-jumped.png`、`pill-mark.png`、`pill-cleared.png`、`pill-reopened.png`、`state.json`、`transcript.txt`。

按钮出现条件、禁用态、命令和下发后入口消失，由 `tests/floating-resume.test.ts` 覆盖。账本读写和页内提示仍由 `tests/resume-jump.test.ts` 锁住。

## Gotchas

- 提示大约一秒后消失。截图要在 `Resuming from` 或 `Back to mark` 出现后马上拍。
- 按钮在「更多」的浮层里，长文案可能要滚进浮层才看得见。浮层盖住播放那一排。`More` 收着时这两个按钮不在可访问树里。
- 暂停才会把进度写进账本。只把进度拨走、不暂停，不会更新这一条。
- 跳回不清账本，所以入口还在。清除才删掉，并因此不再自动跳。
- 短提示来自接着看指令，不是药丸自己派发的第二份。
- 这一程会写 profile 里的接着看账本，结束时把写上的那条清掉。失败时先 `cleanup`。
