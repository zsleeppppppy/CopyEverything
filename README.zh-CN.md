<p align="center"><img src="public/copyeverything.svg" width="72" alt=""></p>

# CopyEverything

**适用于 macOS 和 Windows 的离线剪贴板与灵感画布。** 输入几个字找回复制过的内容，直接在预览区检查或转换。按 <kbd>Tab</kbd>，就能把几条记录铺到同一张画布上。

[English](README.md) · 简体中文 · [安装](#安装) · [快捷键](#快捷键) · [隐私与存储](#隐私与存储) · [开发](#开发) · [MIT](LICENSE)

![快捷栏中的历史记录、检索与交互式预览](docs/quick.zh-CN.png)

## 一分钟上手

1. 在设计稿里复制 `#6366F1`。macOS 按 <kbd>⌘ Shift V</kbd>，Windows 按 <kbd>Ctrl Shift V</kbd>，唤起 Quick Bar。试着复制 OKLCH 色值，或查看它在明暗背景上的文字对比度。
2. 先后复制两份 JSON 响应。选中第一条，再按住 **Shift 点击**第二条。可以先统一格式，再切换到并排或统一视图查看差异。
3. 在预览工具栏点 **添加到画布**。从左侧 **历史记录** 拖入一张截图，双击空白处写便签，再从卡片侧面的连接点拖到另一张卡片。
4. 框选几张卡片。可以一键排成网格，按阅读顺序复制成 Markdown，或把拼接长图复制、下载为 PNG。

![画布上的配色与截图通过曲线相连，旁边是交接便签和 JSON 树](docs/canvas.png)

两张截图使用的都是示例数据。CopyEverything 在本机处理内容，无需账号、联网 API 或大模型，不发送遥测数据，也不提供云同步。

## 安装

在本仓库的 **Releases** 页面选择适合电脑的文件。

**从旧版升级** · 先在菜单栏或系统托盘中退出旧版，再打开 CopyEverything。应用沿用原来的数据目录、数据库和备份格式，无需手动迁移剪贴记录、画布或快捷键设置。

**[切换语言](docs/language.zh-CN.png)** · 按 <kbd>⌘ ,</kbd> 或 <kbd>Ctrl ,</kbd>，在 **Settings → General → Language** 中选择 **English**、**简体中文** 或 **[繁體中文](docs/quick.zh-TW.png)**。设置窗口会立即预览对应语言。点击「保存更改」或「儲存變更」后，主界面和托盘菜单同步切换，无需重启。首次安装及从旧版升级默认使用英语。语言偏好只保存在本机，剪贴内容和画布数据原样保留。

| 系统 | 下载文件 | 用法 |
| --- | --- | --- |
| Apple 芯片 Mac | `CopyEverything-macOS-arm64.dmg` 或 `CopyEverything-macOS-arm64.app.zip` | 打开磁盘映像或解压 ZIP，将 `CopyEverything.app` 拖入“应用程序”。 |
| Intel Mac | `CopyEverything-macOS-x64.dmg` 或 `CopyEverything-macOS-x64.app.zip` | 将应用移到“应用程序”后再打开。 |
| Windows x64 | `CopyEverything-Windows-x64-setup.exe` 或 `CopyEverything-Windows-x64.msi` | 两种安装包任选一种，均使用 WebView2 离线安装程序。 |
| Windows x64 便携版 | `CopyEverything-Windows-x64-portable.zip` | 解压后运行 `CopyEverything.exe`。系统需已有 WebView2 Runtime。历史记录仍保存在用户目录中。 |

### 首次打开未签名版本

当前发行包没有可验证的发布者身份。macOS 应用采用临时签名，未使用 Developer ID，也未经过 Apple 公证。**请先确认下载来源可信**，再将文件的 SHA-256 与同一版本的 `SHA256SUMS` 逐项核对。校验值能帮助发现文件变化，无法单独证明发布者身份。

```sh
# macOS，以 Apple 芯片版为例
shasum -a 256 CopyEverything-macOS-arm64.dmg
```

```powershell
# Windows，以 EXE 安装包为例
Get-FileHash .\CopyEverything-Windows-x64-setup.exe -Algorithm SHA256
```

- **macOS** — 先尝试打开一次。如果系统仅提示无法验证开发者，并且你信任这个版本，可前往**系统设置 → 隐私与安全性**，对 CopyEverything 选择“仍要打开”。[Apple 应用安全指南](https://support.apple.com/en-us/102445)
- **Windows** — 如果 SmartScreen 提示应用无法识别，先查看“更多信息”。仅在确认文件可信且设备策略允许时选择“仍要运行”。[Microsoft SmartScreen 说明](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation)
- 如果检测到恶意软件、安装包已损坏或校验值不一致，请停止运行。保持系统安全防护开启。

macOS 自动粘贴需要“辅助功能”权限。信任应用后，可在**系统设置 → 隐私与安全性 → 辅助功能**中允许 CopyEverything。未授权时，应用会把内容复制到系统剪贴板并显示提示，你可以手动粘贴。[Apple 权限指南](https://support.apple.com/guide/mac-help/allow-accessibility-apps-to-access-your-mac-mh43185/mac)

关闭窗口后，应用会留在菜单栏或系统托盘。要完全退出，选择 **退出 CopyEverything**。如果默认快捷键已被占用，请到 **设置 → 常规** 录入新组合并保存。

## 两种视图怎么用

| 任务 | Quick Bar | Canvas |
| --- | --- | --- |
| 找记录 | 按内容类型、置顶状态或来源应用筛选。输入 `jiantieban` 或 `jtb` 可查找“剪贴板”。 | 在可折叠的历史栏中搜索，点按或拖入卡片。 |
| 看内容 | 展开 JSON 树，阅读高亮代码，清理网址，转换大小写或整理文本行。 | 将同样的交互式卡片与便签、分组框和带标签的连线放在一起。 |
| 比版本 | 选两条文本或 JSON 记录比较。 | 选中两张文本卡片，点击 **对比所选卡片**。 |
| 交付结果 | 粘贴回之前的应用，或单独复制转换后的值。 | 整理多张卡片，导出 Markdown 或纵向 PNG 长图。 |

### 筛选与图片文件

顶部按钮可以筛选历史记录，搜索词和来源应用会同时生效。**文本** 包含纯文本、网页和文档中的富文本，也能找到链接、色号、代码和 JSON。**代码** 包含代码片段和 JSON。**图片** 包含截图、剪贴板里的图像和从 Finder 或文件资源管理器复制的图片文件。文件记录仍可在 **更多 → 文件** 里找到。没有匹配项时点 **重置筛选**。

[预览本地图片](docs/image-files.zh-CN.png)时可逐张切换。**复制图片** 复制当前图片的像素，适合粘贴到文档中。底部的 **复制** 和 **粘贴** 操作保留选中的整组文件，<kbd>Shift Enter</kbd> 只粘贴路径。普通文本中的路径不会触发文件读取。

文件预览按需读取原文件。原文件被移动、删除或无法访问时，历史记录仍保留路径。应用不会下载云端占位文件或读取网络共享和符号链接。支持 PNG、JPEG、WebP、GIF、BMP、TIFF 和 macOS 系统能够解码的 HEIC、HEIF、AVIF。单个文件最多 48 MiB，任一边不超过 16,384 像素，总像素不超过 5,200 万。截图等直接复制的像素仍由 CopyEverything 单独保存。

### Mac 截图到剪贴板

在 **设置 → 常规** 中开启 **[Mac 截图直接存到剪贴板](docs/screenshots.zh-CN.png)**，点击 **保存更改**。系统截图快捷键 <kbd>⌘⇧3</kbd> 和 <kbd>⌘⇧4</kbd> 将以剪贴板为默认目标。此选项影响整个 macOS 用户账户，退出 CopyEverything 后仍有效。关闭并保存可恢复开启前的目标。若原本已由系统设为剪贴板且无历史目标，则恢复为文件。保存目录和图片格式保持原样。

打开设置时会读取系统当前值。只修改其他选项不会改动它。暂停记录只会停止新建历史记录，不会改变系统截图目标。单次截图也可在使用系统快捷键时按住 <kbd>Control</kbd>。[Apple 截图说明](https://support.apple.com/zh-cn/102646)

**还可以试着复制这些内容**

- `https://example.com/?page=2&utm_source=demo` → **复制干净链接** 会保留 `page=2`。若分享链接依赖令牌或来源参数，请先检查参数表。
- `0 9 * * 1-5` → 查看中英文解释和接下来五次本地执行时间。预览不会创建定时任务。
- `sqrt(144) * 2^5`、`256MB to GB`、`100px` 或 `72F to C` → 在本地计算。MB、GB 使用十进制，MiB、GiB 使用二进制，1 rem 按 16 px 换算。
- Unix 时间戳、ISO 日期时间、Base64 文本或 JWT → 直接查看解析结果。JWT 仅检查时间字段，**不验证签名**。
- 截图 → 用吸管复制色号，给局部打马赛克、画框、标箭头或裁剪。**复制图片** 复制编辑结果。修改像素后点 **另存为新记录** 可另存一条。分享前请检查遮挡效果，尤其是含文字的区域。

## 快捷键

进入 **设置 → 快捷键**，点击要修改的操作。在弹出的键盘上逐个点选按键，或直接按下组合键，再点 **使用此快捷键 → 保存更改**。如果只想改唤起 CopyEverything 的快捷键，也可以直接点击 **设置 → 常规** 里的全局快捷键。

![在屏幕键盘上点选全局快捷键](docs/shortcuts.zh-CN.png)

选中的按键会高亮，再点一次即可取消。组合键有冲突时，弹窗会显示占用它的操作。快捷栏和画布各自独有的操作可以共用一组键。保存时，桌面版会检查全局快捷键能否注册。弹窗里的 **恢复默认** 只重置当前操作，列表上方的 **全部恢复默认** 可重置所有快捷键。鼠标手势保持不变。

下表列出默认按键。**Mod** 在 macOS 上是 <kbd>⌘</kbd>，在 Windows 上是 <kbd>Ctrl</kbd>。

| 按键或手势 | 操作 |
| --- | --- |
| `Mod Shift V` | 在其他应用中唤起或隐藏桌面窗口 |
| `Tab` · `Mod K` | 切换视图 · 聚焦历史搜索 |
| `↑` / `↓` · `Enter` | 选择记录 · 粘贴到之前的应用 |
| `Shift Enter` · `Mod 1–9` | 粘贴纯文本或文件路径 · 按当前列表序号粘贴 |
| `Mod C` · `Mod P` | 复制原内容 · 置顶或取消置顶 |
| `Mod Backspace` · `Mod Z` | 删除记录 · 在提示消失前撤销删除 |
| `Esc` · `Mod ,` · `?` | 清除筛选或隐藏 Quick Bar · 设置 · 自定义快捷键 |
| 空格加拖动 · 中键拖动 | 平移画布 |
| `Mod` 加滚轮 · 触控板双指捏合 | 围绕指针缩放 |
| 拖动卡片标题栏 · 拖动时按住 `Shift` | 移动卡片或分组 · 临时关闭网格吸附 |
| 拖动空白处 · `Shift` 加点击 · `Mod A` | 框选 · 切换单张卡片的选中状态 · 全选 |
| `Mod Z` · `Mod Shift Z` | 撤销与重做，当前打开的画布保留最多 50 步 |

建议先把光标放在目标窗口，再通过全局快捷键唤起 CopyEverything。若无法恢复焦点，可回到目标应用手动粘贴。

## 隐私与存储

- **复制机密内容前**，点击顶部 **记录中** 或通过托盘菜单暂停记录。应用会检查系统剪贴板的排除标记与忽略名单。来源识别和密钥规则可能漏判，图片中的文字也不会被自动识别。
- 检测到的敏感记录默认隐藏，**5 分钟后过期**，放入画布也一样。置顶可取消过期时间，取消置顶时按当前设置重新计时。过期内容立即从查询结果中排除，后台每 30 秒清理一次。过期不会擦除系统剪贴板、已有备份或其他应用中的副本。
- 普通历史默认保留 **5,000 条、90 天**。置顶和画布引用的记录会跳过常规清理及 **清除未置顶的历史记录**。手动删除历史原记录会移除相应画布卡片。仅移除画布卡片会保留历史原记录。
- **本地数据未加密。** SQLite 保存文本、元数据、便签、画布与设置。图片保存在 `blobs/`，缩略图位于 `thumbs/`。文件条目保存路径。操作系统备份、漫游用户配置和系统剪贴板同步可能独立运行。
- **设置 → 存储 → 导出备份 (JSON)** 会将明文快照写入“下载”目录，包含图片和敏感记录，请妥善保管。目前仅支持导出。画布批量导出时若选中了受保护记录，需先取消选中。

| 运行环境 | 默认位置 |
| --- | --- |
| macOS | `~/Library/Application Support/dev.clipbench.desktop/clipbench.db` |
| Windows | `%APPDATA%\dev.clipbench.desktop\clipbench.db` |
| 浏览器模拟模式 | 当前站点 `localStorage` 中的 `clipbench_mock_v1` |

## 开发

推荐 Node.js 24 和 npm。开发桌面版还要安装 [Rust 稳定版](https://rustup.rs/) 并满足 [Tauri v2 环境要求](https://v2.tauri.app/start/prerequisites/)。macOS 可运行 `xcode-select --install` 安装 Xcode 命令行工具。Windows 需要 MSVC 版 Rust、Visual Studio 的“使用 C++ 的桌面开发”工作负载与 WebView2。首次安装依赖及打包可能需要联网。

```sh
npm ci
npm run dev
```

访问 [localhost:1420](http://localhost:1420) 即可体验浏览器模拟模式。在 Quick Bar 中粘贴示例文本或图片即可添加记录。浏览器使用独立历史及网页剪贴板权限，无法监听其他应用、注册系统快捷键或自动粘贴回其他进程。运行 `npm run tauri:dev` 前先停止 Vite，桌面开发命令会自行启动服务。

```sh
npm run typecheck
npm test
npm run build
cargo check --locked --manifest-path src-tauri/Cargo.toml
cargo test --locked --manifest-path src-tauri/Cargo.toml
npx playwright install chromium
npm run test:e2e
npm run tauri:build
```

本地安装包位于 `src-tauri/target/release/bundle/`。[CI](.github/workflows/ci.yml) 会在推送和拉取请求时，分别在 macOS、Windows 检查并测试前端与 Rust。推送 `v*` 标签会触发[发布流程](.github/workflows/release.yml)，并行构建两种 Mac 架构和 Windows x64，全部成功后将七个发行包与 `SHA256SUMS` 一起发布。

要在一台 Mac 上打出两种架构的包，先执行 `rustup target add aarch64-apple-darwin x86_64-apple-darwin`，再运行 `bash scripts/package-macos.sh`。脚本会在 `releases/` 下生成两套 DMG、应用 ZIP 和 SHA-256 清单，并以 `--self-test` 启动本机架构的应用。自检使用临时数据库，验证 WebView 启动和 React 通过原生 IPC 发起的首次查询，期间不监听系统剪贴板。

### 项目架构

```mermaid
flowchart LR
  OS[系统剪贴板] <--> Native[Rust 监听与粘贴]
  Native <--> Store[(SQLite WAL 与 FTS5)]
  Store --- Files[图片与缩略图]
  UI[Quick Bar 与 Canvas] --- Cards[离线智能卡片]
  UI <--> Bridge[TypeScript 桥接层]
  Bridge <--> IPC[Tauri 命令]
  IPC <--> Native
  IPC <--> Store
  Bridge <--> Mock[浏览器 localStorage]
```

前端通过[统一桥接层](src/lib/bridge.ts)调用原生命令。Rust 负责隐私检查、BLAKE3 去重、索引和保留策略。两个视图使用 React 19、TypeScript 和 Tailwind CSS v4，共享同一份[卡片注册表](src/features/smart-cards/registry.ts)。

参与开发前请阅读[贡献指南](CONTRIBUTING.md)与[工程约定](AGENTS.md)。CopyEverything 使用 [MIT 许可证](LICENSE)。
