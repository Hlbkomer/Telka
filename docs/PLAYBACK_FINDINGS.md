# Telka Playback Findings

This document captures the useful experiments and dead ends discovered while
making Telka reliable on the Samsung TV.

## TV And Playback Context

The target TV is a Samsung QE65Q60R/Tizen generation set. The built-in browser
does not render many modern live pages properly, so Telka avoids full browser
pages and plays streams directly.

There are three playback routes:

- Samsung `webapis.avplay`: default route and usually best for normal HLS/DASH.
- HLS.js with browser MediaSource: used when AVPlay cannot prepare a valid HLS
  feed.
- DASH.js with browser MediaSource: used for all JOJ/Tivio channels because
  AVPlay has a repeatable audio failure on those JOJ DASH streams.

There is no proxy in the current app. All successful channels are TV-local.

## Samsung AVPlay Notes

AVPlay works well for:

- JOJ, JOJKRIMI, JOJ24
- TA3, TV LUX, TV BA, CENTRAL, TV8
- STVR HLS feeds
- CNN PRIMA
- TV NOE
- most simple international HLS feeds

The app sets:

```text
ADAPTIVE_INFO=STARTBITRATE=HIGHEST
```

before `prepareAsync` for AVPlay channels. This nudges the TV to start at the
best available rendition instead of climbing slowly from a low rung.

The app also runs a start watchdog. If AVPlay never reaches `READY` or
`PLAYING`, the log prints repeated `Waiting for AVPlay: <state>` messages and
eventually `AVPlay did not reach READY/PLAYING`.

AVPlay stream-info logging is advisory, not authoritative. On Das Erste and
some other adaptive HLS/DASH channels, `PLAYER_MSG_BITRATE_CHANGE` can report a
high bitrate while `getCurrentStreamInfo()` briefly reports a tiny resolution
such as `480x270`. The picture on the TV and the bitrate event show that the
stream has selected a high-quality rung; the resolution field appears to be
stale or sampled before the video pipeline has fully settled. Telka now delays
AVPlay info probes until after start/buffering and only logs changes, so the
sidebar should be less misleading.

When playback is stopped or a channel switch closes the current stream, Telka
also logs a final resolution sample before tearing the player down. Native
channels use `AVPlay info before stop`; HLS.js and DASH.js channels use the
HTML5 video element's settled `videoWidth`/`videoHeight` and log
`HTML5 video before HLS.js stop` or `HTML5 video before DASH.js stop`.

## CT Channels

Problem:

- CT24 and other Czech TV feeds were valid HLS, but AVPlay failed during prepare
  or produced black video.
- Logs included `Prepare failed` or AVPlay staying idle after detecting bitrate.

Cause:

- CT HLS uses CMAF/fMP4 and separate audio/video behavior that this firmware
  does not prepare cleanly in AVPlay.

Working solution:

- Request official CT HLS at up to 1080p through the CT live API.
- Play CT feeds through bundled full HLS.js.
- Force HLS.js to the highest returned level after manifest parse.

Confirmed:

- CT24 worked at 720p.
- CT24 later worked at 1080p and logged the selected level.
- CT1 and CT ART exposed working 1080p feeds during testing.
- CT2, CT SPORT, and CT:D may be blocked/off-air depending on programme rights.
- CT Sport Plus event channels are valid event feeds but can be idle when no
  event is live.

Fallback:

- If CT 1080p ever stutters, set CT channel `ctQuality` values back to `720p`.

## JOJ/Tivio Channels

Problem:

- JOJSPORT over AVPlay DASH played video, but audio muted after about 6 minutes
  30 seconds while video continued.
- PLUS, JOJ, and JOJKRIMI later reproduced the same symptom.
- A temporary 720p AVPlay cap did not actually force 720p; the TV still selected
  1080p.
- An HLS-first JOJSPORT test failed: AVPlay detected bitrate but stayed in
  `IDLE` and never reached `READY`.

Working solution:

- Resolve the same JOJ DASH URLs through the normal JOJ/Tivio API.
- Play those DASH URLs through bundled DASH.js instead of AVPlay.

Result:

- `JOJSPORT TEST` with DASH.js ran for a long watch without the timed audio mute.
- `JOJ`, `PLUS`, `JOJKRIMI`, and `JOJ24` use that DASH.js path (`JOJSPORT` was
  later removed after verifying it is gated behind paid JOJ Play Premium; see
  the lineup cleanup notes below).

