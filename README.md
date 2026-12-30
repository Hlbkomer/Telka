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
solves both problems TV-locally with zero external proxy box required for its
119 built-in official free channels, and adds 1-click casting from Safari for
any stream your TV browser can't open.

> **Slovak focus & geo-restrictions:** Telka was built primarily for **Slovak
> users**. The pre-saved channel list prioritizes Slovak (and neighboring Czech,
> German, and Austrian) broadcasters (including `JOJ`, `MARKÍZA`, `STVR`, `CT`,
> `TA3`, `ARD`, and `ORF`), defaults the sidebar clock/weather to Bratislava,
> and uses Czech/Slovak EPG feeds. **Several pre-saved channels are geo-limited**
> by their broadcasters (e.g. to Slovakia, Czechia, or the DACH region) and
> specific sports/film broadcasts may be rights-blocked online. The international
> channels, the Safari Cast feature, and the multi-engine player work anywhere,
> and you can freely customize the channel list in `js/channels.js`.

<p align="center">
  <img src="docs/screenshot-home.jpg" alt="Telka 1920x1080 TV home screen showing the Slovak and Czech channel grid with live EPG and the Bratislava and world weather sidebar" width="100%" />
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

## Device & Platform Compatibility

### Samsung Smart TVs (Telka App)

Telka is a Tizen TV web widget (`.wgt`) targeting Samsung's proprietary
`webapis.avplay` and `tizen.tvinputdevice` APIs, written in strict ES5 with CSS
Grid (`display: grid`) and bundled `HLS.js` + `DASH.js` v3.2.2.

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

## What Stands Out & What We Solved

- **Multi-engine TV-local playback (`AVPlay` + `HLS.js` + `DASH.js`):**
  Automatically routes each channel to the engine that actually works on older
  Tizen 5.0 hardware:
  - **Bypassed Samsung `AVPlay` timed audio mute on JOJ/Tivio:** `AVPlay`
    repeatedly muted JOJ DASH audio after ~6:30; Telka routes JOJ channels
    through bundled `DASH.js` with `initialBitrate: 10000` kbps so streams
    start directly at **1080p (5.5 Mbps)** with rock-solid audio.
  - **Decrypted Markíza AES-128 HLS TV-locally (zero proxy):** `AVPlay`
    rejects Markíza's external HTTPS `AES-128` keys
    (`PLAYER_ERROR_NOT_SUPPORTED_FILE`), and iframe-injected players fail Tizen
    XHRs. Telka resolves the official embed playlist from the top-level widget
    and decrypts it in bundled `HLS.js` with `enableSoftwareAES: true`.
  - **Separate-audio & CMAF/fMP4 HLS support:** Czech TV (`CT1`-`CT ART`),
    ARD regional feeds (`BR`, `NDR`, `HR`, `ARD-ALPHA`), `NHK WORLD`,
    `DELUXE` music channels, `I24NEWS`, and `HITRADIO Ö3` use split audio or
    fMP4 tracks that fail in `AVPlay`. Telka routes them through `HLS.js`
    forced to the top rendition.
  - **Metadata-only YouTube Live resolver:** Uses a hidden opaque-origin
    sandboxed frame to query YouTube's player API (`ANDROID` client profile)
    for fresh `hlsManifestUrl` streams and auto-rotates `/@channel/live` IDs,
    handing raw HLS straight to hardware `AVPlay` without locking up the TV
    WebView with heavy YouTube embeds.
- **Zero-daemon macOS Safari Cast extension (`Telka Cast`):**
  - Click the vintage-TV icon in Safari's toolbar on any video page to scan the
    active tab and nested `<iframe>`s for live `.m3u8` / `.mpd` / `.mp4` /
    YouTube streams and play them full-screen on the TV in 1 click.
  - **0 MB when idle (no LaunchAgent):** wakes a silent accessory Swift host
    app (`Telka Cast.app`) on demand via `telka-cast://wake`, uses
    `ProcessInfo.beginActivity` to prevent macOS App Nap / `.appex` suspension
    mid-stream, relays `Referer` / `Origin` / CORS-locked HLS playlists and
    segments over LAN, auto-launches Telka via Samsung's `:8001` REST API, and
    auto-quits once you stop watching.
- **119 curated official channels + live EPG + Tizen 5.0-safe UI:**
  - Grouped cleanly into Slovak & Czech Main, News & Business, Sports,
    Documentaries & True Crime, Weather, Music, SK/CZ Regional, and German &
    Austrian.
  - Live programme guide combining `epg-cz.xml` with official broadcaster
    endpoints (Markíza JSON EPG, STVR live snippets, ARD `nownext`, Aktuality,
    ORF III, W24, DOKUSAT, TV BA).
  - Full-screen playback overlay (re-triggered anytime with `OK`) with a synced
    top-right clock, plus a weather/world-clock sidebar using crisp **inline
    SVG day/night weather icons** (fixing missing Tizen 5.0 font glyphs such as
    fog) and a single batched Open-Meteo request.
  - Strict ES5 + Chromium 63 CSS compatibility enforced by `npm run check`.

