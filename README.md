<div align="center">
  <img src="safari-extension/web/images/icon-512.png" alt="Telka vintage CRT TV icon" width="150" />
  <h1>Telka</h1>
  <p><strong>Custom Samsung Tizen 5.0 TV live-streaming app + zero-daemon macOS Safari Cast extension</strong></p>
  <p>
    <img src="https://img.shields.io/badge/Samsung_TV-Tizen_5.0%2B-1428A0?style=flat-square&logo=samsung&logoColor=white" alt="Samsung Tizen 5.0+" />
    <img src="https://img.shields.io/badge/Channels-119_Official_Free-2ea44f?style=flat-square" alt="119 Official Free Channels" />
    <img src="https://img.shields.io/badge/Safari_Cast-macOS_14%2B_%E2%80%A2_0_MB_Idle-006CFF?style=flat-square&logo=safari&logoColor=white" alt="macOS Safari Cast" />
    <img src="https://img.shields.io/badge/License-MIT-f59e0b?style=flat-square" alt="MIT License" />
  </p>
</div>

Telka is a custom Samsung Tizen TV live-streaming web app (built and tested on
a 2019 Tizen 5.0 / Chromium 63 QE65Q60R) paired with a zero-daemon macOS
**Safari Cast** extension.

Older Samsung Smart TVs struggle with modern streaming sites in the built-in
browser and reject many modern HLS/DASH streams in native `AVPlay`. Telka
solves both problems TV-locally with no external proxy box required for its
119 built-in official channels, and adds 1-click casting from Safari for any
stream your TV browser can't open.

> **Slovak focus & geo-restrictions:** Telka was built primarily for **Slovak
> users**. The pre-saved channel list prioritizes Slovak (and neighboring Czech,
> German, and Austrian) broadcasters (including `JOJ`, `MARKÍZA`, `STVR`, `CT`,
> `TA3`, `ARD`, and `ORF`), defaults the sidebar clock/weather to Bratislava,
> and uses Czech/Slovak EPG feeds. **Several pre-saved channels are geo-limited**
> by their broadcasters (e.g. to Slovakia, Czechia, or the DACH region) and
> specific sports/film broadcasts may be rights-blocked online. International
> channels, Safari Cast, and the multi-engine player work anywhere, and you can
> customize the channel list in `js/channels.js`.

<p align="center">
  <img src="docs/screenshot-home.jpg" alt="Telka 1920x1080 TV home screen showing the Slovak and Czech channel grid with live EPG, channel-colored progress bars, and the Bratislava and world weather sidebar" width="100%" />
</p>

<p align="center">
  <img src="docs/screenshot-overlay.jpg" alt="Telka 1920x1080 full-screen playback OK overlay with channel-colored accent bar, metadata badge, hourglass remaining time, plot description, Up Next footer, and floating clock" width="100%" />
</p>

```mermaid
flowchart LR
  subgraph TV["Samsung Tizen 5.0 TV (Telka)"]
    UI["119-Channel Grid, Live EPG & Weather Sidebar"]
    UI --> AV["Hardware AVPlay (Direct HLS, DASH & YouTube Live)"]
    UI --> HLS["Bundled HLS.js (Markíza AES-128 & CMAF/Split-Audio)"]
    UI --> DASH["Bundled DASH.js (JOJ 1080p, AVPlay Audio-Mute Bypass)"]
  end

  subgraph MAC["macOS Safari (Zero-Daemon Cast)"]
    EXT["Telka Cast Button (Scans Tab & Iframes)"] -- "telka-cast://wake" --> HOST["Telka Cast.app Swift Relay (0 MB Idle)"]
  end

  HOST -- "Samsung :8001 REST auto-launch" --> UI
  HOST -- "LAN HLS/CORS relay" --> HLS
```

## What Stands Out & What We Solved