Interpretation:

- The likely problem is Samsung AVPlay's handling of these JOJ DASH audio paths
  on this firmware, not the channel sources themselves.

## STVR

Initial issue:

- STVR :24 could get stuck on `Resolving`.

Working solution:

- Try STVR's live JSON directly.
- If cross-origin rules block the direct fetch on the TV, load a hidden official
  STVR embed frame and resolve from the STVR origin.
- Prefer HLS because STVR's advertised DASH URLs returned 404 during testing.

Notes:

- STVR feeds are usually 480p.
- Some STVR channels are not always broadcasting.
- Some programmes may be unavailable online due to rights.
- On 2026-05-24, the XMLTV `DVOJKA.cz` guide entry showed misleading overnight
  data for `STVR 2`, while STVR's own live page/snippet identified the channel's
  official now/next state. Telka now overrides XMLTV for STVR channels using
  STVR's `broadcast_live_all.json` snippets, with the same hidden STVR-origin
  bridge fallback pattern used by the stream resolver. STVR snippets can have
  odd timing such as negative `elapsed`, but Telka still prefers them so the
  card matches STVR's official page instead of unrelated XMLTV data.

## International Channels

### 2026-05-24 YouTube Live Resolver

What changed:

- Telka can now play public YouTube live channels without embedding the YouTube
  player. The app asks YouTube's player API for a fresh `hlsManifestUrl`, then
  hands that `googlevideo.com` HLS URL to AVPlay.
- The resolver uses YouTube's Android player client profile:
  `clientName: ANDROID`, `clientVersion: 20.10.38`, `androidSdkVersion: 35`.
- On the TV, normal widget-origin requests can fail, while local tests showed
  YouTube accepting requests with `Origin: null`. Telka therefore creates a
  hidden sandboxed `data:` iframe, performs the metadata request inside that
  opaque-origin frame, and receives the HLS URL back with `postMessage`.
- The iframe is metadata-only. It does not load the visible YouTube player, so
  it avoids the WebView lockups seen with full broadcaster embeds.
- For rotating channel live pages, Telka can call YouTube's
  `navigation/resolve_url` and `browse` endpoints inside the same hidden frame,
  collect the current video IDs from `/@channel/live`, and then try those IDs
  with the Android player API.
- `index.html` allows `data:` and `blob:` in `frame-src` so the hidden resolver
  frame can run.
- The direct `postJsonAsText` request remains as a fallback diagnostic path, but
  channels should not silently fall back to known slate URLs because that hides
  resolver failures.

When this trick is useful:

- Public YouTube live streams that return `streamingData.hlsManifestUrl`.
- Broadcaster streams where the YouTube live video ID is stable, or where a
  configured `youtubeLivePageUrl` can discover the current IDs from
  `/@channel/live`.
- Comparison channels, because YouTube sometimes offers a better rendition than
  the broadcaster's public HLS.

Limits:

- It does not bypass login, age gates, DRM, members-only streams, region blocks,
  or streams where YouTube does not return HLS.
- Some YouTube live IDs rotate. For those, use `youtubeLivePageUrl` so the app
  refreshes the channel live page before calling the player API.
- YouTube HLS manifests are adaptive. Samsung's early `AVPlay info` dimensions
  can be stale; use visible quality and `PLAYER_MSG_BITRATE_CHANGE` as better
  clues.

YouTube candidates verified on 2026-05-24:

| Channel | Video ID | Result | Top observed HLS |
| --- | --- | --- | --- |
| ABC NEWS | `iipR5yUp36o` | Kept as main ABC NEWS | 720p30, about 3.0 Mbps |
| AL JAZEERA | `gCNeDWCI0vo` | Added as trial | 1080p30, about 4.6 Mbps |
| TRT WORLD | `eIBtiuI1eQ8` | Added as trial | 1080p30, about 4.6 Mbps |
| CNA | `XWq5kBlakcQ` | Added as trial | 1080p30, about 5.4 Mbps |
| LIVENOW FOX | `7kaCJQ7k6n8` | Added as trial | 720p30, about 2.4 Mbps |
| DW YT | `LuKwFajn37U` | Added as native-stream comparison | 1080p60, about 5.6 Mbps |
| SKY NEWS YT | `YDvsBbKfLPA` | Added as native-stream comparison | 1080p60, about 7.2 Mbps |
| FRANCE 24 YT | `Ap-UM1O9RBU` | Added as native-stream comparison | 1080p30, about 4.6 Mbps |
| BLOOMBERG YT | `iEpJwprxDdk` | Added as native-stream comparison | 1080p30, about 4.6 Mbps |
| EURONEWS YT | `pykpO5kQJ98` | Added as native-stream comparison | 720p30, about 2.4 Mbps |
| FOX WEATHER YT | `wt6SIE7BXS8` | Added as native-stream comparison | 1080p30, about 5.4 Mbps |
| NBC NEWS YT | `hHpdHz5i3z4` | Added as NBC comparison | 1080p30, about 5.4 Mbps |
| CNBC MARATHON | `9NyxcX3rhQs` | Added as trial | 1080p30, about 4.6 Mbps |
| CNBC TV18 | `1_Ih0JYmkjI` | Added as trial | 1080p30, about 4.6 Mbps |
| LIVENOW FOX 24/7 | `C96oohpWBGw` | Added as LiveNOW comparison | 720p60, about 4.4 Mbps |
| FOX NEWS EVENT | `/@FoxNews/live`, fallback `4w7XZNjY93s` | Kept as watchlist | Current page listed archived events only; no HLS returned on 2026-05-24 |
| FOX 11 LA | `8u8pQ_uLGjo` | Added as trial/local feed | 720p60, about 4.4 Mbps |
| CNN NEWS18 | `/@cnnnews18/live`, fallback `ismdJkc2VwI` | Kept as rotating live-page entry | 1080p30, about 5.4 Mbps |
| CNN NEWS18 TV | `rfDx1HMvXbQ` | Kept as fixed live-TV-style feed | 1080p30, about 5.4 Mbps |

IDs checked but not added as separate new entries:

- `iipR5yUp36o` was already `ABC NEWS`.
- `7kaCJQ7k6n8` was already the original `LIVENOW FOX` trial.
- `BIFR6ZOG0t8` was the original `CNN NEWS18` trial, but the entry now uses
  `/@cnnnews18/live` so it can follow ID rotations.
- Repeated user-submitted URLs were deduplicated before testing.
- `FuuC4dpSQ1M` (`NASA ISS`) was removed from the trial block.
- `52Ont9imJEI` was removed after Sky stopped returning a YouTube HLS URL for
  it; `SKY NEWS YT` now uses the working `YDvsBbKfLPA` live ID.
- `FOX NEWS EVENT` is kept as a watchlist entry. Telka now refreshes
  `https://www.youtube.com/@FoxNews/live` at play time and tries the discovered
  video IDs, with `4w7XZNjY93s` as the fallback. As of 2026-05-24, Fox News
  resolves to archived event videos with fixed durations and only low-quality
  progressive MP4 fallback formats. Telka intentionally does not play those,
  because that would start old clips instead of a live channel. The entry may
  begin working when `/@FoxNews/live` exposes a current event that returns HLS.
- The numbered CNN-News18 topical trials (`GdhinVkdWng`, `Vd3yU3pU_Eg`,
  `KPG1D00I63c`, `5SAABoFXeCY`, `_Air0fvIvFc`, and `p3PIQyUQcps`) were removed
  after several proved to be short-lived event streams. `_Air0fvIvFc` had
  already ended, and `p3PIQyUQcps` no longer returned HLS. The retained entries
  are the rotating channel live page and the live-TV-style `rfDx1HMvXbQ` feed.

### ABC News

Problem:

- The first `abcnews8` master loaded but its child playlists returned 404.
- TV logs showed AVPlay stuck in `IDLE` and then
  `PLAYER_ERROR_NOT_SUPPORTED_FILE`.

Earlier working solution:

- Use the `abcnewshudson8` media playlist directly.

Current solution:

- On 2026-05-23, the official `https://abcnews.com/live` page exposed
  `abc_live11` for its main live player.
- ABC's public `/proxy/distro/getVideo?id=abc_live11` metadata returned
  `streams.m3u8.16x9` as
  `https://abcnews-streams.akamaized.net/hls/live/2023566/abcnewshudson7/master.m3u8`,
  matching `https://abcnews.com/live/video/special-live-11/`.
- The returned Hudson playlist is a normal sliding live HLS playlist with a high
  media sequence and 720p variants.