## Quick Start

1. Copy [js/local-credentials.example.js](js/local-credentials.example.js) to
   `js/local-credentials.js` (gitignored) and set your Mac's LAN IP (and
   optional JOJ login).
2. Validate: `npm run check`
3. Build, sign, and install onto your Samsung TV (Developer Mode enabled):
   ```sh
   PATH="$HOME/tizen-studio/tools:$HOME/tizen-studio/tools/ide/bin:$PATH" \
     ./scripts/tizen-install.sh <tv-ip> <cert-profile>
   ```
4. *(Optional, macOS)* Build & install the Safari Cast extension:
   ```sh
   TELKA_TV_IP=<tv-ip> ./scripts/build-safari-extension.sh
   ```
   Then enable **Telka Cast** in **Safari → Settings → Extensions**.

The installed TV launcher label is `Telka` (Tizen app id `jojplayer1.JOJPlayer`).

## Documentation Map

- [Operations](docs/OPERATIONS.md): build, install, relaunch, developer mode,
  certificates, repo workflow, and troubleshooting.
- [Channel Inventory](docs/CHANNELS.md): every current channel, source, resolver,
  playback engine, quality target, and important per-channel notes.
- [Playback Findings](docs/PLAYBACK_FINDINGS.md): what worked, what failed, why
  certain channels use AVPlay, HLS.js, or DASH.js, and the known dead ends.
- [UI And Data](docs/UI_AND_DATA.md): remote behavior, programme guide, logos,
  channel overlay, weather/time sidebar, and local preview notes.

## What It Does

- Starts `JOJ` automatically when the app opens.
- Plays JOJ-family channels by signing in through JOJ/Tivio, resolving a fresh
  DASH/HLS URL, and handing it to bundled `DASH.js`.
- Plays Markíza-family channels (`MARKÍZA`, `DOMA`, `DAJTO`, `MARKÍZA KRIMI`,
  `MARKÍZA KLASIK`) TV-locally by resolving their official embed HLS URLs and
  decrypting AES-128 in bundled `HLS.js`.
- Plays selected free Slovak, Czech, German, and Austrian channels from
  official broadcaster/player sources.
- Plays selected free international news, documentary, true crime, sports,
  business, music, and weather channels from official direct HLS, NBC Bento, and
  YouTube Live sources.
- Asks Samsung AVPlay to start adaptive streams at the highest available bitrate.
- Shows a large channel-card grid with channel mark, quality, and current
  programme text where a programme guide entry is available.
- Includes separate TV-local test paths when a channel needs playback experiments.
- Stores the JOJ login only in the local private build file
  `js/local-credentials.js`, which is intentionally gitignored.

## App Files

- `config.xml`: Tizen manifest. The TV launcher name comes from `<name>Telka</name>`.
- `icon.png`: 512x512 packaged Samsung TV launcher icon, generated from the
  vintage wooden CRT reference image.
- `assets/logos/`: local PNG copies of channel logos used on the home screen.
- `index.html`: TV UI, channel grid, overlay, sidebar, and AVPlay/HTML5 player stage.
- `css/app.css`: TV layout and full-screen playback UI behavior.
- `js/channels.js`: channel catalog (`channels`, `channelOrder`, `uiByChannel`), EPG/weather config, and shared `Telka.util`/`Telka.net` helpers.
- `js/guide.js`: Bratislava & world weather, synchronized clocks, and XMLTV/broadcaster EPG parsers.
- `js/player.js`: AVPlay, HLS.js, DASH.js, HTML5 playback engines and all channel stream resolvers.
- `js/app.js`: home grid rendering, channel overlay, focus management, remote keys, and app startup.
- `js/hls.min.js`: bundled HLS.js build used for CT streams that AVPlay cannot prepare.
- `js/dash.all.min.js`: bundled DASH.js build used for all JOJ/Tivio channels
  because AVPlay can mute their audio after several minutes on this TV.
- `js/local-credentials.js`: local private JOJ credentials, gitignored but packaged.
- `scripts/tizen-install.sh`: builds, signs, installs the `.wgt` onto the TV.
- `scripts/check.js`: quick syntax/config sanity check.
- `scripts/serve.js`: local browser preview server for the UI only.
- `scripts/cast.js`: optional CLI/LAN stream caster (`npm run cast`).
- `safari-extension/` + `scripts/build-safari-extension.sh`: signed macOS **Telka Cast**
  Safari Web Extension (installed to `/Applications/Telka Cast.app`) that detects
  live `.m3u8` / `.mpd` / `.mp4` / YouTube streams directly in Safari tabs and sends
  them to Telka on demand with zero background daemon.

## Tizen App Type

Telka is a Samsung TV Tizen web app packaged as a `.wgt`. Tizen Studio also
contains native-app tooling, but the public Samsung Smart TV sideload/test path
is built around web applications. In practice this app can use two TV-local
media routes:

- Samsung `webapis.avplay`, which is the native TV media engine exposed to web
  apps and is the most reliable path for most DASH/HLS channels.
- Browser `video` + MediaSource JavaScript players such as bundled HLS.js or
  DASH.js, useful when AVPlay cannot prepare a stream or when we need to compare
  behaviour.

The JOJ/Tivio channels now use the second route without adding any proxy or
external helper box.

## Channels

### JOJ/Tivio Channels

These require the baked-in JOJ account:

- `JOJ`: `tvChannels/LYyAwEjjqmj8kMY23Lqw`
- `PLUS`: `tvChannels/60K9GwR6CLApIHVyNYOj`
- `JOJKRIMI`: `tvChannels/0D9v2CuujVAlLJJTyLWd`
- `JOJ24`: `tvChannels/7tl6We5FhLyCfZcmSG6F`

The JOJ resolver uses:

- Firebase password sign-in.
- Tivio custom-token exchange.
- `https://europe-west3-tivio-production.cloudfunctions.net/getSourceUrl`
- DASH first, HLS second, because this TV handled DASH more reliably for the
  regular JOJ channels. All JOJ/Tivio channels now still resolve JOJ DASH URLs,
  but play them through bundled DASH.js instead of Samsung AVPlay to avoid the
  timed audio mute reproduced on multiple JOJ streams.

### Free Official Channels

These are wired from official broadcaster/player pages:

- `TA3`: official page `https://www.ta3.com/live`, runtime source script
  `https://embed.livebox.cz/ta3_v2_test/live-source.js`
- `TV LUX`: official page `https://www.tvlux.sk/nazivo/`, direct HLS stream from
  their page.
- `TV BA`: official page `https://www.tvbratislava.sk/livestream/`, direct HLS
  stream from their page.
- `CENTRAL`: official page `https://www.cetv.sk/live/`, direct DASH stream from
  their page.
- `TV8`: official page `https://www.tv8.sk/wp/?p=104`, direct HLS stream from
  their page.

### STVR Channels

These are wired from official STVR live pages and resolved as HLS first:

- `STVR 1`: `https://www.stvr.sk/televizia/live-1`
- `STVR 2`: `https://www.stvr.sk/televizia/live-2`
- `STVR SPORT`: `https://www.stvr.sk/televizia/sport`
- `STVR :24`: `https://www.stvr.sk/televizia/live-24`

Telka first tries STVR's live JSON directly. If the TV blocks that cross-origin
request, it tries a hidden official STVR embed frame to resolve the URL from the
STVR origin and then plays the stream with AVPlay. If STVR marks the current
programme as unavailable online, Telka shows an error instead of forcing playback.

### Czech Channels

These are wired from official Czech broadcaster/player sources:

- `CNN PRIMA`: `https://cnn.iprima.cz/index.php/vysilani`
- `TV NOE`: `https://www.tvnoe.cz/live`
- `CT1`: `https://www.ceskatelevize.cz/zive/ct1/`
- `CT2`: `https://www.ceskatelevize.cz/zive/ct2/`
- `CT24`: `https://www.ceskatelevize.cz/zive/ct24/`
- `CT SPORT`: `https://www.ceskatelevize.cz/zive/sport/`
- `CT:D`: `https://www.ceskatelevize.cz/zive/`
- `CT ART`: `https://www.ceskatelevize.cz/zive/art/`

The CT resolver asks the official live API for a fresh URL each time:

```text
https://api.ceskatelevize.cz/video/v1/playlist-live/v1/stream-data/channel/<encoder>
```

If CT marks the current programme as blocked for online viewing, Telka shows an
error instead of hanging on a black screen. `CT SPORT` is the most likely to do
this because sports rights change by programme.

The alternate CT24 page at `https://ct24.ceskatelevize.cz/video/zive-vysilani`
uses the same `CH_24` live encoder as the existing `CT24` button. The alternate
sport page at `https://sport.ceskatelevize.cz/zive-vysilani` includes the
existing `CT SPORT` encoder plus the CT Sport Plus event encoders added above.

The CT channels request the official CT HLS feed at up to `1080p`, then play it
through bundled full HLS.js instead of AVPlay. The app starts CT streams on the
highest returned HLS.js level so they do not stay on the low-resolution
diagnostic stream. `720p` was confirmed working on CT24 and is the fallback if
`1080p` ever becomes unstable on the TV.

`TV NOE` currently exposes a direct official HLS playlist through its QuickMedia
embed on the live page.

`CNN PRIMA` resolves through Prima's official JSON-RPC playout API using play id
`p650443`. The API returns a short-lived HLS URL, so Telka asks for a fresh one
each time the channel starts.

### International Channels

These were added from official live pages or broadcaster CDN manifests. Most
resolve to ordinary HLS streams and stay TV-local without a proxy; ABC NEWS uses
ABC News' official YouTube live entry because ABC's public Hudson HLS feed is
often only a slate.