- **Multi-engine TV-local playback (`AVPlay` + `HLS.js` + `DASH.js`):**
  Routes each channel to the playback engine that actually works on older
  Tizen 5.0 hardware:
  - **Bypassed Samsung `AVPlay` timed audio mute on JOJ/Tivio:** `AVPlay`
    repeatedly muted JOJ DASH audio after ~6:30. Telka routes JOJ channels
    through bundled `DASH.js` with `initialBitrate: 10000` kbps so streams
    start directly at **1080p (5.5 Mbps)** with stable audio.
  - **Decrypted Markíza AES-128 HLS TV-locally (no proxy):** `AVPlay` rejects
    Markíza's external HTTPS `AES-128` keys (`PLAYER_ERROR_NOT_SUPPORTED_FILE`),
    and iframe-injected players fail Tizen XHRs. Telka resolves the official
    embed playlist from the top-level widget and decrypts it in bundled
    `HLS.js` with `enableSoftwareAES: true`.
  - **Separate-audio & CMAF/fMP4 HLS support:** Czech TV (`CT1`-`CT ART`),
    ARD regional feeds (`BR`, `NDR`, `HR`, `ARD-ALPHA`), `NHK WORLD`,
    `DELUXE` music channels, `I24NEWS`, and `HITRADIO Ö3` use split audio or
    fMP4 tracks that fail in `AVPlay`. Telka routes them through `HLS.js`
    forced to the top rendition.
  - **Metadata-only YouTube Live resolver:** Uses a hidden opaque-origin
    sandboxed frame to query YouTube's player API (`ANDROID` client profile)
    for fresh `hlsManifestUrl` streams and auto-rotates `/@channel/live` IDs,
    handing raw HLS straight to hardware `AVPlay` instead of loading heavy
    YouTube embeds in the TV WebView.
- **Zero-daemon macOS Safari Cast extension (`Telka Cast`):**
  - Click the vintage-TV icon in Safari's toolbar on any video page to scan the
    active tab and nested `<iframe>`s for live `.m3u8` / `.mpd` / `.mp4` /
    YouTube streams and send them full-screen to the TV in 1 click.
  - **0 MB when idle (no LaunchAgent):** wakes a silent accessory Swift host
    app (`Telka Cast.app`) on demand via `telka-cast://wake`, holds a
    `ProcessInfo.beginActivity` assertion (`.userInitiated` to prevent macOS
    idle sleep / App Nap mid-stream), streams binary segments and MP4s directly
    with upstream retries over LAN, auto-launches Telka via Samsung's `:8001`
    REST API, and auto-quits once you stop watching.
  - **Mid-stream stall watchdog & auto-recovery:** monitors `HLS.js`,
    `DASH.js`, HTML5 `<video>`, and `AVPlay` playback progress, jumps small MSE
    buffer gaps, recovers from transient network/media errors, and reconnects
    automatically (resuming seekable VOD cast videos near the last timestamp).
  - Re-clicking the toolbar icon while a stream is already playing on the TV
    shows **Stop TV** (and **Play this tab instead** on a different video tab)
    without interrupting active playback.
- **Live EPG + Tizen 5.0-safe TV UI:**
  - Combines `epg-cz.xml` with official broadcaster endpoints (Markíza JSON
    EPG, STVR live snippets, ARD `nownext`, Aktuality, ORF III, W24, DOKUSAT,
    OKTO, FS1, TV BA) and keeps existing programme titles visible during
    background EPG refreshes.
  - Channel-colored bottom progress bars on both home cards and the full-screen
    `OK`-toggled overlay (genre/year pill with static reported resolution &
    framerate pill stacked below it, hourglass remaining duration, 3-line
    description on channel switch expanding to 20 lines on `OK`, `⏭` Up Next
    footer, and floating clock), plus a unified borderless Bratislava and
    2-line World Weather sidebar with dual-line flags, multi-color inline SVG
    day/night weather icons, and a single batched Open-Meteo request.
  - Strict ES5 + Chromium 63 CSS compatibility verified by `npm run check`.

## Device & Platform Compatibility

### Samsung Smart TVs (Telka App)

Telka is a Tizen TV web widget (`.wgt`) built on Samsung's `webapis.avplay` and
`tizen.tvinputdevice` APIs, strict ES5 JavaScript, CSS Grid, and bundled
`HLS.js` + `DASH.js` v3.2.2.

| Device / Platform | Model Years | Engine | Status & Notes |
| --- | --- | --- | --- |
| **Samsung Tizen 5.0** | **2019** (R-series, e.g. Q60R/RU7100) | Chromium M63 | **Tested & verified.** All playback engines, UI layout, EPG, inline SVG weather, and `:8001` Cast auto-launch work. |
| **Samsung Tizen 5.5 - 10.0** | **2020 - 2026** (T/A/B/C/D/F-series) | Chromium M69 - M130 | **Expected to work** (untested on newer hardware). `AVPlay`, ES5, CSS Grid, `HLS.js`, and `DASH.js` are supported. *Cast note:* Samsung restricted unauthenticated `:8001` app launch on some 2020+ firmware. If auto-launch does not open Telka automatically, open Telka on the TV first and casting/relaying still works over LAN. |
| **Samsung Tizen 4.0** | **2018** (N-series) | Chromium M56 | **Partial / not recommended.** `AVPlay` is present, but Chromium M56 predates CSS Grid (added in M57), so the channel grid layout will not render properly without a flexbox fallback. |
| **Samsung Tizen 2.4 - 3.0** | **2015 - 2017** (J/K/M-series) | Chromium M38 - M47 | **Not supported.** Lacks CSS Grid / CSS custom properties and ships outdated MSE and TLS root certificates. |
| **Other Smart TVs** | LG webOS, Android/Google TV, Apple TV, Roku | n/a | **Not supported.** Requires Samsung Tizen `.wgt` packaging and `webapis.avplay`. |

