# 中国时间（simple_clock）

一个 Windows 桌面时钟：始终显示**中国标准时间**（Asia/Shanghai），不受本机系统时区影响（本机为 America/Los_Angeles）。无边框、置顶、可任意缩放铺满、托盘常驻、可打包成单文件便携版 exe 与 NSIS 安装版。

## 功能清单

- **中国时间显示**：格式 `YYYY-MM-DD HH:mm:ss`，用 `Intl.DateTimeFormat` 固定 `Asia/Shanghai` 时区，系统时区再怎么变也不影响
- **无边框窗口**（`frame: false`）：整个客户区即窗口，`-webkit-app-region: drag` 支持按住内部拖动
- **边缘拖拽缩放**：窗口四边 + 四角可拖拽缩放（由 mintrack.dll 的 WM_NCHITTEST 实现 2px 精确热区：每边外沿 2 像素、四角 2×2，合计最多占 4px 宽/高，极小窗口中部仍是拖动区）。缩放由 DLL 自有模态循环驱动，可一路拖到 10×10（见「系统 SC_SIZE 循环地板」）
- **任意比例铺满**：文字按窗口宽高两维独立拉伸（SVG `preserveAspectRatio="none"` + `textLength`），窗口多小/多扁都填满，允许字形变形
- **最小尺寸 10×10**：代码级写死（`MIN_W/MIN_H = 10`），鼠标拖拽与程序化设置均实测可达，突破系统 39px/48px 级地板
- **单行 / 两行显示**：设置窗口可切换。单行 = 日期时间一行铺满；两行 = `HH:mm:ss` 一行、`YYYY-MM-DD` 一行（时间在上），每行独立铺满自己所在的半区
- **背景颜色 / 字体颜色**：设置窗口两个颜色选择器，实时生效、实时保存，与透明度滑块叠加工作（透明靠滑块）
- **内边距 2px 3px 2px 2px**（上右下左）：代码写死，防文字截断；铺满计算基于去掉边距后的内容区
- **窗口置顶**：默认开启，托盘菜单可切换
- **托盘菜单**：设置 / 窗口置顶（勾选）/ 开机启动（勾选）/ 重置位置 / 关于我们 / 退出；关闭窗口 = 隐藏到托盘
- **尺寸与位置记忆**：拖到哪、调多大，防抖 300ms 写入 settings.json，下次启动恢复
- **开机启动**：`app.setLoginItemSettings({ openAtLogin })`，托盘复选框控制
- **透明度滑块**：设置窗口可调窗口透明度（0~1）
- **无黑窗口启动**：`启动时钟.cmd` 调起后自动关闭（`start /B` 直接拉起 electron.exe）；`启动时钟.vbs` 完全无窗口
- **单实例锁**：重复启动只会唤起已有窗口
- **安装版（NSIS）**：安装向导默认安装到 `%LOCALAPPDATA%\Programs\simple-clock`（per-user，无需管理员），可在向导中自定义安装目录，带桌面/开始菜单快捷方式与卸载器
- **配置合并保留**：启动读取 settings.json 时逐键校验并入 DEFAULTS——旧配置值优先、缺失键自动补默认、非法值回退默认；升级 / 覆盖安装 / 卸载重装都不丢配置
- **关于我们**：托盘菜单弹出独立关于窗口，含应用名、版本号（读 package.json）、作者、GitHub 仓库地址（点击打开）
- **自动升级检测**：安装版启动时 + 每 10 分钟查 GitHub Releases（electron-updater + github provider），发现新版本自动下载，下载完成在关于窗口一键安装；便携版 / 开发模式自动禁用

## 技术设计