- `ABC NEWS`: `https://www.youtube.com/@ABCNews/live`
- `CBS NEWS`: `https://www.cbsnews.com/live/`
- `NBC NEWS NOW`: `https://www.nbcnews.com/watch`
- `SKY NEWS`: `https://news.sky.com/watch-live`
- `LOCAL 4+`: `https://www.clickondetroit.com/live/`
- `DW`: `https://www.dw.com/en/live-tv/channel-english`
- `DAS ERSTE`: `https://www.ardmediathek.de/daserste/live/`
- `TAGESSCHAU24`: `https://www.ardmediathek.de/live/Y3JpZDovL2Rhc2Vyc3RlLmRlL3RhZ2Vzc2NoYXUvbGl2ZXN0cmVhbQ`
- `FRANCE 24`: `https://www.france24.com/en/live`
- `BLOOMBERG`: `https://www.bloomberg.com/live`
- `YAHOO FINANCE`: `https://www.youtube.com/@YahooFinance/live`
- `EURONEWS`: `https://www.euronews.com/live`
- `NHK WORLD`: `https://www3.nhk.or.jp/nhkworld/en/live/`
- `ACCUWEATHER NOW`: `https://www.accuweather.com/`
- `WEATHERNATION`: `https://www.weathernationtv.com/`
- `FOX WEATHER`: `https://www.foxweather.com/live`
- `FOX NEWS RADIO`: `https://www.foxbusiness.com/video/5599024308001`

Notes from the first pass:

- ABC News Live asks YouTube's player API for a fresh HLS manifest for ABC
  News' official live video `iipR5yUp36o`, then plays it with AVPlay. The TV
  build resolves that URL through a hidden opaque-origin frame, because YouTube
  accepts `Origin: null` metadata requests and can reject normal widget origins.
  The saved ABC page source showed ABC's DMP player and a Shield asset path; the
  direct Uplynk media URL from that path returned `404` outside the site player,
  while the public `abcnewshudson7` HLS feed showed ABC's blue slate. The ABC
  embed page was tested and rejected because it locked the TV WebView.
- ABC Weather and CBS News 24/7 currently top out at 720p.
- NBC News NOW resolves through NBC's public Bento video metadata and currently
  exposes a normal non-DRM HLS master up to 1080p. NBC's Playmaker/OneApp
  stream URLs in the page bundle advertise DRM and are not used.
- Sky News, DW, Das Erste, France 24, Bloomberg, Yahoo Sports, and NHK World
  currently expose 1080p HLS variants.
- Local 4+ currently exposes 720p HLS variants from WDIV's official live page.
- Tagesschau24 currently exposes 720p HLS variants.
- Euronews currently exposes 720p HLS variants.
- Yahoo Finance currently exposes 720p HLS variants.
- Yahoo Finance and Yahoo Sports are Yahoo EVPlayer/SAPI streams. Telka calls
  the public SAPI endpoint at play time and uses the returned tokenized
  Transmit Live HLS URL instead of baking in an expiring URL.
- DW uses the English live-TV page's `dwstream102` HLS manifest. The earlier
  `dwstream103` URL played a different-language DW feed.
- ABC News' older public master playlist exposed stale `abcnews8` child
  playlists that returned `404`, so Telka temporarily used `abcnewshudson8`.
  On 2026-05-23 the official `/live` page was checked again and its main player
  used `abc_live11`, whose public metadata returned the live
  `abcnewshudson7` HLS master. That Hudson feed can be only the blue ABC
  livestream slate, so Telka now uses ABC News' official YouTube live stream for
  ABC NEWS and does not silently fall back to Hudson when YouTube resolution
  fails. Telka still avoids the stale
  Disney/BAMGrid `profile/offset300` event playlist because its child playlist
  starts at media sequence `0` from 2018, so playback begins from the start of
  that event file instead of the live edge.
- ABC's `special-live-1` through `special-live-10` pages map to the
  `abcnewshudson1` through `abcnewshudson10` HLS event feeds. Checked on
  2026-05-22: all ten masters and first 720p media segments returned HTTP 200,
  but `special-live-1` through `special-live-9` later showed only the blue ABC
  slate and were removed from the active channel grid. `special-live-10`
  appeared to carry weather coverage on 2026-05-23, so Telka keeps it as
  ABC WEATHER.
- France 24's older static `live_web.m3u8` master still loads but points at
  dead/invalid Akamai child playlists; Telka now uses France 24's direct 1080p
  `live.france24.com` media playlist.
- NHK World's current working `media-tyo.hls.nhkworld.jp` master uses separate
  audio/video fMP4 tracks. Samsung AVPlay on this TV rejects it with
  `PLAYER_ERROR_NOT_SUPPORTED_FILE`, so Telka routes NHK World through HLS.js
  like the CT CMAF/fMP4 channels.
- FOX Weather's Fox Business live page exposes a cleaner direct 720p HLS
  playlist at `https://247wlive.foxweather.com/stream/index.m3u8`, replacing
  the earlier 1056x594 Uplynk path.
