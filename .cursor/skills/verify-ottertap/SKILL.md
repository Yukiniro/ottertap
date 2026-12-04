---
name: verify-ottertap
description: 启动小獭 OtterTap（WXT + React MV3 扩展）的隔离 Chromium，用 Playwright 按真实用户路径驱动弹出面板、页内快捷键和设置页，并把截图与状态写到 /opt/cursor/artifacts/verify-ottertap/。修改扩展交互、弹出面板、内容脚本、设置页或 e2e 夹具后，需要证明行为时使用。
---

# 验证小獭 OtterTap

主界面是浏览器扩展：工具栏弹出面板（`popup.html`）、设置页（`options.html`，在新标签打开），以及注入到网页开放 shadow root 里的浮动控制器。设置在 `chrome.storage.local` 的 `ottertap-settings-v1`。空的用户目录落到代码里的默认设置。

`pnpm preview`（`http://127.0.0.1:4186/`）和 `pnpm site:dev`（`http://localhost:4187/`）不由本技能驱动。预览页控制的不是网页里的真实媒体。

一次只驱动一个验证会话。默认会话 id 是 `current`。要并排再开一个，换 `OTTERTAP_VERIFY_ID`（小写字母、数字、连字符）。不要去连用户自己的 Chrome。选择器按 `en-US` 编写。

## Launch

在仓库根目录，用 Node.js 24（与 CI 一致）和 `package.json` 里的 pnpm：

```bash
pnpm install --frozen-lockfile
pnpm exec playwright install --no-shell chromium
pnpm build
pnpm verify-build
node .cursor/skills/verify-ottertap/scripts/session.mjs launch
```

若 Chromium 因缺少系统库起不来，再跑 `pnpm exec playwright install-deps chromium`。已经能打开浏览器时不要跑它。

`launch` 用 Playwright 的 `chromium.launchPersistentContext` 打开全新的 `/tmp/ottertap-verify/current/profile`，加载 `.output/chrome-mv3`。参数与 `e2e/smoke.spec.ts` 相同：`channel: 'chromium'`、`headless: true`、`locale: 'en-US'`、`--lang=en-US`，并去掉默认的 `--disable-extensions` 和 `--mute-audio`。夹具页由这个上下文的 `route` 拦截。

就绪的标准是扩展已经能用：service worker 已出现，UI 语言以 `en` 开头，版本与 `package.json` 一致，并且 `https://media.ottertap.test/video` 上能看见浮动入口。成功时进程打印一行后退出，浏览器留在会话进程里：

```text
ottertap-verify ready id=current pid=<pid> control=127.0.0.1:<port> extension=<id> version=<version> profile=/tmp/ottertap-verify/current/profile
```

会话记在 `/tmp/ottertap-verify/current/session.json`。日志在同目录的 `launch.log`。90 秒内没有这行就是失败，先看日志，再 `cleanup`。

扩展源码改过之后要重新 `pnpm build`。会话开着时不要构建，否则正在加载的文件会被换掉。

## Doctor

```bash
node .cursor/skills/verify-ottertap/scripts/session.mjs doctor
```

通过时打印 `ottertap-verify doctor ok ...`。它只读：进程还在、命令行是本技能的 `session.mjs`、控制端口由该 pid 监听、service worker 属于启动时的扩展 id、版本等于 `package.json`、UI 语言仍是英语、`background.js` 的 mtime 与 launch 时相同。mtime 变了就先 `cleanup`，再 `pnpm build` 和 `pnpm verify-build`，然后重新 `launch`。不要在 doctor 里改存储或点击页面。

## Drive

旅程名是 `scripts/session.mjs` 里的 `supportedFeatures`。步骤、选择器和证据文件名在 `features/<name>.md`，索引在 `features/README.md`。

```bash
node .cursor/skills/verify-ottertap/scripts/session.mjs drive <feature>
```

断言失败就记下来，不要放宽期望。会改写 profile 的旅程，同一会话只能跑一次，限制写在对应的 feature 文件里。

不要用地址栏打开 `popup.html`。弹出面板用 `tabs.query({ active: true, currentWindow: true })` 决定控制哪个标签。

## 跑 e2e

```bash
pnpm build
pnpm verify-build
pnpm site:build
pnpm e2e
```

`pnpm e2e` 在 `.output/chrome-mv3/manifest.json` 或 `site/out/index.html` 缺失时直接失败（`e2eInputErrors`）。只开验证会话时不读 `site/out`。

## Evidence

证据目录是 `/opt/cursor/artifacts/verify-ottertap/`。每个旅程写入 `<feature>/`（或 `<id>-<feature>/`）下的截图、`state.json` 和 `transcript.txt`。成功时 `state.json` 的 `ok` 为 `true`。失败时同目录可能有 `error.txt`。`launch` 成功后还会留下 `launch-probe.png`。不要把这些截图提交进仓库。各旅程的文件名见对应 feature 文件。

## Cleanup

```bash
node .cursor/skills/verify-ottertap/scripts/session.mjs cleanup
```

停掉这次 launch 启动的会话进程，并删掉 `/tmp/ottertap-verify/<id>/`。通过时打印 `ottertap-verify cleaned id=current`。证据目录不动。失败的那一轮也要 cleanup。

可执行文件是 `.cursor/skills/verify-ottertap/scripts/session.mjs`。`launch` 会再拉起同一个文件的 `serve` 子进程。控制接口只绑在 `127.0.0.1`。不要把 `session.json` 里的令牌打到日志以外的地方。
