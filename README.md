![PICO Store Lab banner](assets/brand/banner.svg)

# PICO Store Lab

[![CI](https://github.com/nkanf-dev/pico-store-lab/actions/workflows/ci.yml/badge.svg)](https://github.com/nkanf-dev/pico-store-lab/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-b13a22.svg)](LICENSE)
[![Release](https://img.shields.io/github/v/release/nkanf-dev/pico-store-lab?include_prereleases\&color=b13a22)](https://github.com/nkanf-dev/pico-store-lab/releases)

[简体中文](README.zh-CN.md) · [Website](https://pico.kanglives.top/en/) · [Installation guide](https://pico.kanglives.top/en/guides/install-global-apps/) · [Download a client](https://pico.kanglives.top/en/download/)

Looking for VRChat, YouTube VR or Virtual Desktop on a PICO headset with the China-region store? PICO Store Lab helps you find the PICO version, download it with your PICO global account, and install it without changing the headset's region. Apps that use PICO accounts can use global sign-in adaptation.

Use the website to save an APK to your computer, or use the Android app to download and install on your headset.

**[VRChat for PICO](https://pico.kanglives.top/en/apps/vrchat/)** · **[YouTube VR for PICO](https://pico.kanglives.top/en/apps/youtube-vr/)** · **[Virtual Desktop for PICO](https://pico.kanglives.top/en/apps/virtual-desktop/)** · [Browse all apps](https://pico.kanglives.top/en/)

![PICO Store Lab homepage with app search](assets/screenshots/website-home-en.webp)

## Website

The website is split into standalone **Home**, **Search**, **All apps**, **Favorites**, and **App details** pages. The selected store region and headset stay in the URL, so switching devices refreshes the catalog and download compatibility without losing your place.

- **Home** introduces the shared-store idea and changes its recommendation set with the selected store region and headset.
- **Search** finds apps by name in the selected store, then filters results by category, price and sort order.
- **All apps** loads one page at a time for the selected headset, with 20, 50, 100 or all items per page. Category, price and sort filters are applied by the API, the next page is prefetched near the end of the current page, and every column header sorts the list.
- **Favorites** keeps saved apps in this browser together with their region and device, then shows region, version, price and the current filters in list, grid or compact views.
- **App details** shows the store metadata, supported headsets, screenshots and download panel for the selected region and device. Apps listed only for another headset still open from search.

On the China storefront, JigSpace and WPS Office stay in the first and third recommendation slots; the middle card switches between **PICO TV** on PICO Space Pro and **PICO Video** on other headsets.

![Search page with category, price and sort menus](assets/screenshots/website-search-filters-en.webp)

![All apps page with category, price and sort filters](assets/screenshots/website-all-apps-filters-en.webp)

![Favorites page with saved apps, region filters and view controls](assets/screenshots/website-favorites-en.webp)

<a id="player-guide"></a>

## Download and install

You’ll need a **PICO global account**. Don’t have one? [Register on PICO’s website](https://sso-global.picoxr.com/) by choosing **Sign Up**, then return here to sign in.

The [installation guide](https://pico.kanglives.top/en/guides/install-global-apps/) covers account registration, downloading, installing, and common questions. For apps that use PICO accounts, follow the [global sign-in guide](https://pico.kanglives.top/en/guides/international-sign-in/). The [technical guide](https://pico.kanglives.top/en/guides/how-adaptation-works/) explains how adaptation works.

App availability depends on your account’s region. For paid apps, purchase them in PICO Store before downloading.

### 1. Download from the website

1. Open the [VRChat](https://pico.kanglives.top/en/apps/vrchat/) or [YouTube VR](https://pico.kanglives.top/en/apps/youtube-vr/) page, or [search for another app](https://pico.kanglives.top/en/).
2. In **Web download**, enter your PICO account email, choose **Send code**, then enter the code from your inbox and choose **Sign in**.
3. For a free app you haven’t added to your account yet, choose **Get free app**.
4. Choose **Download APK**. Once it finishes, install the file on your headset using its APK installer or ADB.

If the email hasn’t arrived, check your spam folder and confirm you entered the email used for your PICO global account.

**China store.** The web download panel has a **Global / China** switch. Choose **China** to search the China store (`appstore-cn.picoxr.com`) and sign in with a China mobile number: enter the number (the country code defaults to 86), choose **Send code**, then enter the SMS code and choose **Sign in**. Searching and viewing app details works without signing in; downloading requires a China sign-in. Global (email) and China (mobile) sessions are stored separately, so you can remain signed in to both and each download is authorized against its own region. Don't have a China account yet? Register first on the [official PICO passport site](https://sso.picoxr.com/passport).

![Web download panel with app version, file size and download buttons](assets/screenshots/web-download-en.webp)

### 2. Download and install on your headset

Install PICO Store Lab on your headset once, then use it to find and install apps without a computer.

1. Download `pico-store-android.apk` from the [latest release](https://github.com/nkanf-dev/pico-store-lab/releases/latest). Open it with your headset’s APK installer, if available, or install it from a computer with ADB:
   ```sh
   adb devices                         # accept the USB debugging prompt in the headset
   adb install -r pico-store-android.apk
   ```
2. Open **PICO Store Lab** from **Unknown Sources** in your headset’s app library. The section name may vary by PICO OS version.
3. Search for an app and sign in using your PICO global account email and verification code.
4. Choose **Get** for a free app or **Download** for one you already own. When prompted, allow PICO Store Lab to install apps and confirm the installation.
5. For paid apps you don’t own yet, choose **View in PICO Store** to purchase them, then return to download.

### 3. Desktop app for Windows, macOS, and Linux

Download the installer for your computer and open **PICO Store Lab** to search, sign in, and download apps.

| System  | x64 / Intel                                                                                                             | ARM64 / Apple silicon                                                                                                       |
| ------- | ----------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Windows | [Windows x64](https://github.com/nkanf-dev/pico-store-lab/releases/latest/download/pico-store-desktop-windows-x64.exe)  | [Windows ARM64](https://github.com/nkanf-dev/pico-store-lab/releases/latest/download/pico-store-desktop-windows-arm64.exe)  |
| macOS   | [macOS x64](https://github.com/nkanf-dev/pico-store-lab/releases/latest/download/pico-store-desktop-macos-x64.dmg)      | [macOS ARM64](https://github.com/nkanf-dev/pico-store-lab/releases/latest/download/pico-store-desktop-macos-arm64.dmg)      |
| Linux   | [Linux x64](https://github.com/nkanf-dev/pico-store-lab/releases/latest/download/pico-store-desktop-linux-x64.AppImage) | [Linux ARM64](https://github.com/nkanf-dev/pico-store-lab/releases/latest/download/pico-store-desktop-linux-arm64.AppImage) |

- **Windows:** Run the installer, then open the app from the Start menu.
- **macOS:** Open the DMG and drag the app into Applications.
- **Linux:** Allow the AppImage to run as a program in its file properties, then double-click to open it.

Choose an app, sign in to your PICO global account, click **Download APK**, and choose a save location. Install the downloaded APK using your headset’s installer or ADB.

Use **Check for updates** in the desktop window or Android account menu to find a newer version.

### 4. Python command line

Requires Python 3.11 or later. First create and activate a virtual environment, then install the CLI:

```sh
python3 -m venv .venv
. .venv/bin/activate                       # Windows PowerShell: .venv\Scripts\Activate.ps1
python -m pip install pico-store-lab
```

Run the commands below inside this activated environment.

**Sign in with your global account.** Send a one-time code to your email, then exchange the code you receive for a session:

```sh
pico-store-py send-code --email you@example.com
pico-store-py login --email you@example.com
```

**Search and inspect apps.** Find apps and view one app's details. To look up only free apps or only paid apps separately, add `--price free` or `--price paid` respectively (works in either region):

```sh
pico-store-py search 'YouTube VR'
pico-store-py search VRChat --price free
pico-store-py status --item-id 7270207384512020485 --package com.google.android.apps.youtube.vr.pico
```

**Download and install.** Pick an output filename that does not exist yet, then install the APK on your headset with its installer or ADB. Use `logout` to clear the saved session when you are done:

```sh
pico-store-py download --item-id 7270207384512020485 --package com.google.android.apps.youtube.vr.pico --output ./selected-app.apk
adb install -r ./selected-app.apk
pico-store-py logout
```

Run `pico-store-py --help` for every option, or read the [Python guide](packages/python/README.md).

To localize the interface, add `--locale zh-CN`; it translates help (including each subcommand's `--help`), the hidden verification-code prompts, validation errors and result messages into Simplified Chinese, for example `pico-store-py --locale zh-CN --region cn search AeriPane`. The locale changes interface language only and never switches the store region.

To narrow search results, add `--price free` or `--price paid`, for example `pico-store-py --region cn search 视频 --price free`. The filter applies to the current search page.

The Python CLI also supports the China store. Searching and app details work anonymously with `--region cn`: Global and China sessions are stored separately; omit `--region` to use the global store.

```sh
pico-store-py --region cn search AeriPane
pico-store-py --region cn download --item-id 7680447105202274345 --package com.aeripane.pico --output ./AeriPane.apk
```

The reliable way to sign in to a China account is `login-window` (alias `login-gui`). It opens PICO's official sign-in page in a dedicated browser window, lets that page run its own device-fingerprint and verification checks (including any slider), closes the window automatically after you sign in, verifies the session against the account service, and saves that region's sign-in:

```sh
pico-store-py --region cn login-window
```

Sign in with your phone number and SMS code inside the official window. Need a China account? [Register with PICO](https://sso.picoxr.com/passport/) first. A Chromium-based browser must be installed; Microsoft Edge and Google Chrome are detected first, and other Chromium-family browsers (Brave, Vivaldi, Opera, Arc, Thorium, and similar) are used as fallbacks. The window uses an isolated temporary profile, so your normal browser profile and cookies are never touched. Closing the window before signing in cancels the command.

> The command-line SMS flow (`pico-store-py --region cn send-code --mobile ...` followed by `login --mobile ...`) calls the account API directly and may be rejected by PICO's device risk control (for example error 7), because a command-line client cannot run the official device-registration and risk SDKs that the app and the official web page use. It is retained for compatibility, but `login-window` is the recommended path.

Global and China sign-ins stay separate; omit `--region` to continue using the global store. See the [Python guide](packages/python/README.md) for more options.

## For developers

PICO Store Lab includes SDKs for searching apps, retrieving app details, email sign-in, and downloads. See each package’s README for examples and configuration.

| Component                               | Description                                          | Install                                     |
| --------------------------------------- | ---------------------------------------------------- | ------------------------------------------- |
| [TypeScript SDK](packages/ts/README.md) | Node.js client and the SDK used by the website       | `npm install @nkanf-dev/pico-store-sdk`     |
| [Python SDK](packages/python/README.md) | Python client and CLI                                | `pip install pico-store-lab`                |
| [Rust SDK](packages/rust/README.md)     | Rust client used by the desktop app                  | `cargo add pico-store-lab`                  |
| [Kotlin SDK](packages/kotlin/README.md) | Kotlin client used by the Android app                | —                                           |
| [Website](apps/website)                 | Chinese and English app catalog and web downloads    | —                                           |
| [Desktop app](apps/desktop-rs)          | Native GPUI desktop app                              | `cargo install pico-store-desktop --locked` |
| [Android app](apps/android)             | Browse, download, and install apps on a PICO headset | —                                           |

### Local development

Clone the repository and run the commands for the component you want to work on:

```sh
git clone https://github.com/nkanf-dev/pico-store-lab.git
cd pico-store-lab

# TypeScript SDK and website — Node.js 25+
npm ci
npm run build:ts
node apps/website/src/dev.js                 # http://127.0.0.1:8787

# Python SDK — Python 3.11+
python3 -m pip install -e packages/python
pico-store-py --help

# Rust SDK and desktop app — Rust stable
cargo run -p pico-store-desktop

# Kotlin SDK and Android app — Java 17, Android SDK 37
cd apps/android
./gradlew assembleDebug
```

The Android build is saved to `apps/android/app/build/outputs/apk/debug/app-debug.apk`.

See [Contributing](CONTRIBUTING.md) for development and test instructions, [Releasing](RELEASING.md) for deployment and publishing, and [Security](SECURITY.md) to report a vulnerability.

## License

[MIT](LICENSE). PICO Store Lab is an independent community project and is not affiliated with PICO.