- The ABC browser player also receives Disney/Shield playback metadata
  (`streams.shield` and `streams.dmp.playbackToken`). On 2026-05-23 that path
  returned a fresh Uplynk stream URL, but the direct URL responded `404` when
  validated outside ABC's site player.
- Current Hudson 7 and Hudson 8 frame captures showed ABC's blue livestream
  coverage slate, which explains why Telka can differ from the browser page even
  when `special-live-11` is mapped to ABC NEWS correctly.
- The ABC embed route
  `https://abcnews.com/video/embed?id=abc_live11&autoplay=true` was tested on
  the TV and rejected because it showed a black screen and locked the app.
- The working route is ABC News' official YouTube live video
  `https://www.youtube.com/watch?v=iipR5yUp36o`. Telka asks YouTube's Android
  player API for a fresh `hlsManifestUrl` each time ABC NEWS starts, then hands
  that HLS URL to AVPlay. The TV build uses a hidden opaque-origin resolver
  frame for that metadata request because YouTube accepts `Origin: null` but can
  reject normal widget origins. Telka does not silently fall back to the
  slate-only Hudson HLS feed.
- On 2026-05-24, `https://www.youtube.com/@ABCNews/live` resolved to the same
  `iipR5yUp36o` video ID. The YouTube HLS ladder topped out at `1280x720`,
  30fps, about 2.97 Mbps. Because the picture could look softer than expected
  when AVPlay opened the adaptive master, ABC NEWS now selects the highest
  YouTube HLS child playlist directly before opening AVPlay.
- The Hudson 7 HLS URL remains documented as the public reference returned by
  ABC metadata, but it is not the preferred ABC NEWS playback path.
- If AVPlay logs `320x180` beside `PLAYER_MSG_BITRATE_CHANGE BITRATE:4058752`,
  trust the bitrate more than Samsung's stream-info dimensions: the Hudson 7
  master maps `4058752` to a `1280x720` variant.
- Do not use the Disney/BAMGrid `profile/offset300` event playlist here. Its
  child playlists are named `vod.m3u8`, start at `#EXT-X-MEDIA-SEQUENCE:0` with
  a 2018 program date, and make the app play from the beginning instead of the
  current live edge.

ABC special-event streams:

- Checked on 2026-05-22 from the official `abcnews.com/live/video/special-live-*`
  pages.
- The site bundle maps the numbered special event feeds to the
  `abcnewshudson1` through `abcnewshudson10` HLS paths.
- All ten direct 720p media playlists and their first media segments returned
  HTTP 200:
  `https://abcnews-streams.akamaized.net/hls/live/2023560/abcnewshudson1/master_4000.m3u8`
  through
  `https://abcnews-streams.akamaized.net/hls/live/2023569/abcnewshudson10/master_4000.m3u8`.
- `special-live-1` through `special-live-9` were listed temporarily as ABC
  SPECIAL 1-9, but later showed only the blue ABC slate and were removed from
  the active channel grid.
- `special-live-10` maps to `abcnewshudson10` and was observed carrying weather
  coverage on 2026-05-23, so Telka labels it ABC WEATHER instead of
  ABC SPECIAL 10.
- ABC only promotes currently active event pages in the visible webpage UI; some
  numbered pages render generic/undefined page metadata while their HLS feeds
  remain available.

### DW

Problem:

- The first DW URL played a different-language DW feed.

Working solution:

- Use the English live page:
  `https://www.dw.com/en/live-tv/channel-english`
- It exposes `dwstream102`, with variants up to 1080p.

### France 24

Problem:

- The static `live_web.m3u8` master still loaded but pointed at dead/invalid
  Akamai child playlists.
- AVPlay stayed in `IDLE`.

Working solution:

- Use the direct `live.france24.com` 1080p media playlist.

### NHK World

Problem:

- The current NHK master is valid and exposes 1080p, but AVPlay rejects it with
  `PLAYER_ERROR_NOT_SUPPORTED_FILE`.

Cause:

- The feed uses separate audio/video fMP4 tracks.

Working solution:

- Route NHK World through HLS.js.

### Fox Weather

Finding:

- The first Uplynk path worked but exposed a 1056x594 variant.
- The Fox Business live page exposed a cleaner 720p HLS path:
  `https://247wlive.foxweather.com/stream/index.m3u8`

Current app uses the 720p path.

### Fox News Radio

Finding:

- `https://www.foxbusiness.com/video/5599024308001` exposes a stable 720p
  Fox News Radio video/radio HLS feed.
- This is not the provider-gated Fox News Channel cable stream.

### NBC News NOW

Checked on 2026-05-20:

- `https://www.nbcnews.com/watch` is a Next.js FAST-channel page.
- The page bundle includes NBC Playmaker/OneApp live stream URLs, but those
  manifests advertise DRM/SAMPLE-AES/CENC and are not used.
- NBC's public Bento video metadata endpoint for `mmvo248671301631` exposes a
  normal non-DRM HLS asset:
  `https://nnaa-nbcnn-lzaj01.fast.nbcuni.com/live/master.m3u8`.
- That master uses regular transport-stream HLS variants up to 1080p, so Telka
  resolves it from Bento metadata at play time and sends it to AVPlay.
- The same metadata response also lists other NBC FAST feeds such as Sky News,
  Dateline 24/7, TODAY All Day, NBC Sports NOW, and Spanish-language NBC feeds.

### Sky News

Checked on 2026-05-20:

- `https://news.sky.com/watch-live` exposes ordinary HLS URLs in the live page.
- The dynamic and fallback masters both resolve from Sky's `skycdp.com` CDN and
  expose variants up to 1080p.
- Telka uses the shorter official fallback master:
  `https://linear901-oo-hls0-prd-gtm.delivery.skycdp.com/17501/sde-fast-skynews/master.m3u8`.

### Local 4+

Checked on 2026-05-20:

- `https://www.clickondetroit.com/live/` is WDIV/ClickOnDetroit's official
  Local 4+ live page.
- The Fusion `livestream/cyoa` page data includes a primary `Local 4+ Stream`
  asset with Google DAI HLS event id `-2ZiaXcPRBaDmq0dLLnpOQ`.
- The resulting master currently exposes variants up to 720p and is added as a
  normal AVPlay HLS channel for TV testing.

### Yahoo Finance And Yahoo Sports

Checked on 2026-05-20:

- `https://finance.yahoo.com/live/` and `https://sports.yahoo.com/watch/` are
  Yahoo EVPlayer apps. The static pages do not expose direct `.m3u8` or `.mpd`
  URLs.
- EVPlayer resolves streams through Yahoo SAPI:
  `https://video-api.yql.yahoo.com/v1/video/sapi/streams/<id>`.
- Yahoo Finance live uses `0e5fad3b-8b6f-38a4-991b-1e8a2823a616`; the returned
  Transmit Live master exposes variants up to 720p.
- Yahoo Sports Network uses `fdd25680-0984-3e11-8e40-83403921cd84`; the returned
  Transmit Live master exposes variants up to 1080p.
- The individual Yahoo Sports schedule programme IDs shown on the page returned
  `not found` from SAPI. The stable channel id is the page's hero/live network
  UUID instead.

Current app behavior:

- Telka calls Yahoo SAPI each time the channel starts, then plays the returned
  tokenized Transmit Live HLS URL through HLS.js.
- The tokenized HLS URLs should not be baked in directly because they include
  short-lived Brightcove/Transmit path tokens.

### ARD Mediathek

Checked on 2026-05-20:

- `https://www.ardmediathek.de/daserste/live/` and the encoded Das Erste live
  URL expose `https://daserste-live.ard-mcdn.de/daserste/live/hls/de/master.m3u8`
  directly in the page metadata/media collection.
- The Das Erste master redirects to the international ARD CDN path from this
  location and exposes variants up to 1080p.
- The encoded Tagesschau live URL exposes
  `https://tagesschau-live.ard-mcdn.de/tagesschau/live/hls/de/master.m3u8`.
- The Tagesschau master redirects to Akamai and exposes variants up to 720p.
- Both masters and ARD's `programm-api.ard.de/nownext` endpoint send permissive
  CORS headers, so Telka can use static AVPlay URLs plus the official ARD
  now/next API for programme cards.

## Markiza

Markiza live channels (`MARKÍZA`, `DOMA`, `DAJTO`, `MARKÍZA KRIMI`, `MARKÍZA KLASIK`) now play TV-locally without a proxy.

Earlier dead ends (in `markiza-tizen-test`):