- FOX News Radio exposes a stable 720p HLS video/radio feed. It is a radio/news
  feed, not the provider-gated Fox News Channel cable stream.
- The older NHK Akamai `nhkworld-tv.akamaized.net` master exposed stale/broken
  child playlists from this location. The current working NHK path is
  `https://media-tyo.hls.nhkworld.jp/hls/w/live/index_1M.m3u8`.

Checked but not added from the May 2026 link audit:

- `https://www.foxnews.com/video/5614615980001` exposes the Fox News Channel
  HLS URL, but direct playlist access returns `403 Access Denied`; the page is
  a TV-provider/preview-gated stream.
- `https://www.foxbusiness.com/video/5640669329001` behaves the same for Fox
  Business Channel. The cable-channel playlist is visible in page metadata, but
  direct access is blocked.
- `https://www.foxbusiness.com/video/6396142192112` and
  `https://www.foxbusiness.com/video/6396156772112` exposed playable 720p HLS
  event feeds during testing, but the URLs are event-specific, not stable
  24/7 channels.
- `https://www.livenowfox.com` uses a Fox/Anvato live player config. The static
  page only exposed stale clip playlists during testing, so adding LiveNOW
  would need a resolver rather than a fixed URL.
- `https://edition.cnn.com/videos/fast/cnni-fast` and CNN live-video pages
  loaded their player pages, but no plain HLS manifest was exposed in the static
  page HTML.
- `https://www.channel4.com/now/C4` exposes a Channel 4 live app that depends
  on AIS/FourID/Yospace player services. No direct non-DRM HLS manifest was
  exposed in the static page, so it is not TV-local yet.
- `https://www.cxtvlive.com/live-tv/the-weather-channel` exposed a playable
  1080p HLS URL, but the source is a third-party aggregator page rather than an
  official Weather Channel page, so it was deliberately not added.

### Progress Notes

- JOJ, PLUS, JOJKRIMI, JOJ24, JOJSPORT, TA3, TV LUX, TV BA, CENTRAL, TV8,
  STVR channels, CNN PRIMA, TV NOE, CT channels, and the international channels
  above have TV-local playback paths.
- CT24 with AVPlay failed during `prepareAsync` even though AVPlay detected the
  stream bitrate. The CT HLS playlist uses CMAF/fMP4 and separate audio tracks,
  which this older TV firmware does not prepare cleanly through AVPlay.
- CT24 with `hls.light.min.js` loaded the manifest and video fragment but did not
  append to the video buffer.
- CT24 works with full `hls.min.js`, including the separate audio path.
- CT24 at `720p` worked and selected `level 3 720p`.
- CT24 at `1080p` works and selected `level 4`; the app now logs the level
  height too, so future runs should report `level 4 1080p`.
- Revert `ctQuality` in `js/channels.js` to `720p` if 1080p ever stutters.
- CT1, CT2, CT SPORT, CT:D, and CT ART now use the same HLS.js playback path as
  CT24. CT1 and CT ART currently expose unblocked 1080p HLS manifests; CT2,
  CT SPORT, and CT:D may be blocked/off-air depending on rights and programme.
- CT Sport Plus event slots `CH_28`, `CH_29`, `CH_30`, `CH_MP_01`, and
  `CH_MP_03` were discovered from official CT live pages and added with the same
  1080p HLS.js path. These are event channels, so some may show a CT holding
  stream, be off-air, or be rights-blocked when no supported event is live.
- AVPlay channels now receive the Samsung `STARTBITRATE=HIGHEST` adaptive hint
  before `prepareAsync`, so DASH/HLS sources that expose 720p or 1080p should
  start at the best available quality instead of climbing slowly from a low rung.
  The TV log also tries to print AVPlay stream info after start and after
  buffering, but those resolution numbers are advisory. Some streams, including
  Das Erste, can show an early/stale `480x270` stream-info value even while the
  bitrate event and visible picture are clearly high quality.
- The AVPlay start watchdog now treats `PLAYING` as success. Previously it could
  keep counting after playback had already started and print a false
  `AVPlay did not reach READY` message.
- When playback stops or switches, Telka now logs one final resolution sample:
  `AVPlay info before stop` for native playback, or `HTML5 video before
  HLS.js/DASH.js stop` for browser-player channels.
- JOJSPORT's HLS-first test failed on the TV: AVPlay detected bitrate but stayed
  in `IDLE` and never reached `READY`. JOJSPORT is back on the DASH-first path.
  Its earlier DASH path twice showed a repeatable audio mute after roughly
  6 minutes 30 seconds while video continued, so that remains the thing to
  investigate without breaking live playback.
- JOJSPORT's attempted 720p AVPlay cap did not actually force a lower rendition:
  the TV still reported/selects the 1080p stream. That means the repeated
  6 minute 30 second audio mute has not yet been proven independent of the
  1080p rendition; it only proves that Samsung AVPlay ignored or overrode that
  bitrate/resolution cap on this DASH source.