- **技术栈**：Electron 38 + Vue 3 + Vite 7，主进程 `electron/main.js`，渲染层 `src/App.vue`，预加载 `electron/preload.js`，设置页 `electron/settings.html`（独立 BrowserWindow）
- **文字铺满**：每行一个 `<svg class="fill" viewBox="0 0 2000 300" preserveAspectRatio="none">`，内嵌 `<text textLength="2000" lengthAdjust="spacingAndGlyphs">`。单行时 svg `flex: 1 1 0` 占满整个内容区；两行时两个 svg 各占一半。宽、高两维独立拉伸，任意比例铺满
- **配置持久化**：`electron/settings.json`（开发版）/ exe 旁 `data/settings.json`（便携版，经 `PORTABLE_EXECUTABLE_DIR` 重定向）。字段：`width/height/x/y/opacity/alwaysOnTop/wrap/bgColor/fColor`。颜色校验 `/^#[0-9a-fA-F]{3,8}$/`，move/resize 防抖 300ms 保存
- **IPC**：`settings:get / set-size / set-opacity / set-display / clock:set-always-on-top / app:quit`；`set-display` 修改后向渲染层广播 `display:changed`，主界面免重启实时切换
- **安装版配置持久化与合并**：安装版配置固定在用户选择的安装目录（`path.dirname(app.getPath('exe'))\settings.json`），便携版 exe 旁 `data/`，开发版 `electron/`。`loadSettings()` 逐键做类型/范围校验：非法值回退 DEFAULTS、缺失键补默认、旧值优先。**关键坑**：electron-builder 的 NSIS 覆盖安装/升级会先清空安装目录（连带删掉运行时生成的 settings.json），已用 `build/installer.nsh` 钩子解决——`customInit`（装前）把 `$INSTDIR\settings.json` 备份到 `$TEMP`，`customInstall`（装后）还原，覆盖安装后配置原样保留（实测）
- **升级检测（electron-updater）**：`build.publish = { provider: "github", owner: "cuiyuanqing", repo: "simple_clock", releaseType: "release" }`；`electron/updater.js` 封装：启动 `checkForUpdates()` + 每 10 分钟定时，`autoDownload = true`，状态机 `checking/available/downloading/downloaded/latest/error` 经 IPC `update:status` 推给关于窗口，`update-downloaded` 后显示「立即安装」按钮 → `quitAndInstall()`（NSIS 静默覆盖装）；错误静默、下个周期自动重试；仅 `app.isPackaged && !PORTABLE_EXECUTABLE_DIR`（安装版）启用（`UPDATER_ENABLED`）
- **发布流水线（GitHub Actions）**：`.github/workflows/release.yml`，推送 `v*` tag 触发：windows-latest 上 `npm ci && npm run dist -- --publish always`，用内置 `GITHUB_TOKEN` 自动创建 Release 并上传安装版/便携版 exe + `latest.yml`（升级检测元数据）——打 tag 即发布，无需手工上传
- **遮挡节流禁用**：`app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')`（关闭 Chromium 的 Windows 原生遮挡检测）+ 主窗口 `webPreferences.backgroundThrottling: false`——否则窗口被任务栏或其他窗口完全遮挡时会被标记为 occluded 并冻结渲染，时间不再走秒；两处关闭后时钟在任何遮挡状态下都每秒更新（透明任务栏下使用必需）
- **mintrack.dll 原理**（`native/mintrack.c`，纯 C，无 JS 回调）：
  - `SetWindowLongPtrW` 子类化主窗口 WndProc（最多 4 个窗口）
  - **WM_WINDOWPOSCHANGING (0x46)**：先记下调用方请求的 cx/cy，转发给原 proc 后把 cx/cy 还原（低于 10 时钳到 10），消除 Chromium 在此处强加的含边框内边距钳制（39px/32px）
  - **WM_GETMINMAXINFO (0x24)**：转发后覆写 `ptMinTrackSize = (10,10)`，程序化缩放遵守 10px 地板
  - **WM_NCHITTEST (0x84)**：窗口外沿 2px 内返回 `HTLEFT/HTRIGHT/HTTOP/HTBOTTOM` 及四角 HT 值（固定 2px 热区，右/下边外沿坐标差 1 用 `<=` 修正）；超出 2px 的 thickFrame 原生缩放带（HTLEFT~HTBOTTOMRIGHT）一律压回 HTCAPTION，保证 10px 高的极小窗口中部仍是拖动区
  - **WM_SYSCOMMAND (0x112)**：thickframe 窗口的边缘/角拖拽按下时系统不经过 WM_NCLBUTTONDOWN，直接投递 `WM_SYSCOMMAND(SC_SIZE|WMSZ, lp=按下点)`。DLL 拦截它并运行**自有缩放模态循环**（GetCursorPos → 按被拖边计算新矩形 → SetWindowPos + PeekMessage 消息泵；左键抬起结束，ESC 取消并还原），彻底绕开系统 SC_SIZE 循环的最小 track 地板；`WM_NCLBUTTONDOWN(HTLEFT~HTBOTTOMRIGHT)` 仍作兜底同样拦截
  - 导出 `InstallMinTrackFix(HWND,int,int)` / `RemoveMinTrackFix(HWND)` / `IsInstalled(HWND)`；main.js 用 koffi 加载，开发版取 `native/mintrack.dll`，打包后取 `process.resourcesPath/mintrack.dll`（extraResources）