- Direct Samsung `AVPlay` failed with `PLAYER_ERROR_NOT_SUPPORTED_FILE` because the Markiza CRA/CDN77 HLS media playlists use `#EXT-X-KEY:METHOD=AES-128` with external HTTPS keys from `ingest.cms.markiza.sk`.
- Running `HLS.js` inside the cross-origin `media.cms.markiza.sk` iframe via `javascript:` injection failed with `HTTP 0 / 0 bytes` on Tizen WebView XHRs.
- `webapis.avplay` is not exposed inside the remote Markiza iframe.

Working solution:

- Fetch `https://media.cms.markiza.sk/embed/<slug>` directly from the top-level Tizen widget (`file://` origin, which has `<access origin="*">`).
- Extract the signed CRA/CDN77 `.m3u8` URL directly from the embed HTML.
- Play the stream via top-level bundled `HLS.js` with `enableSoftwareAES: true` (the CRA/CDN77 master/variant/segments and `ingest.cms.markiza.sk` AES-128 key endpoint all serve `HTTP 200` with `Access-Control-Allow-Origin: *` and no `Referer` requirement).

## Fox, CNN, And LiveNOW Link Audit

Checked on 2026-05-20:

- Fox News Channel page exposed a direct-looking HLS URL, but the playlist
  returned `403 Access Denied`.
- Fox Business Channel behaved the same.
- Some Fox Business event pages exposed 720p HLS, but the URLs were
  event-specific, not stable channels.
- LiveNOW from FOX used a Fox/Anvato live player config. The static page exposed
  stale clip playlists, not a stable fixed live HLS URL.
- CNN FAST and CNN live-video pages loaded player pages, but no plain stable HLS
  manifest was exposed in static HTML.
- Channel 4's `/now/C4` live page loads a Channel 4 player app that depends on
  AIS/FourID/Yospace services. No direct TV-friendly HLS manifest was exposed in
  static HTML.
- The Weather Channel page found through `cxtvlive.com` exposed a valid 1080p
  HLS stream, but that page is a third-party aggregator rather than an official
  broadcaster source, so it is intentionally not in Telka.

Conclusion:

- Fox Weather and Fox News Radio were safe to add.
- Fox News Channel, Fox Business Channel, CNN FAST/live, LiveNOW, and Channel 4
  need a resolver or authenticated/provider-specific path and are not currently
  in the app.

## December 2026 Channel Expansion & Audit

Checked on 2026-12-29 from Slovakia:

- **Markíza breakthrough (`enableSoftwareAES: true`):** `playWithHlsJs` now
  enables `enableSoftwareAES: true` explicitly so AES-128 HLS decryption works
  reliably from the Tizen `file://` widget origin even when `crypto.subtle` is
  restricted on older Chromium 63. All five Markíza channels (`MARKÍZA`, `DOMA`,
  `DAJTO`, `MARKÍZA KRIMI`, `MARKÍZA KLASIK`) resolve directly from
  `https://media.cms.markiza.sk/embed/<slug>` without a proxy.
- **Separate-audio HLS routing:** Among the newly added German and Austrian
  channels, `BR FERNSEHEN`, `NDR`, `HR-FERNSEHEN`, `ARD-ALPHA`, `DELUXE MUSIC`,
  `DELUXE DANCE`, `DELUXE RAP`, and `HITRADIO Ö3` advertise separate
  `TYPE=AUDIO` tracks in their master playlists and are routed through `HLS.js`
  (`preferHlsJs: true`) to avoid AVPlay prepare/audio issues.
- **Confirmed geo-blocked or unavailable from Slovakia (not added):**
  - `TN Live` (TV Nova, `media.cms.nova.cz/embed/...`): geo-blocked to CZ.
  - `ZDF`, `ZDFneo`, `ZDFinfo`, `3sat`, `ARTE` (DE/FR): `HTTP 403` geo-block.
  - `ORF 1`, `ORF 2`, `ORF Sport+`, `ServusTV`: `HTTP 403` geo-block (`ORF III`
    returned `HTTP 200` and was added).
  - `SWR`, `rbb`, `phoenix`: `HTTP 403`; `MDR`, `ONE`, `Welt`, `OE24.TV`,
    `Krone.tv`: DNS/unavailable; `Óčko Black`: `HTTP 404`; `TV Raj`: `HTTP 403`;
    `TV Poprad`: timed out; `Markíza TN Live` HbbTV endpoint: `HTTP 400`.