- `JOJSPORT TEST` proved the workaround: the same resolved JOJSPORT DASH URL
  played through bundled DASH.js and browser MediaSource continued for a long
  run without the 6:30 audio mute. Normal JOJ/Tivio channels now use that
  DASH.js path, which points at Samsung AVPlay's DASH audio handling as the
  likely culprit.
- PLUS, JOJ, and JOJKRIMI later reproduced the same timed audio-drop symptom,
  so `JOJ`, `PLUS`, `JOJKRIMI`, `JOJ24`, and `JOJSPORT` all use the same bundled
  DASH.js route now. CT channels already use HLS.js for a different reason:
  AVPlay could not prepare their CMAF/fMP4 HLS streams cleanly.
- ABC News, France 24, and NHK World were later tested on the TV after their
  first addition. ABC and France 24 stalled in AVPlay `IDLE` because their
  original master manifests pointed at stale child playlists. They now use
  direct live media playlists. NHK World hit `PLAYER_ERROR_NOT_SUPPORTED_FILE`
  in AVPlay because of separate fMP4 audio/video tracks, so it now uses HLS.js.

### Current Quality Audit

These values were measured from live manifests on 2026-05-20 and can change by
programme or provider policy:

| Channel group | Current maximum observed |
| --- | --- |
| JOJ, PLUS, JOJKRIMI, JOJ24, JOJSPORT | 1080p DASH, about 5.5 Mbps |
| TA3 | 720p HLS, about 2.7 Mbps |
| TV LUX | 720p HLS, about 3.7 Mbps |
| TV BA | 1080p HLS, about 3.9 Mbps |
| CENTRAL | 540p DASH |
| TV8 | 360p HLS, about 1.0 Mbps |
| STVR public live feeds | 480p HLS, about 1.7 Mbps when online |
| CNN PRIMA | 360p HLS, about 0.7 Mbps |
| TV NOE | 720p HLS, about 1.7 Mbps |
| ABC WEATHER, CBS NEWS | 720p HLS |
| ABC NEWS | 720p YouTube live HLS |
| NBC NEWS NOW, DW, DAS ERSTE, FRANCE 24, BLOOMBERG, NHK WORLD, YAHOO SPORTS | 1080p HLS |
| EURONEWS | 720p HLS |
| TAGESSCHAU24 | 720p HLS |
| YAHOO FINANCE | 720p HLS |
| FOX WEATHER, FOX NEWS RADIO | 720p HLS |
| CT1, CT24, CT ART | 1080p HLS, about 6.4 Mbps |
| CT SPORT+ 28, 29, 30, MP1, MP3 | 1080p HLS, about 6.4 Mbps when online |
| CT2, CT SPORT, CT:D | blocked/off-air during the audit |

### Programme Guide

The home screen renders channels as large cards in the main area and keeps the
status/log panel in the right sidebar. Each card shows:

- channel mark and name
- best known stream quality
- current programme, when available

During full-screen playback, Telka briefly shows the same channel, current
programme, and time range as a non-focusable overlay when a channel starts or is
changed.

The sidebar is intentionally quiet: local Bratislava time and weather at the top,
a readable world-weather list with city-local times beneath it, and the system
log anchored at the bottom. Weather comes from the no-key Open-Meteo forecast API
and refreshes periodically while the app is open. World-weather city requests are
staggered and retried so older Tizen networking is less likely to drop a random
city row. City clocks do not wait for weather refreshes: each city has a local
IANA timezone in `js/channels.js`, and one shared minute-boundary timer in
`js/guide.js` updates both
the Bratislava clock and all city-local clocks from the same `Date` value so
they cannot drift out of sync.

Programme text is loaded from the public XMLTV guide at
`https://iptv-epg.org/files/epg-cz.xml`. That guide currently covers many of the
channels in Telka, including JOJ, PLUS, JOJ24, JOJSPORT, TA3, TV LUX, STVR 1,
STVR 2, STVR SPORT, STVR :24, CNN PRIMA, TV NOE, TV8, and CT channels. Channels
that do not have a reliable guide mapping show a clear live-broadcast fallback
instead of an empty card. In local desktop preview this request may be blocked by
browser CORS rules; the TV build has broad Tizen network access configured in
`config.xml`.

Always-on international feeds currently use continuous guide cards instead of a
scraped schedule: ABC NEWS, ABC WEATHER, CBS NEWS, NBC NEWS NOW, SKY NEWS,
LOCAL 4+, DW, FRANCE 24, BLOOMBERG, YAHOO FINANCE, EURONEWS, NHK WORLD,
FOX WEATHER, FOX NEWS RADIO, and YAHOO SPORTS. Telka shows each
service's live title with a `00:00 - 24:00` range, and only uses this when no
richer guide entry exists.

The guide loads on startup and then refreshes lazily: when full-screen playback
returns to the channel grid, Telka reloads guide data only if the last refresh is
older than five minutes. It does not poll guide data in the background during
playback.