## 踩坑记录

- **窗口被任务栏挡住后时间冻结**：Chromium 在 Windows 上有原生遮挡检测（CalculateNativeWinOcclusion），窗口被完全遮挡时会停止渲染、`visibilityState` 变 hidden，重新露出才恢复——把时钟放在透明任务栏后面使用必踩。解法：`disable-features=CalculateNativeWinOcclusion` + 主窗口 `backgroundThrottling:false`；验证方式：用置顶纯黑无边界窗体完全盖住时钟，CDP 读 `innerText` 每 3 秒采样持续前进
- **系统 SC_SIZE 模态循环的地板（39/128 根因）**：拖拽模态循环的最小尺寸来自窗口非客户区度量（SM_CXMINTRACK=136/SM_CYMINTRACK=39 等），`WM_GETMINMAXINFO` 的覆写在循环内根本无效——循环一旦到达地板就停步，不再发 WM_WINDOWPOSCHANGING；且 thickframe 窗口的边缘拖拽按下**不发 WM_NCLBUTTONDOWN**，系统直接投递 `WM_SYSCOMMAND(SC_SIZE|WMSZ, lp=按下点)`。另查明 Electron 的 `NativeWindowViews::CanResize() = resizable_ && thick_frame_`，`thickFrame:false` 会让 NC 按下退化成整体移动循环。最终解法：DLL 拦截 `SC_SIZE|WMSZ`，用纯 C 自有模态循环替代系统循环（注入拖拽 10×10 实测通过）
- **Chromium 最小窗口钳制**：无边框窗口的最小尺寸不是 `minWidth/minHeight` 说了算——Chromium 在 `WM_WINDOWPOSCHANGING` 处理器里把尺寸钳到含原生边框内边距的值（实测高 39px、宽 32px），`WM_GETMINMAXINFO` 的 ptMinTrackSize 也被同样钳制；Electron 配置（`thickFrame:false`、负值 setMinimumSize 等）全绕不开，必须原生 DLL 双拦 0x46 + 0x24
- **koffi JS 回调子类化必崩**：在 Electron 主进程里用 koffi 注册 JS 回调当 WndProc，消息重入 V8 会 0xC0000005（access violation）崩溃，必须纯 C 子类化，JS 只负责加载和调用
- **thickFrame 的双刃剑**：`thickFrame:false` 时原生边缘 resize 热区消失，拖拽缩放失效；还原为 `true` 后热区回来但宽约 6~7px，10px 高的极小窗口整面被缩放带占满、高度拉不到 10px——最终方案 `thickFrame:true` + DLL 在 WM_NCHITTEST 里把超出 2px 热区的原生缩放 HT 压回 HTCAPTION + WM_SYSCOMMAND 自有缩放循环（10×10 实测通过）
- **PowerShell 5.1 写 JSON 带 BOM**：`Set-Content -Encoding UTF8` 会写 BOM，必须 `[IO.File]::WriteAllText` + `UTF8Encoding($false)`；单引号字符串里 `\n` 是字面量
- **行尾混用坑**：`fs.patch` 写出的文件是 LF，PowerShell 写出是 CRLF，混用会导致补丁搜索失败——改 main.js 统一用「JSON 补丁文件 + node 脚本先归一化行尾再校验唯一匹配」的方式
- **koffi 3.4.1 API**：`lib.func` 函数名在前、参数必须数组；回调要用 `koffi.register(cb, koffi.pointer(proto))`；64 位整型参数以 number 传入；同名 proto 不能二次 `koffi.proto`
- **打包下载卡死**：electron-builder 从 GitHub 下组件会卡死，需设 `ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/`；cmd 里 `set VAR=值 &&` 的尾随空格会污染 URL，必须 `set VAR=值&&`
- **启动黑窗口**：`npm start` 挂在 cmd 里会一直占着黑窗口（npm 阻塞等 electron），直接 `start /B` 拉起 `node_modules\electron\dist\electron.exe` 让 cmd 立即退出即可；完全无窗口用 VBS `WScript.Shell.Run(..., 0, False)`
- **打包后白屏（asar 里没有 dist）**：`dist` 在 `.gitignore` 里，换机器/新克隆时不存在，而旧的 `dist` 脚本只有 `electron-builder --win`，`files: ["dist/**/*"]` 对缺失目录又不报错，于是打出一个没有前端的包：`main.js` 的 `win.loadFile(.../dist/index.html)` 指向不存在的文件，Chromium 落地成空文档，窗口纯白。表现是 dev 正常、`electron .` 正常（读项目根 dist），只有便携版白屏。解法：`"dist": "vite build && electron-builder --win"`；排查手法：用 `@electron/asar` 的 `listPackage` 直接列 `resources/app.asar`，看里面有没有 `\dist`，再对启动后的窗口挂 CDP 看 `outerHTML` 是否为空壳
- **编译工具**：本机没有 MSVC/MinGW，用 zig 0.13.0 便携版替代（`D:\tools\zig\zig.exe`）：`zig cc -shared -target x86_64-windows-gnu -O2 -o mintrack.dll mintrack.c`（重编前先杀 electron，否则 DLL 被锁）
- **Today 自动化实测手段**：设备侧 `script.shell` 单次约 41 秒超时，长任务用 `Invoke-CimMethod Win32_Process Create` 分离启动 + 轮询；DOM 级验证用 `--remote-debugging-port=9222` + CDP `Runtime.evaluate`
- **为什么是 NSIS 不是 MSI**：electron-builder 的 MSI 目标强制 perMachine（装 Program Files），运行时把配置写进安装目录需要管理员权限，与「配置放安装目录、每次拖动都存盘」硬冲突；NSIS per-user 默认安装到 `%LOCALAPPDATA%\Programs`，目录用户可写，安装向导也允许选择其他目录。卸载器只删安装日志里记录的文件，运行时生成的 settings.json 天然幸存（再叠加 installer.nsh 备份还原，兜住覆盖安装清目录的行为）
- **覆盖安装会删配置**：electron-builder NSIS 覆盖安装/升级时先清空安装目录再复制新文件，运行时生成的 settings.json 会被一并删掉——installer.nsh 的 `customInit`/`customInstall` 备份/还原钩子解决（实测：自定义配置 → 覆盖安装 → 配置原样保留）
- **打包时输出文件被锁**：便携版 exe 正在运行（Windows 会锁运行中的 exe）会让 electron-builder 卡在 `output file is locked for writing => waiting for unlock...`，打包前先退出正在运行的时钟

