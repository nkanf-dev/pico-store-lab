![PICO Store Lab 横幅](assets/brand/banner.svg)

# PICO Store Lab

[![CI](https://github.com/nkanf-dev/pico-store-lab/actions/workflows/ci.yml/badge.svg)](https://github.com/nkanf-dev/pico-store-lab/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-b13a22.svg)](LICENSE)
[![Release](https://img.shields.io/github/v/release/nkanf-dev/pico-store-lab?include_prereleases&color=b13a22)](https://github.com/nkanf-dev/pico-store-lab/releases)

[English](README.md) · [在线使用](https://pico.kanglives.top/) · [安装指南](https://pico.kanglives.top/guides/install-global-apps/) · [下载客户端](https://pico.kanglives.top/download/)

想在中国 PICO 上装 VRChat、YouTube VR 或 Virtual Desktop，商店里却搜不到？PICO Store Lab 可以帮你找到应用的 PICO 版本，用自己的 PICO 全球账号下载，再安装到头显，不需要先给头显转区。需要 PICO 账号的应用可以选择全球登录适配。

你可以在网页把安装包保存到电脑，也可以使用 Android 客户端，在头显上直接下载并安装。

**[VRChat PICO 版](https://pico.kanglives.top/apps/vrchat/)** · **[YouTube VR PICO 版](https://pico.kanglives.top/apps/youtube-vr/)** · **[Virtual Desktop PICO 版](https://pico.kanglives.top/apps/virtual-desktop/)** · [浏览全部应用](https://pico.kanglives.top/)

![PICO Store Lab 中文首页与应用搜索](assets/screenshots/website-home-zh-CN.webp)

## 网页端

网站拆成独立的**首页**、**搜索**、**全部应用**、**收藏**和**应用详情**页面。选择的商店区域和设备会保留在网址里，切换设备时目录和下载兼容性会跟着刷新，不会丢掉当前页面。

- **首页**说明两个商店共用一台头显的方式，并随所选商店区域和设备切换推荐应用。
- **搜索**按应用名称检索当前商店，并可按分类、价格和排序筛选结果。
- **全部应用**按页加载所选设备对应的目录，每页可选 20、50、100 条或全部；分类、价格和排序由接口处理，接近页尾时预加载下一页，点击表头也能排序。
- **收藏**把应用及其区域、设备保存在当前浏览器；列表同时显示区域、版本、价格，并可切换列表、网格和紧凑视图。
- **应用详情**展示当前区域和设备对应的版本、发行商、支持头显、截图与下载面板。只在其他头显上架的应用仍可从搜索结果进入详情。

中国商店首页固定推荐 JigSpace 与 WPS Office；中间一张在 PICO Space Pro 上显示 **PICO TV**，其他机型显示 **PICO 视频**。

![带分类、价格和排序菜单的搜索页](assets/screenshots/website-search-filters-zh-CN.webp)

![全部应用页，支持分类、价格和排序筛选](assets/screenshots/website-all-apps-filters-zh-CN.webp)

![收藏页，支持区域筛选与列表、网格、紧凑视图](assets/screenshots/website-favorites-zh-CN.webp)

<a id="player-guide"></a>
## 下载与安装

你需要一个 **PICO 全球账号**。还没有账号？[前往 PICO 官网](https://sso-global.picoxr.com/)，选择 **Sign Up** 注册，完成后回到这里登录。

注册、下载、安装的完整步骤和常见问题，都在[安装指南](https://pico.kanglives.top/guides/install-global-apps/)中。需要 PICO 账号的应用可按[全球登录适配指南](https://pico.kanglives.top/guides/international-sign-in/)操作；想了解内部流程，可以读[技术原理](https://pico.kanglives.top/guides/how-adaptation-works/)。

不同账号地区可获取的应用可能不同。付费应用请先在 PICO 商店购买，再下载。

### 1. 在网页下载

1. 打开 [VRChat](https://pico.kanglives.top/apps/vrchat/) 或 [YouTube VR](https://pico.kanglives.top/apps/youtube-vr/) 页面，也可以[搜索其他应用](https://pico.kanglives.top/)。
2. 在**网页下载**区域填写 PICO 账号邮箱，点击**发送验证码**，输入收到的邮件验证码后点击**登录**。
3. 尚未领取的免费应用，先点击**领取免费应用**。
4. 点击**下载 APK**。下载完成后，使用头显的 APK 安装器或 ADB 安装。

如果没收到邮件，请查看垃圾邮件，并确认填写的是 PICO 全球账号的注册邮箱。

**中国商店。** 网页下载面板提供**全球 / 中国**切换。选择**中国**后会搜索中国商店（`appstore-cn.picoxr.com`），并使用中国手机号登录：填写手机号（国家码默认 86），点击**发送验证码**，输入短信验证码后点击**登录**。搜索与查看应用详情无需登录；下载则需要登录中国账号。全球（邮箱）与中国（手机号）会话分别保存，可以同时登录，下载时各自使用对应区域的授权。短信验证码经由 PICO Matrix 服务发送，可能触发限流；若发送失败，请等待后再试，不要重复频繁请求。还没有中国账号？请先在 [PICO 官方通行证页面](https://sso.picoxr.com/passport)注册。

![网页下载面板，展示应用版本、文件大小与下载按钮](assets/screenshots/web-download-zh-CN.webp)

### 2. 在头显下载并安装

先在头显上安装 PICO Store Lab，之后就可以直接在头显里查找、下载和安装应用，无需电脑。

1. 从[最新发布](https://github.com/nkanf-dev/pico-store-lab/releases/latest)下载 `pico-store-android.apk`。如果头显有 APK 安装器，可以直接打开文件；也可以开启 USB 调试、连接电脑后通过 ADB 安装：

   ```sh
   adb devices                         # 在头显中同意 USB 调试授权
   adb install -r pico-store-android.apk
   ```

2. 在头显应用库的**未知来源**中打开 **PICO Store Lab**。不同 PICO OS 版本的入口名称可能不同。
3. 搜索应用，用 PICO 全球账号邮箱和邮件验证码登录。
4. 免费应用点击**获取**，已拥有的应用点击**下载**。按系统提示允许 PICO Store Lab 安装应用，然后确认安装。
5. 尚未购买的付费应用，点击**前往 PICO 商店**购买，再返回下载。

### 3. Windows、macOS 与 Linux 桌面客户端

下载对应系统的安装包，打开 **PICO Store Lab**，即可在窗口中搜索应用、登录账号并下载。

| 系统 | x64 / Intel | ARM64 / Apple 芯片 |
| --- | --- | --- |
| Windows | [Windows x64](https://github.com/nkanf-dev/pico-store-lab/releases/latest/download/pico-store-desktop-windows-x64.exe) | [Windows ARM64](https://github.com/nkanf-dev/pico-store-lab/releases/latest/download/pico-store-desktop-windows-arm64.exe) |
| macOS | [macOS x64](https://github.com/nkanf-dev/pico-store-lab/releases/latest/download/pico-store-desktop-macos-x64.dmg) | [macOS ARM64](https://github.com/nkanf-dev/pico-store-lab/releases/latest/download/pico-store-desktop-macos-arm64.dmg) |
| Linux | [Linux x64](https://github.com/nkanf-dev/pico-store-lab/releases/latest/download/pico-store-desktop-linux-x64.AppImage) | [Linux ARM64](https://github.com/nkanf-dev/pico-store-lab/releases/latest/download/pico-store-desktop-linux-arm64.AppImage) |

- **Windows**：运行安装程序，从开始菜单打开应用。
- **macOS**：打开 DMG，将应用拖入 Applications。
- **Linux**：在文件属性中允许 AppImage 作为程序执行，然后双击打开。

在应用中选择一款应用，使用 PICO 全球账号登录，点击**下载 APK**并选择保存位置。下载完成后，使用头显的 APK 安装器或 ADB 安装。

桌面窗口和 Android 的账号菜单中均可点击**检查更新**，获取新版本。

### 4. Python 命令行

需要 Python 3.11 或更高版本。先创建并激活虚拟环境，再安装 CLI：

```sh
python3 -m venv .venv
. .venv/bin/activate                       # Windows PowerShell 改用：.venv\Scripts\Activate.ps1
python -m pip install pico-store-lab
```

以下命令都在已激活的虚拟环境中运行。

**用全球账号登录。** 先向邮箱发送一次性验证码，再用收到的验证码换取登录会话：

```sh
pico-store-py send-code --email you@example.com
pico-store-py login --email you@example.com
```

**搜索与查看应用。** 搜索应用并查看某个应用的详情；若想单独只查免费应用、或只查需要付费的应用，可分别加 `--price free`（仅显示免费）或 `--price paid`（仅显示付费），全球、中国均适用：

```sh
pico-store-py search 'YouTube VR'
pico-store-py search VRChat --price free
pico-store-py status --item-id 7270207384512020485 --package com.google.android.apps.youtube.vr.pico
```

**下载并安装。** 输出文件名必须尚不存在；下载后用头显安装器或 ADB 安装。需要清除已保存的会话时使用 `logout`：

```sh
pico-store-py download --item-id 7270207384512020485 --package com.google.android.apps.youtube.vr.pico --output ./selected-app.apk
adb install -r ./selected-app.apk
pico-store-py logout
```

完整选项见 `pico-store-py --help`，SDK 用法见 [Python 指南](packages/python/README.md)。

如需中文界面，可加 `--locale zh-CN`，它会把帮助（含各子命令的 `--help`）、隐藏的验证码提示、参数校验报错和结果消息翻译为简体中文，例如 `pico-store-py --locale zh-CN --region cn search AeriPane`。该选项只改变界面语言，不会切换商店区域。

如需缩小搜索范围，可加 `--price free` 或 `--price paid`，例如 `pico-store-py --region cn search 视频 --price free`。筛选作用于当前搜索页。

Python 命令行也支持中国商店。搜索和查看详情在 `--region cn` 下无需登录即可使用： 中国和全球会话分别保存；不加 `--region` 时仍使用全球商店。

```sh
pico-store-py --region cn search AeriPane
pico-store-py --region cn download --item-id 7680447105202274345 --package com.aeripane.pico --output ./AeriPane.apk
```

中国账号推荐使用弹窗登录命令 `login-window`（别名 `login-gui`）。它会打开 PICO 官方登录窗口，让官方页面自行完成设备指纹与验证（必要时包括滑块），登录成功后自动关闭窗口，校验会话并按区域保存：

```sh
pico-store-py --region cn login-window
```

在官方窗口里用手机号和短信验证码完成登录即可。还没有中国账号？先到 [PICO 官网注册](https://sso.picoxr.com/passport/)。本机需要安装基于 Chromium 的浏览器：优先识别 Microsoft Edge 和 Google Chrome，也支持 Brave、Vivaldi、Opera、Arc、Thorium 等其他 Chromium 内核浏览器作为后备。窗口使用独立的临时浏览器配置，不会读取或改动你日常浏览器的资料；在登录前关闭窗口即取消本次登录。

> 命令行直连短信流程（`pico-store-py --region cn send-code --mobile ...` 后再 `login --mobile ...`）直接请求账号接口，可能被 PICO 设备风控拒绝（例如 error 7），因为命令行客户端无法运行官方的设备注册与风控 SDK（官方 App 和官方网页会运行）。该流程保留以兼容旧用法，但推荐改用 `login-window`。

中国和全球分别登录；不加 `--region` 时仍使用全球商店。更多用法见 [Python 指南](packages/python/README.md)。

## 开发者文档

项目提供四种语言的 SDK，支持应用搜索、详情查询、邮箱登录和下载。使用示例和配置方法见各 SDK 的 README。

| 组件 | 用途 | 安装 |
| --- | --- | --- |
| [TypeScript SDK](packages/ts/README.md) | Node.js 客户端，也是网站使用的 SDK | `npm install @nkanf-dev/pico-store-sdk` |
| [Python SDK](packages/python/README.md) | Python 客户端与命令行工具 | `pip install pico-store-lab` |
| [Rust SDK](packages/rust/README.md) | 桌面应用使用的 Rust 客户端 | `cargo add pico-store-lab` |
| [Kotlin SDK](packages/kotlin/README.md) | Android 应用使用的 Kotlin 客户端 | — |
| [网站](apps/website) | 中英文应用目录与网页下载 | — |
| [桌面客户端](apps/desktop-rs) | GPUI 原生桌面应用 | `cargo install pico-store-desktop --locked` |
| [Android 客户端](apps/android) | 在 PICO 头显上浏览、下载和安装应用 | — |

### 本地开发

克隆仓库后，运行你需要开发的组件：

```sh
git clone https://github.com/nkanf-dev/pico-store-lab.git
cd pico-store-lab

# TypeScript SDK 与网站：Node.js 25+
npm ci
npm run build:ts
node apps/website/src/dev.js                 # http://127.0.0.1:8787

# Python SDK：Python 3.11+
python3 -m pip install -e packages/python
pico-store-py --help

# Rust SDK 与桌面客户端：Rust stable
cargo run -p pico-store-desktop

# Kotlin SDK 与 Android 客户端：Java 17、Android SDK 37
cd apps/android
./gradlew assembleDebug
```

Android 构建产物位于 `apps/android/app/build/outputs/apk/debug/app-debug.apk`。

开发与测试方法见[参与贡献](CONTRIBUTING.zh-CN.md)，部署和发布方法见[发布流程](RELEASING.zh-CN.md)，安全问题请按[安全报告](SECURITY.md)中的方式反馈。

## 许可证

[MIT](LICENSE)。PICO Store Lab 是独立社区项目，与 PICO 无隶属关系。