- **EPG updates:** `epg-cz.xml` dropped `WAU.cz` and renamed `ČT24.cz` →
  `CT24.cz`, `ČT:D/ČTart.cz` → `CTD.cz` + `CTart.cz`, and `STV_24.cz` →
  `STVR24.cz`. `JOJKRIMI` now parses `tv-program.aktuality.sk/stanica/joj-krimi/`
  and all five Markíza channels sync from Markíza's official JSON EPG endpoint
  (`https://www.markiza.sk/api/v1/program/epg/648?day=YYYY-MM-DD`).
- **Retired/cleaned streams (2026-12-29/30):**
  - `JOJSPORT` HTTP 403 was verified as JOJ Play Premium gating (`premium: true`
    on `joj.sk/live/15-jojsport`), not a player bug; removed along with the
    occasional/event-only STVR feeds (`STVR O`, `STVR NR SR`), leaving the 4
    free JOJ channels, 4 always-on STVR channels, and 119 channels total.
  - All other Czech Prima live channels on `iprima.cz/zive` besides `CNN PRIMA`
    return `Geolock mismatch` from Slovakia, and Slovak Prima SK channels are
    paid cable/IPTV operator-only.
  - `ABC WEATHER` (`abcspecial10`) was retired by ABC (returns HTTP 404);
    replaced with `ACCUWEATHER NOW` and `WEATHERNATION`.
  - `DW DEUTSCH` (`dwstream104`) turned out to be DW Español (Spanish), and
    Deutsche Welle permanently discontinued its German linear TV feed, so
    `dwde` was removed.
  - Yahoo's SAPI endpoint (`video-api.yql.yahoo.com`) stopped returning live
    Transmit Live streams and instead returned short Brightcove VOD clips
    (9.7s for `YAHOO SPORTS`, ~65s for `YAHOO FINANCE`). `YAHOO SPORTS` and
    the Yahoo SAPI resolver were removed, and `YAHOO FINANCE` was switched to
    its official 1080p `@YahooFinance/live` YouTube stream.
  - Duplicate YouTube alternates (`DW YT`, `SKY NEWS YT`, `FRANCE 24 YT`,
    `BLOOMBERG YT`, `EURONEWS YT`, `NBC NEWS YT`, `WEATHERNATION YT`,
    `FOX WEATHER YT`, `ABC NEWS LIVE 1`, `CNN NEWS18`, `CNN NEWS18 TV`),
    non-English news feeds (`CURRENT TIME TV` in Russian, `RAI NEWS 24` in
    Italian), and the 5 event-only `CT SPORT+` overflow feeds were removed,
    bringing the curated grid to 122 grouped channels.
  - `RED BULL TV`'s legacy Akamai `BoRB-AT/master.m3u8` still returned HTTP 200
    while all 6 child playlists returned HTTP 404. Updated to Red Bull TV's
    active "World of Red Bull" 24/7 linear HLS stream
    (`https://freqsyndlin.redbull.com/1723/rbtv/hls/master/playlist.m3u8`,
    1080p muxed MPEG-TS, discovered via `api-player.redbull.com/tv`).