**TV installation requirements:** Developer Mode enabled in Samsung `Apps`,
**Tizen Studio** CLI (`tizen` + `sdb`, available on macOS, Linux, and Windows),
and a Samsung/Tizen developer certificate profile.

### Casting Companions (Optional)

| Companion | Platform & Requirements | Notes |
| --- | --- | --- |
| **Telka Cast (Safari Extension)** | **macOS 14 Sonoma+** (Apple Silicon `arm64` & Intel `x86_64`), **Safari 17+**, Xcode Command Line Tools (`swiftc`, `codesign`), and an **Apple Development** signing identity in Keychain | 1-click toolbar casting with zero background daemon (`0 MB` idle). Built locally via `./scripts/build-safari-extension.sh`. |
| **CLI / LAN Caster (`scripts/cast.js`)** | **macOS, Linux, or Windows** with **Node.js 18+** (zero npm packages required; optional `yt-dlp` or Chrome/Chromium for page extraction) | Cross-platform fallback (`npm run cast`) if you don't use macOS or Safari. |

> Both casting options require the computer and Samsung TV to be on the **same
> local network (LAN / Wi-Fi)**.

## Quick Start

1. **Create your local config** (gitignored, never committed):
   ```sh
   cp js/local-credentials.example.js js/local-credentials.js
   ```
   - Set `TELKA_LOCAL_CONFIG.castServerUrl` to your computer's LAN IP (port `8090`) if you want casting.
   - *(Optional)* Set `JOJ_LOCAL_LOGIN` (`email` / `password`) with your own free `joj.sk` account if you want the 4 JOJ channels (`JOJ`, `PLUS`, `JOJKRIMI`, `JOJ24`). Without it, the other 115 free channels still work normally.
2. **Validate syntax & Chromium 63 compatibility:**
   ```sh
   npm run check
   ```
3. **Build, sign, and install onto your Samsung TV** (with TV Developer Mode enabled):
   ```sh
   PATH="$HOME/tizen-studio/tools:$HOME/tizen-studio/tools/ide/bin:$PATH" \
     ./scripts/tizen-install.sh <tv-ip> <cert-profile>
   ```
   Telka appears in Samsung Apps as `Telka` (Tizen app id `jojplayer1.JOJPlayer`).
4. **(Optional, macOS) Build & install the Safari Cast extension:**
   ```sh
   TELKA_TV_IP=<tv-ip> ./scripts/build-safari-extension.sh
   ```
   Then enable **Telka Cast** in **Safari -> Settings -> Extensions**.
5. **(Optional) Local UI preview in a desktop browser:**
   ```sh
   npm run serve
   ```
   Opens the layout at `http://localhost:8088` (UI only; `webapis.avplay` playback requires the TV).

## Channel Lineup (119 Channels)

All channels use official broadcaster or public live-page sources. See
[docs/CHANNELS.md](docs/CHANNELS.md) for the complete 119-channel table with
resolvers, engines, and per-channel notes.

