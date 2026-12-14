# Changelog

All notable changes follow [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and semantic versioning.

## [0.3.0] - 2026-12-14

### Added

- Desktop and Android now provide the same Global / China region selection and PICO Space Pro (B3110), PICO 4 Ultra (A9210), PICO 4 Pro (A8A10), PICO 4 (A8110), and PICO Neo3 (A7H10) device selection as the website. Switching either option rebuilds the store client and refreshes catalog data; China sign-in uses SMS verification, and saved credentials are scoped to their region.
- Rust and Kotlin SDKs add region presets, validated device selection, China mobile sign-in, and session-region checks. TypeScript adds `storeOptionsForDevice`, while Python CLI `--device` accepts the same five models.

- Website and TypeScript SDK support the China store. The web download panel gains a **Global / China** switch; search and app details are anonymous and region-scoped against `appstore-cn.picoxr.com`, China sign-in uses a mobile SMS code against `matrix-cn.picovr.com`, and sessions are isolated per region so a global (email) and a China (mobile) login can coexist while each download is authorized against its own region. The SDK adds `StoreRegion`, `storeOptionsForRegion`, `makeMobileAccountRequest`, and client `sendMobileCode`/`loginMobile`, with the China client identity pinned to the B3110 device profile.

- Python CLI `login-window` (alias `login-gui`) opens the official PICO login page in a dedicated browser window, captures the signed-in session via the Chrome DevTools Protocol, verifies it with the account service, closes the window automatically, and saves the region session. A Chromium-based browser is required (Edge and Chrome are preferred; Chromium, Brave, Vivaldi, Opera, Thorium, and Arc also work; Firefox and Safari are unsupported), and the window uses an isolated temporary browser profile.

- Python CLI `search --price free` and `search --price paid` filter the current search page to free or paid apps; the SDK exposes `PicoStoreClient.search(price=...)`, `filter_search_items`, `is_free_price`, and `is_paid_price`.

- On the local dev server, the website's China panel adds official-window sign-in. The user completes mobile verification and any slider in the official browser. The local server captures and verifies the session; hosted Worker sign-in remains local-only.

- Website search gains an **All / Free / Paid** price filter in both regions, with app prices shown in result cards. The region toggle appears in the page header and persists across pages.

- The **All apps** page paginates through the catalog with a 20 / 50 / 100 / All page-size selector and text **Previous** / **Next** controls. The next page is prefetched near the end of the current page, and **All** loads 100-item batches while scrolling.
- The home featured cards plus the catalog, search and favorite lists reuse the same square icon shown beside the detail-page title. `GET /api/icons` resolves up to 50 item icons per request, and every list resolves those icons before rendering, so the first paint already shows the detail icon instead of the cover.

### Changed

- `GET /api/apps` accepts `page`, `pageSize`, `category`, `price` and `q` in addition to `region`, `device` and `sort`, and returns `total`, `page`, `pageSize` and `pageTotal` alongside the sliced items. List responses fall back to an in-process cache when the Worker Cache API is unavailable, keeping the Node preview responsive without re-crawling the storefront on every reload.

- CI runs Python lint and tests on Ubuntu, Windows, and macOS.

- Python CLI `--locale zh-CN` localizes help, verification-code prompts, validation errors, and result messages. English remains the default; locale does not change the store region.

### Fixed

- Python CLI `search` and `status` print non-ASCII app names directly (UTF-8) instead of `\uXXXX` Unicode escapes.

- Local dev-server official-window login now finds 32-bit Microsoft Edge under `Program Files (x86)` and per-user Chrome under `%LOCALAPPDATA%` on Windows.

- Embedded browser login preserves discovered executable paths across platforms and reports SDK errors in English.

- Python CLI `login-window --region cn` opens the China web SSO at its official entry (`sso.picoxr.com/passport/`) and pins the official web client parameters (`aid=264297`, `account_sdk_source=sso`, `sdk_version=2.2.2`, `language=zh`) instead of relying on the page's undocumented defaults; the international URL is unchanged. Documentation now recommends `login-window` for China because the direct command-line SMS flow can be rejected by PICO device risk control (error 7) without the official device-registration and risk SDKs.

## [0.2.0] - 2026-09-23

### Added

- Android Lab shows the latest Lab release announcement once per version and keeps it available from the account menu.
- Android Lab supports independently updated Matrix compatibility profiles.
- Android Lab offers international-region PICO sign-in adaptation for supported apps, including a Virtual Desktop profile and a general profile for other Matrix apps.
- Virtual Desktop has its own catalog page and appears among the recommended apps; the website includes a sign-in guide and a technical explanation.

### Changed

- Profile matching prioritizes app-specific profiles and can attempt a profile when the installed app version differs from the validated version.
- Android warns before installing an unadapted app that depends on PICO account components.

## [0.1.3] - 2026-09-22

### Added

- Bilingual, crawlable public pages for VRChat and YouTube VR, including app details, installation steps, FAQs, canonical URLs, alternate-language links, JSON-LD, sitemap, and robots rules.
- A dedicated guide for installing international PICO apps from a China-region headset without changing the headset region, using the user’s own PICO international account.
- Static download/about pages, app media metadata, social preview assets, site verification files, and privacy-aware aggregate discovery counters.

### Changed

- The website now serves generated pages for search engines and AI answer systems while keeping the existing same-origin sign-in and download flow.
- README links now point directly to the public app pages, guide, and client downloads.

## [0.1.2] - 2026-09-19

### Added

- Native GPUI desktop app for Windows, macOS, and Linux, with application search, email sign-in, and a save dialog for APK downloads.
- Browser downloads and PICO international account registration links.
- Desktop installers for x64 and ARM64, plus Python CLI and SDK package distributions.
- Website icons and English/Chinese screenshots in the getting-started guide.
- Update checks in desktop and Android apps.

### Changed

- Use system credential storage in the desktop and Python clients, and Android Keystore encryption for saved Android sessions.
- Put browser downloads first in the guide and simplify installation and account instructions.
- Give app descriptions and screenshots priority on the website, with a direct path to download.
- Redesign the Android catalog, app details, and account dialog in the project’s visual style.
- Remove the browser's downloaded-file verification panel.

### Fixed

- Preserve the signed-in display when switching the website language.
- Handle alphanumeric email codes, failed logout, stale download links, and interrupted downloads consistently.
- Require a deliberate action to claim a free app and correctly resume downloads when the app version changes.

## [0.1.1] - 2026-09-18

### Fixed

- Recheck account entitlement after a free claim that committed but returned no order ID; all four SDKs retain the ownership-before-download rule.
- Show the owned paid-app download state after sign-in, track real download progress, support system/light/dark themes with readable input text, and permit mixed-case verification codes on Android.


## [0.1.0] - 2026-09-18

### Added

- Python, TypeScript, Rust, and Kotlin SDKs for catalog search, account sign-in, item lookup, free-offer acquisition, authenticated download metadata, and verified APK downloads.
- Configurable store request profiles for device identity, language, region, and endpoints.
- Rust desktop and Python command-line clients.
- Native Kotlin/Jetpack Compose Android storefront with search, favorites, account sign-in, official listing details, and system-confirmed installation. Downloads are retained in `Downloads/PICO Store Lab`.
- English and Chinese documentation and Android UI.
- Cloudflare catalog and public release metadata at `pico.kanglives.top`.