## 注意事项

- **mintrack.dll 必须随包携带**：package.json `build.extraResources` 已配置（落到 `resources/`），没有它便携版退回 39px 最小高度
- **settings.json 位置**：开发版在 `electron/`，便携版在 exe 旁 `data/`，安装版在用户选择的安装目录（默认 `%LOCALAPPDATA%\Programs\simple-clock\settings.json`）；三者互不相通，属运行时状态（已 gitignore）
- **交互式拖拽缩放的 10px 地板**：已实测通过——注入拖拽右缘 10×150、左缘 10×150（右固定）、顶缘 400×10（下固定）、底缘 400×10、右下角 10×10，宽 128/高 39 的限制消除；程序化 SetWindowPos（设置窗口路径）亦通过
- **改前端代码后**：先 `npm run build` 再 `npm start`，否则跑的是旧 dist
- **重编 DLL 后**：先杀 electron 再编译，启动前确认 mintrack.dll 已生成

## 常用命令

```bat
:: 开发运行（或双击 启动时钟.cmd / 启动时钟.vbs）
npm start

:: 改了 src/ 或 electron/ 前端相关后重建前端
npm run build

:: 重编原生 DLL（先关闭时钟）
cd native && D:\tools\zig\zig.exe cc -shared -target x86_64-windows-gnu -O2 -o mintrack.dll mintrack.c

:: 一键打包便携版 + NSIS 安装版（脚本内部先 vite build 再 electron-builder，产物 release\中国时间-便携版.exe 与 中国时间-安装版.exe）
set ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/
npm run dist

:: 发版（打 tag 推上去即触发 GitHub Actions 自动构建并发布 Release，安装版会收到升级提示）
git tag v1.2.7
git push origin v1.2.7
```

## Git 提交历史（部分）

- `3b4fa0d` 初始版本
- `e8c8cf4` 最小尺寸突破：native DLL + main.js koffi 集成
- `21b0512` 两行显示开关、背景/字体颜色、2px 内边距
- `e49728c` 2px 热区精确化 + skipTaskbar 探针确认 + README 同步
- `3d7f7d3` 交互式拖拽缩放破地板：DLL 拦截 SC_SIZE|WMSZ 自有模态循环，拖拽可达 10×10（宽128/高39 限制消除）
- `ff3b9a7` 便携版白屏修复：`dist` 脚本改为 `vite build && electron-builder --win`

> 约定：代码、设计或需求每次更改都同步更新本 README 并 git 提交，保持文档与实际状态一致。