| Group | Count | Highlights | Notes |
| --- | --- | --- | --- |
| **Slovak & Czech Main** | 21 | `JOJ`, `PLUS`, `JOJKRIMI`, `JOJ24`, `MARKÍZA` (5), `STVR` (4), `TA3`, `CNN PRIMA`, `CT` (6) | 4 JOJ channels use your own free account in local `js/local-credentials.js` (1080p `DASH.js`); Markíza & CT use `HLS.js`; STVR, TA3 & CNN PRIMA use `AVPlay`. Geo-limited to SK/CZ. |
| **Sports** | 3 | `RED BULL TV`, `NBC SPORTS NOW`, `YACHTING TV` | Direct HLS / NBC Bento. |
| **Documentaries & True Crime** | 16 | `LOVE NATURE 4K`, `NATURETIME`, `TERRA MATER WILD`, `CURIOSITY NOW`, `DOCUMENTARY+`, `VICE TV`, `DATELINE 24/7`, `COURT TV`, `LAW & CRIME` | Nature channels first, followed by science/history, general docs, and true crime. |
| **News & Business** | 33 | `ABC NEWS`, `CBS NEWS`, `NBC NEWS NOW`, `SKY NEWS`, `REUTERS TV`, `DW`, `FRANCE 24`, `EURONEWS`, `NHK WORLD`, `BLOOMBERG`, `YAHOO FINANCE` | Mix of direct HLS (`AVPlay`/`HLS.js`), NBC Bento, and YouTube Live. |
| **Weather** | 3 | `ACCUWEATHER NOW`, `WEATHERNATION`, `FOX WEATHER` | 24/7 live HLS weather feeds. |
| **Music** | 10 | `SENZI TV`, `ÓČKO` (3), `RETRO MUSIC TV`, `DELUXE` (3), `KRONEHIT TV`, `HITRADIO Ö3` | Direct HLS (`AVPlay` + `HLS.js` for split-audio feeds). |
| **SK/CZ Regional & Kids** | 19 | `TV LUX`, `TV BA`, `CENTRAL`, `TV8`, `DUCKTV`, `TV NOE`, `TV NOE+`, regional SK/CZ stations | Direct HLS/DASH feeds. |
| **German & Austrian** | 14 | `Das Erste`, `Tagesschau24`, `BR`, `WDR`, `NDR`, `hr`, `ARD-alpha`, `EURONEWS DE`, `DOKUSAT`, `ORF III`, `W24`, `R9`, `OKTO`, `FS1` | Official ARD/ORF/Austrian streams with live ARD/ORF/W24/DOKUSAT/OKTO/FS1 EPG. Some feeds are DACH geo-limited. |

## Remote Controls

| Key | Home Screen | Full-Screen Playback |
| --- | --- | --- |
| **Arrow keys** | Move focus across the channel grid | `Up` / `Down`: previous / next channel |
| **OK / Enter** | Play focused channel | Toggle programme overlay & upper-right clock |
| **Back / Return** | Exit app | Stop playback and return to channel grid |
| **Channel Up / Down** | Switch channel | Previous / next channel |
| **Play / Pause / Stop** | | Pause, resume, or stop playback |
| **Red / Green / Yellow** | Jump to `JOJ` / `JOJ24` / `JOJKRIMI` | Jump to `JOJ` / `JOJ24` / `JOJKRIMI` |
| **Blue** | Focus first channel | Return to channel grid |

## Project Structure

- `config.xml`, `index.html`, `css/app.css`, `icon.png`: Tizen manifest, TV layout, and launcher icon.
- `js/channels.js`: 119-channel catalog (`channels`, `channelOrder`, `uiByChannel`), EPG/weather config, and network helpers.
- `js/guide.js`: Open-Meteo Bratislava + world weather (inline SVG icons), minute-synced clocks, and XMLTV/broadcaster EPG parsers.
- `js/player.js`: `AVPlay`, `HLS.js`, `DASH.js`, HTML5 playback engines, and all channel resolvers.
- `js/app.js`: Channel grid, playback overlay, remote control handling, cast polling, and boot flow.
- `js/hls.min.js`, `js/dash.all.min.js`: Bundled ES5-compatible players (zero build step).
- `js/local-credentials.example.js`: Template for gitignored `js/local-credentials.js`.
- `assets/logos/`: Local PNG channel marks.
- `safari-extension/` + `scripts/build-safari-extension.sh`: Signed macOS Safari Web Extension and Swift LAN relay host (`Telka Cast.app`).
- `scripts/tizen-install.sh`, `scripts/check.js`, `scripts/serve.js`, `scripts/cast.js`: TV deploy, validation, preview, and cross-platform CLI cast scripts.

## Documentation

- [Channel Inventory](docs/CHANNELS.md): Every channel, resolver, engine, quality target, and caveat.
- [Playback Findings](docs/PLAYBACK_FINDINGS.md): Detailed notes on `AVPlay` vs `HLS.js` vs `DASH.js` behavior on Tizen 5.0 and known dead ends.
- [UI & Data](docs/UI_AND_DATA.md): Home grid, overlay, weather/clock sidebar, EPG sources, and logo notes.
- [Operations](docs/OPERATIONS.md): TV Developer Mode, SDB troubleshooting, certificate notes, and stream verification commands.

## Adding a Channel

1. Add the channel entry to `channels`, `uiByChannel`, and `channelOrder` in `js/channels.js`.
2. Set `streamUrl` for static HLS/DASH streams, or add a resolver in `js/player.js` and wire it in `resolveChannelSource`.
3. Drop a PNG logo in `assets/logos/<channelKey>.png`.
4. Run `npm run check` and reinstall with `./scripts/tizen-install.sh <tv-ip> <cert-profile>`.

Use official broadcaster streams only.

## License

MIT. See [LICENSE](LICENSE).