- **Sidebar & Tizen 5.0 rendering fixes:**
  - Replaced Unicode weather icons (specifically `≋` U+224B for WMO fog code
    45/48, which was missing from Tizen 5.0's built-in font) with crisp inline
    SVG icons plus Open-Meteo `is_day` sun/moon support.
  - Batched all 10 World Weather cities into a single Open-Meteo request and
    added startup retries for Bratislava weather.

## January 2027 Streaming Stability & Overlay Diagnostics

Hardened both the Samsung TV player and the macOS Safari Cast relay to prevent
mid-stream freezes and improve playback visibility:

- **Removed native `<video controls>` startup bar (`index.html`):**
  `<video id="html5-video">` previously carried the HTML `controls` attribute,
  causing Chromium 63 to flash its built-in scrubber bar at the bottom of the
  screen before `HLS.js` / `DASH.js` streams began rendering. Removing
  `controls` eliminates the startup flash while keeping full remote-control
  playback (`Play/Pause`, `Stop`, `OK`, `Back`).
- **Mid-stream stall watchdog & auto-recovery (`js/player.js`):**
  - Polls every 3 seconds whenever playback is active and not paused by the
    user.
  - On HTML5 / MSE (`HLS.js`, `DASH.js`, native `<video>`): at 6s frozen,
    jumps small Chromium 63 MSE buffer gaps (`buffered` range within 5s) or
    nudges `startLoad()` / `play()`; at 9s, calls `HLS.js`
    `recoverMediaError()`; at 12s, automatically reconnects with exponential
    backoff (`1.5s` to `10s`, capped at 5 consecutive attempts, resetting after
    45s of healthy playback). For seekable VOD cast streams (`duration > 60s`),
    recovery resumes ~2 seconds before the stall timestamp instead of
    restarting from `0:00`.
  - On `AVPlay`: detects stuck buffering or frozen `getCurrentTime()` for 15s,
    as well as unexpected mid-stream `onerror` drops after playback has already
    started, and triggers the same automatic reconnect path (re-resolving fresh
    tokens for JOJ, Markíza, STVR, CT, and YouTube).
- **Healthier `HLS.js` & `DASH.js` buffers + retries (`js/player.js`):**
  - Raised `HLS.js` buffer settings (`liveSyncDurationCount: 3`,
    `liveMaxLatencyDurationCount: 10`, `maxBufferLength: 30`,
    `maxMaxBufferLength: 60`, `maxBufferHole: 0.8`, `nudgeOffset: 0.25`,
    `nudgeMaxRetry: 8`) and manifest/level/fragment retries (`6` to `8`).
  - Added fatal `NETWORK_ERROR` retry (`startLoad()` up to 3x) and 2-stage
    `MEDIA_ERROR` recovery (including `swapAudioCodec()`).
  - For Safari-cast HLS streams, `HLS.js` starts at the top quality level
    (`startLevel` / `nextLoadLevel`) while leaving adaptive bitrate (ABR)
    enabled so it can step down temporarily instead of freezing during upstream
    slowdowns. Built-in TV channels keep their verified top-level lock.
  - Raised `DASH.js` `stableBufferTime` (`16s`), `bufferTimeAtTopQuality`
    (`24s`), and segment retry counts (`MPD: 4`, `MediaSegment: 6`,
    `InitializationSegment: 4`), and wired fatal `DASH.js` errors into
    automatic recovery.
- **Streaming Mac Safari Cast relay (`safari-extension/src/CastBridgeServer.swift`):**
  - Switched `ProcessInfo.beginActivity` from
    `.userInitiatedAllowingIdleSystemSleep` to `.userInitiated` so macOS does
    not enter idle sleep mid-stream while relaying to the TV (still releases
    the assertion and exits to `0 MB` once playback stops).
  - Replaced full-body `URLSession.dataTask` buffering (which capped downloads
    at 30 seconds and held entire files in memory) with a streaming
    `URLSessionDataDelegate` proxy with 2 MB in-flight backpressure and a
    4-hour resource timeout, allowing long direct `.mp4` videos and HLS
    segments to stream immediately with low memory usage.
  - Added up to 2 transparent upstream retries (350ms / 800ms backoff) on
    transient network errors, timeouts, and HTTP `408`/`429`/`502`/`503`/`504`
    before headers are sent to the TV, plus immediate upstream cancellation
    when the TV closes a socket.
  - Wired a `playing=1` / `playing=0` heartbeat from `js/app.js`'s
    `/api/tv/poll` loop and raised the active relay idle window to 5 minutes so
    pausing a cast stream on the TV never drops the Mac relay, while pressing
    `Back` on the TV stops the relay cleanly within 15 seconds.
- **Live resolution & framerate overlay badge (`js/player.js`, `js/app.js`):**
  - Displays static reported video dimensions and standard broadcast frame rate
    (`WIDTH×HEIGHT · XX fps`, or `WIDTH×HEIGHT` when FPS is not advertised)
    across `AVPlay`, `HLS.js` (manifest `FRAME-RATE` + `<video>` dimensions),
    `DASH.js` (MPD `frameRate` + bitrate info), and YouTube Live (`FRAME-RATE`),
    without fluctuating live frame counting.
  - Because Samsung Tizen 5.0 `AVPlay.getCurrentStreamInfo()` frequently
    reports a stale lowest-rung resolution (e.g. `384×216` on `ADVENTURE EARTH`
    or `480×270` on `Das Erste`) even when playing 1080p, `playWithAvplay`
    fetches the HLS master manifest asynchronously and matches live
    `PLAYER_MSG_BITRATE_CHANGE` bitrates against `#EXT-X-STREAM-INF` variants
    to report the true active resolution and manifest `FRAME-RATE`.