Das Erste and Tagesschau24 programme cards use ARD's public now/next API:
`https://programm-api.ard.de/nownext/api/channel?...`. That endpoint sends CORS
headers and returns the current ARD event with start/end times, so these cards
can show real programme text without adding another XMLTV feed.

STVR programme cards use STVR's own live snippets for STVR 1, STVR 2, STVR
SPORT, STVR :24, STVR O, and STVR NR SR. This overrides the external XMLTV feed
because `DVOJKA.cz` was observed showing misleading overnight data.

Guide mapping note: `JOJKRIMI` is parsed from
`https://tv-program.aktuality.sk/stanica/joj-krimi/` because `epg-cz.xml`
dropped the old `WAU.cz` identifier.

Guide mapping note: `MARKÍZA`, `DOMA`, `DAJTO`, `MARKÍZA KRIMI`, and
`MARKÍZA KLASIK` are synced from Markíza's official JSON EPG endpoint at
`https://www.markiza.sk/api/v1/program/epg/648?day=YYYY-MM-DD`, which also fills
`MARKÍZA KLASIK` (absent from `epg-cz.xml`).

Guide mapping note: `TV8` maps to `TVOSEM.cz`, `SENZI TV` to `SENZITV.cz`,
`RETRO MUSIC TV` to `RETROMUSICTV.cz`, `DELUXE MUSIC` to `DELUXEMUSIC.cz`,
`CT24` to `CT24.cz`, `CT:D` to `CTD.cz`, `CT ART` to `CTart.cz`, and `STVR :24`
fallback to `STVR24.cz`.

Local and official broadcaster guide sources:

- `JOJKRIMI` is parsed from `https://tv-program.aktuality.sk/stanica/joj-krimi/`.
- `MARKÍZA`, `DOMA`, `DAJTO`, `MARKÍZA KRIMI`, and `MARKÍZA KLASIK` are loaded
  from Markíza's official JSON EPG endpoint at
  `https://www.markiza.sk/api/v1/program/epg/648?day=YYYY-MM-DD`.
- `TV BA` is parsed from the small hourly schedule embedded on the official
  livestream page at `https://www.tvbratislava.sk/livestream/`.
- `DAS ERSTE`, `TAGESSCHAU24`, `BR FERNSEHEN`, `WDR`, `NDR`, `HR-FERNSEHEN`,
  and `ARD-ALPHA` use ARD's public now/next API at
  `https://programm-api.ard.de/nownext/api/channel`.
- `ORF III`, `W24`, and `DOKUSAT` are parsed from their official schedule pages
  (`tv.orf.at/program/orf3/index.html`, `w24.at/Programm/Heute`, and
  `dokusat.de/tv-programm`).
- STVR programme cards are loaded from
  `https://www.stvr.sk/json/snippet/broadcast_live_all.json?channels=1,2,3,15`.

### Channel Logos

The home screen uses local PNG channel logos from `assets/logos/` with the old
text marks as a fallback. The first logo pass came from:

- embedded JOJ live-page channel metadata for JOJ, PLUS, JOJKRIMI, and JOJ24
- official STVR logo ZIPs for STVR 1, STVR 2, STVR SPORT, and STVR :24
- iptv-org channel/logo metadata for TA3, TV LUX, TV BA, CNN PRIMA, and CT logos
- official site assets for CENTRAL and TV8
- Wikimedia/Commons-hosted assets for TV NOE and CT logos where iptv-org pointed
  there
- Wikimedia/Commons-hosted assets for ABC News, CBS News, DW, France 24, NHK
  World, and FOX Weather
- Wikimedia/Commons-hosted assets for Das Erste and Tagesschau24
- official NBC News site asset for NBC NEWS NOW
- official Fox News Radio site asset for FOX News Radio
- iptv-org logo metadata for Bloomberg and Euronews

Quality bump findings:

- `MARKÍZA`, `DOMA`, `DAJTO`, `MARKÍZA KRIMI`, and `MARKÍZA KLASIK` plus the
  expanded Slovak, Czech, German, Austrian, documentary (including `LOVE NATURE
  4K`, `CURIOSITY NOW`, `DOCUMENTARY+`, `TERRA MATER WILD`, `VICE TV`), true
  crime, sports (`RED BULL TV`, `NBC SPORTS NOW`), and global news (`REUTERS
  TV`, `CBC NEWS`, `SCRIPPS NEWS`, `ABC NEWS AU`, `EURONEWS DE`, `AFRICANEWS`,
  `ARIRANG TV`, `I24NEWS`, `WION`) lineup are catalogued in [Channel Inventory](docs/CHANNELS.md).
- `JOJ`, `PLUS`, `JOJKRIMI`, `JOJ24`, `TV BA`, and working CT
  channels expose 1080p paths.
- `CENTRAL` currently publishes a 540p DASH stream in its official player; no
  720p/1080p public variant was found.
- `TV8` has a higher-bitrate alternate stream, but it is 720x288, not a real
  720p improvement; the app keeps the current 360p playlist because it is the
  clean official TV8 live feed.
- `STVR` public live JSON currently exposes usable HLS up to 480p. STVR also
  advertises DASH URLs, but those returned 404 during testing, so the app stays
  on the working HLS route.
- `CNN PRIMA` was tested with Prima's valid device types; the public playout API
  returned only the 360p profile for this free stream.

Markiza live channels (`MARKÍZA`, `DOMA`, `DAJTO`, `MARKÍZA KRIMI`, and
`MARKÍZA KLASIK`) are now included TV-locally without a proxy:

- `Telka` fetches `https://media.cms.markiza.sk/embed/<slug>` directly from the
  top-level widget, extracts the signed CRA/CDN77 `.m3u8` URL, and plays it
  through bundled `HLS.js` with `enableSoftwareAES: true`.
- Earlier `AVPlay` tests failed with `PLAYER_ERROR_NOT_SUPPORTED_FILE` because
  the playlists use external HTTPS `AES-128` keys (`ingest.cms.markiza.sk`),
  and iframe-injected `HLS.js` failed because Tizen blocked XHRs inside the
  cross-origin iframe. Top-level `HLS.js` resolves both issues cleanly.

## Remote Controls

- Arrow keys on the home screen: move focus through the channel grid. Left/right
  move across a row; up/down move to the previous or next row.
- Arrow Up/Down during full-screen playback: previous or next channel as a
  fallback if the TV does not deliver Channel Up/Down events.
- OK/Enter: activate the focused button on the home screen; during full-screen
  playback, re-show the current programme overlay and upper-right clock.
- Back/Return: stop playback; if focused in a text field, leave the field first.
- Channel Up/Down: switch to the previous or next channel in the Telka channel list.
- Media Play/Pause: pause or resume.
- Media Stop: stop playback.
- Red: play `JOJ`.
- Green: play `JOJ24`.
- Yellow: play `JOJKRIMI`.
- Blue: show controls again and focus the first button.

## Restarting On The TV

1. Hold `Back/Return` for a couple of seconds to exit the app.
2. Press `Home`.
3. Open `Apps`.
4. Launch `Telka` from installed/downloaded apps.

If the app tile still says `JOJPlayer`, the TV may be caching the old label.
After reinstalling this build, try leaving Apps and opening it again. If it still
does not update, delete the old app from Apps and reinstall.

## Local Preview

Local preview checks the UI only. Real AVPlay playback must be tested on the TV.

```sh
npm run check
npm run serve
```

Then open `http://localhost:8088`.

## Install Or Reinstall On Samsung TV

Set your Samsung TV's local IP (`<tv-ip>`) and Tizen Studio certificate profile
(`<cert-profile>`, typically stored under `~/SamsungCertificate/<cert-profile>`).

Build, sign, and install:

```sh
PATH="$HOME/tizen-studio/tools:$HOME/tizen-studio/tools/ide/bin:$PATH" ./scripts/tizen-install.sh <tv-ip> <cert-profile>
```

Relaunch without reinstalling:

```sh
PATH="$HOME/tizen-studio/tools:$HOME/tizen-studio/tools/ide/bin:$PATH" tizen run -p jojplayer1.JOJPlayer -s <tv-ip>:26101
```

Connect manually if needed:

```sh
PATH="$HOME/tizen-studio/tools:$PATH" sdb connect <tv-ip>:26101
```

## TV Developer Mode Checklist

1. On the TV, open `Apps`.
2. Enter developer mode.
3. Turn developer mode on.
4. Set the developer PC IP to this Mac's local IP.
5. Restart Apps if Samsung asks for it.
6. Install from this Mac with `scripts/tizen-install.sh`.

## Troubleshooting

- Stuck on `Resolving`: wait up to 15 seconds. The app should now time out and
  show an error. Press `Back/Return`, then try another channel.
- Black screen after a channel starts: press `Back/Return`, then reopen the
  channel. If it repeats, that stream format may not be accepted by this firmware.
- App disappeared or old name remains: open `Apps`, search for `Telka`; if only
  `JOJPlayer` appears, delete it and reinstall this build.
- TV connection fails: check that the TV is awake, developer mode is still enabled,
  and the IP address is correct. If the TV shows the expected IP but SDB still
  cannot connect, restart the local SDB server; see
  [Operations](docs/OPERATIONS.md#manual-sdb-checks).
- JOJ login fails: confirm `js/local-credentials.js` exists locally before building.
  Do not commit that file or share the generated `.wgt`.

## Adding A Channel

1. Add a new entry to the `channels` object in `js/channels.js` (and `uiByChannel` + `channelOrder`).
2. If it is a static HLS/DASH URL, set `streamUrl`.
3. If it needs a fresh URL, add a resolver function in `js/player.js` and call it from
   `resolveChannelSource`.
4. Add a PNG logo to `assets/logos/<channelKey>.png` if possible.
5. Run `npm run check`.
6. Reinstall with `scripts/tizen-install.sh`.

Use official/free broadcaster streams only. Avoid random IPTV aggregator URLs;
they tend to break, and they can be legally murky.
