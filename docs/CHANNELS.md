# Telka Channel Inventory

This document lists every current channel in Telka, the source used to resolve
it, the playback engine used on the TV, and any known caveats.

## Playback Engine Legend

- `AVPlay`: Samsung TV native media engine exposed as `webapis.avplay`.
- `HLS.js`: bundled browser MediaSource HLS player.
- `DASH.js`: bundled browser MediaSource DASH player.
- `Browser frame`: the broadcaster's own web player loaded full-screen.

## Current Order

The channel grid order is:

```text
[Slovak & Czech Main]
JOJ, PLUS, JOJKRIMI, JOJ24,
MARKÍZA, DOMA, DAJTO, MARKÍZA KRIMI, MARKÍZA KLASIK,
STVR 1, STVR 2, STVR SPORT, STVR :24,
CT:D, CT1, CT2, CT24, CT SPORT, CT ART,

[News & Business]
TA3, CNN PRIMA,
ABC NEWS, ABC7 NEW YORK, ABC7 LOS ANGELES, ABC 10 SAN DIEGO,
CBS NEWS, NBC NEWS NOW, TODAY ALL DAY, SCRIPPS NEWS, LOCAL 4+,
FOX 11 LA, LIVENOW FOX, LIVENOW FOX 24/7, FOX NEWS EVENT, FOX NEWS RADIO,
SKY NEWS, REUTERS TV, CBC NEWS, ABC NEWS AU, DW, FRANCE 24,
EURONEWS, NHK WORLD, AL JAZEERA, TRT WORLD, CNA,
AFRICANEWS, ARIRANG TV, I24NEWS, WION,
BLOOMBERG, YAHOO FINANCE, CNBC MARATHON, CNBC TV18,

[Sports]
RED BULL TV, NBC SPORTS NOW, YACHTING TV,

[Documentaries & True Crime]
LOVE NATURE 4K, NATURETIME, TERRA MATER WILD, WATERBEAR, ADVENTURE EARTH,
CURIOSITY NOW, AUTENTIC HISTORY, GET.FACTUAL, BLOOMBERG ORIGINALS,
DOCUMENTARY+, DOCUBAY TV, VICE TV,
DATELINE 24/7, COURT TV, CRIME 360, LAW & CRIME,

[Weather]
ACCUWEATHER NOW, WEATHERNATION, FOX WEATHER,

[Music]
SENZI TV, ÓČKO, ÓČKO STAR, ÓČKO EXPRES, RETRO MUSIC TV,
DELUXE MUSIC, DELUXE DANCE, DELUXE RAP, KRONEHIT TV, HITRADIO Ö3,

[Slovak & Czech Regional, Specialty & Kids]
TV LUX, TV BA, CENTRAL, TV8, TV RUŽINOV, TV PANORÁMA, TV DOLNÝ KUBÍN, MTR RUŽOMBEROK, LIFE TV, TV LIPTOV, DUCKTV,
TV NOE, TV NOE+, VÝCHODOČESKÁ TV, POLAR TV, TV BRNO 1, PLZEŇ TV, JIHOČESKÁ TV, MŇAU TV,

[German & Austrian]
Das Erste, Tagesschau24, BR FERNSEHEN, WDR, NDR, HR-FERNSEHEN, ARD-ALPHA, EURONEWS DE,
DOKUSAT,
ORF III, W24, R9 AUSTRIA, OKTO, FS1 SALZBURG
```

## Channel Table

| Channel | Resolver/source | Player | Quality target | Notes |
| --- | --- | --- | --- | --- |
| JOJ | JOJ/Tivio `tvChannels/LYyAwEjjqmj8kMY23Lqw` | DASH.js | 1080p DASH | DASH.js avoids the timed AVPlay audio mute reproduced on several JOJ channels. |
| PLUS | JOJ/Tivio `tvChannels/60K9GwR6CLApIHVyNYOj` | DASH.js | 1080p DASH | DASH.js avoids the same timed AVPlay audio mute seen on JOJSPORT. |
| JOJKRIMI | JOJ/Tivio `tvChannels/0D9v2CuujVAlLJJTyLWd` | DASH.js | 1080p DASH | EPG parsed from `tv-program.aktuality.sk/stanica/joj-krimi/`; moved off AVPlay after the same mute issue reproduced. |
| JOJ24 | JOJ/Tivio `tvChannels/7tl6We5FhLyCfZcmSG6F` | DASH.js | 1080p DASH | Green remote shortcut; kept on the same JOJ/Tivio playback route for consistency. |
| MARKÍZA | Official embed `media.cms.markiza.sk/embed/markiza-live` | HLS.js | 640p HLS | Resolves signed CRA/CDN77 HLS from top-level app and decrypts AES-128 in HLS.js. Synced with Markíza JSON EPG (`MARKÍZA.cz` fallback). |
| DOMA | Official embed `media.cms.markiza.sk/embed/doma-live` | HLS.js | 640p HLS | Top-level Markíza embed resolver + HLS.js (software AES-128). Synced with Markíza JSON EPG (`DOMA.cz` fallback). |
| DAJTO | Official embed `media.cms.markiza.sk/embed/dajto-live` | HLS.js | 640p HLS | Top-level Markíza embed resolver + HLS.js (software AES-128). Synced with Markíza JSON EPG (`DAJTO.cz` fallback). |
| MARKÍZA KRIMI | Official embed `media.cms.markiza.sk/embed/krimi-live` | HLS.js | 576p HLS | Top-level Markíza embed resolver + HLS.js (software AES-128). Synced with Markíza JSON EPG (`MARKIZA_KRIMI.cz` fallback). |
| MARKÍZA KLASIK | Official embed `media.cms.markiza.sk/embed/klasik-live` | HLS.js | 576p HLS | Top-level Markíza embed resolver + HLS.js (software AES-128). Synced with Markíza JSON EPG. |
| TA3 | Official live page script | AVPlay | 720p HLS | Source script: `https://embed.livebox.cz/ta3_v2_test/live-source.js`. |
| TV LUX | Official direct HLS | AVPlay | 720p HLS | Stable official HLS from `tvlux.sk`. |
| TV BA | Official direct HLS | AVPlay | 1080p HLS | Programme fallback parsed from official livestream page. |
| CENTRAL | Official direct DASH | AVPlay | 540p DASH | No 720p/1080p public variant found. |
| TV8 | Official direct HLS | AVPlay | 360p HLS | Higher-bitrate alternate was 720x288, so current feed stays. |
| TV RUŽINOV | Official direct HLS | AVPlay | 1080p HLS | Bratislava local channel. |
| TV PANORÁMA | Official direct HLS | AVPlay | 432p HLS | Slovak regional channel. |
| TV DOLNÝ KUBÍN | Official direct HLS | AVPlay | 1080p HLS | Orava regional channel. |
| DUCKTV | Official FAST HLS | AVPlay | 720p HLS | Slovak kids/toddler channel. |
| SENZI TV | Official direct HLS | AVPlay | 720p HLS | Slovak music TV (`SENZITV.cz` EPG). |
| MTR RUŽOMBEROK | Official Panaccess HLS | AVPlay | 1080p HLS | Ružomberok local channel. |
| LIFE TV | Official direct HLS | AVPlay | 1080p HLS | Slovak lifestyle/family channel. |
| TV LIPTOV | Official direct HLS | AVPlay | 1080p HLS | Liptov local channel. |
| STVR 1 | STVR JSON or hidden official embed | AVPlay | 480p HLS | May be unavailable outside current online rights. |
| STVR 2 | STVR JSON or hidden official embed | AVPlay | 480p HLS | Can be off-air/blocked depending on programme. |
| STVR SPORT | STVR JSON or hidden official embed | AVPlay | 480p HLS | Sports rights can block online playback. |
| STVR :24 | STVR JSON or hidden official embed | AVPlay | 480p HLS | Fixed after switching to STVR live JSON/HLS route. |
| CNN PRIMA | Prima JSON-RPC playout API | AVPlay | 360p HLS | Public API currently returns only 360p for this stream. |
| TV NOE | Official QuickMedia HLS | AVPlay | 720p HLS | Stable direct official playlist. |
| TV NOE+ | Official QuickMedia HLS | AVPlay | 720p HLS | Sister channel to TV NOE. |
| ÓČKO | Official CRA HLS | AVPlay | 540p HLS | Czech pop/charts music TV. |
| ÓČKO STAR | Official CRA HLS | AVPlay | 540p HLS | Czech classic hits music TV. |
| ÓČKO EXPRES | Official CRA HLS | AVPlay | 540p HLS | Czech alternative/indie music TV. |
| VÝCHODOČESKÁ TV | Official Polar HLS | AVPlay | 1080p HLS | Czech regional TV (V1). |
| RETRO MUSIC TV | Official Mediawork HLS | AVPlay | 576p HLS | Czech classic music TV (`RETROMUSICTV.cz` EPG). |
| MŇAU TV | Official Streamlock HLS | AVPlay | 1080p HLS | Czech pets/animals TV. |
| YACHTING TV | Official Sofast HLS | AVPlay | 1080p HLS | Maritime/sailing lifestyle TV. |
| POLAR TV | Official Polar HLS | AVPlay | 1080p HLS | Ostrava / Moravia-Silesia regional TV. |
| TV BRNO 1 | Official Polar HLS | AVPlay | 1080p HLS | Brno regional TV. |
| PLZEŇ TV | Official ZakTV HLS | AVPlay | 1080p HLS | Plzeň regional TV. |
| JIHOČESKÁ TV | Official ZakTV HLS | AVPlay | 1080p HLS | South Bohemia regional TV. |
| ABC NEWS | Official ABC News YouTube live-page resolver (`@ABCNews/live`) | AVPlay | 720p HLS | Auto-rotates daily YouTube live video IDs via `@ABCNews/live` and selects the highest HLS child playlist. |
| ABC7 NEW YORK | Official YouTube live-page resolver (`@ABC7NY/live`) | AVPlay | 1080p HLS | ABC7 New York Eyewitness News live stream. |
| ABC7 LOS ANGELES | Official YouTube live-page resolver (`@ABC7/live`) | AVPlay | 1080p HLS | ABC7 Los Angeles Eyewitness News live stream. |
| ABC 10 SAN DIEGO | Official Amagi FAST HLS | AVPlay | 1080p HLS | KGTV ABC 10News San Diego local 24/7 stream. |
| ACCUWEATHER NOW | Official Amagi FAST HLS | AVPlay | 1080p HLS | 24/7 weather forecasts and storm coverage (replaces retired `ABC WEATHER`). |
| WEATHERNATION | Official Roku HLS | AVPlay | 1080p HLS | 24/7 US weather coverage (native HLS). |
| CBS NEWS | Official direct HLS | AVPlay | 720p HLS | Static 24/7 CBS News HLS. |
| NBC NEWS NOW | NBC Bento video metadata | AVPlay | 1080p HLS | Public non-DRM HLS from `https://www.nbcnews.com/watch`; Playmaker DRM streams are not used. |
| NBC SPORTS NOW | NBC Bento video metadata | AVPlay | 1080p HLS | Official NBC FAST sports feed resolved via NBC Bento API. |
| DATELINE 24/7 | NBC Bento video metadata | AVPlay | 1080p HLS | Official NBC true-crime channel resolved via NBC Bento API. |
| TODAY ALL DAY | NBC Bento video metadata | AVPlay | 1080p HLS | Official NBC TODAY live channel resolved via NBC Bento API. |
| RED BULL TV | Official Red Bull TV linear HLS (`freqsyndlin.redbull.com`) | AVPlay | 1080p HLS | World of Red Bull 24/7 live channel (~4.9 Mbps, replaced retired Akamai `BoRB-AT` URL). |
| LOVE NATURE 4K | Official Akamai HLS | AVPlay | 4K (2160p) HLS | 4K wildlife and nature documentaries. |
| CURIOSITY NOW | Official Wurl FAST HLS | AVPlay | 1080p HLS | Science, space, history, and technology documentaries. |
| DOCUMENTARY+ | Official MediaTailor HLS | AVPlay | 1080p HLS | Feature-length independent documentaries. |
| NATURETIME | Official Amagi FAST HLS | AVPlay | 1080p HLS | Wildlife and nature documentaries. |
| WATERBEAR | Official Amagi FAST HLS | AVPlay | 1080p HLS | Environmental and planet documentaries. |
| BLOOMBERG ORIGINALS | Official Wurl FAST HLS | AVPlay | 1080p HLS | Tech, business, and finance documentaries. |
| DOCUBAY TV | Official Akamai HLS | AVPlay | 1080p HLS | Global documentary films. |
| TERRA MATER WILD | Official Wurl FAST HLS | AVPlay | 1080p HLS | German wildlife documentaries (Terra Mater / Vienna). |
| AUTENTIC HISTORY | Official MediaTailor HLS | AVPlay | 1080p HLS | English history documentaries. |
| ADVENTURE EARTH | Official MediaTailor HLS | AVPlay | 1080p HLS | English nature and adventure documentaries. |
| VICE TV | Official Amagi FAST HLS | AVPlay | 1080p HLS | Investigative and culture documentaries. |
| GET.FACTUAL | Official CloudFront HLS | AVPlay | 720p HLS | History, science, and factual documentaries. |
| COURT TV | Official Amagi FAST HLS | AVPlay | 1080p HLS | Live courtroom trials and legal coverage. |
| CRIME 360 | Official Wurl FAST HLS | AVPlay | 720p HLS | True crime documentaries. |
| LAW & CRIME | Official KlowdTV HLS | AVPlay | 720p HLS | Live trials and true crime coverage. |
| REUTERS TV | Official Amagi FAST HLS | AVPlay | 1080p HLS | Global breaking news and wire briefings. |
| CBC NEWS | Official Roku/CBC HLS | AVPlay | 1080p HLS | Canadian 24/7 news network. |
| SCRIPPS NEWS | Official Roku/Scripps HLS | AVPlay | 720p HLS | US national news. |
| ABC NEWS AU | Official Akamai HLS | AVPlay | 720p HLS | Australian and Asia-Pacific 24/7 news. |
| EURONEWS DE | Official Wurl FAST HLS | AVPlay | 720p HLS | German-language Euronews. |
| AFRICANEWS | Official Akamai HLS | AVPlay | 720p HLS | Pan-African English news (Euronews sister channel). |
| ARIRANG TV | Official Akamai HLS | AVPlay | 1080p HLS | South Korean English news and culture. |
| I24NEWS | Official Akamai HLS | HLS.js | 1080p HLS | Middle East and global English news (separate audio track). |
| WION | Official CloudFront HLS | AVPlay | Live HLS | Global English news from India. |
| SKY NEWS | Official Sky News live page HLS | AVPlay | 1080p HLS | Official live page exposes dynamic and fallback HLS masters; Telka uses the shorter fallback master. |
| LOCAL 4+ | Official ClickOnDetroit/WDIV live page HLS | AVPlay | 720p HLS | Uses the `Local 4+ Stream` Google DAI HLS event from WDIV's official live page. |
| DW | DW English live page HLS | AVPlay | 1080p HLS | Uses `dwstream102`; `dwstream103` was a different-language feed. |
| Das Erste | ARD Mediathek direct HLS | AVPlay | 1080p HLS | Official ARD Mediathek live page exposes the public master playlist directly. |
| Tagesschau24 | ARD Mediathek direct HLS | AVPlay | 720p HLS | Official ARD Mediathek live page exposes the public master playlist directly. |
| BR FERNSEHEN | ARD BR HLS | HLS.js | 1080p HLS | Bavaria public TV (separate audio track; ARD `nownext` EPG). |
| WDR | ARD WDR HLS | AVPlay | 720p HLS | West German public TV (ARD `nownext` EPG). |
| NDR | ARD NDR HLS | HLS.js | 1080p HLS | North German public TV (separate audio track; ARD `nownext` EPG). |
| HR-FERNSEHEN | ARD HR HLS | HLS.js | 1080p HLS | Hesse public TV (separate audio track; ARD `nownext` EPG). |
| ARD-ALPHA | ARD BR HLS | HLS.js | 1080p HLS | German science/education/documentary TV (separate audio track; ARD `nownext` EPG). |
| DOKUSAT | Official IPTV Playout HLS | AVPlay | 1080p HLS | German documentaries (live EPG parsed from `dokusat.de/tv-programm`). |
| DELUXE MUSIC | Official 3qsdn HLS | HLS.js | 720p HLS | German music TV (`DELUXEMUSIC.cz` EPG). |
| DELUXE DANCE | Official 3qsdn HLS | HLS.js | 1080p HLS | German dance/electronic music TV. |
| DELUXE RAP | Official 3qsdn HLS | HLS.js | 1080p HLS | German rap/hip-hop music TV. |
| ORF III | Official ORS HLS | AVPlay | 720p HLS | Austrian public culture & documentary TV (live EPG parsed from `tv.orf.at/program/orf3/index.html`). |
| W24 | Official W24 HLS | AVPlay | 720p HLS | Vienna city TV (live EPG parsed from `w24.at/Programm/Heute`). |
| R9 AUSTRIA | Official W24/R9 HLS | AVPlay | 720p HLS | Austrian regional TV network. |
| KRONEHIT TV | Official Bitmovin HLS | AVPlay | 1080p HLS | Austrian hit-music TV. |
| HITRADIO Ö3 | Official ORS HLS | HLS.js | 720p HLS | ORF Ö3 live studio cam (separate audio track). |
| OKTO | Official Wowza HLS | AVPlay | 1080p HLS | Vienna community TV. |
| FS1 SALZBURG | Official direct HLS | AVPlay | 720p HLS | Salzburg community TV. |
| FRANCE 24 | Direct France 24 HLS media playlist | AVPlay | 1080p HLS | Older `live_web.m3u8` pointed to invalid Akamai child playlists. |
| BLOOMBERG | Official media-manifest HLS | AVPlay | 1080p HLS | Uses Bloomberg Phoenix US manifest. |
| YAHOO FINANCE | Official YouTube live-page resolver (`@YahooFinance/live`) | AVPlay | 1080p HLS | 24/7 market coverage; replaced the retired Yahoo SAPI stream. |
| EURONEWS | Official Akamai HLS | AVPlay | 720p HLS | Current live feed tops out at 720p. |
| NHK WORLD | Official NHK HLS master | HLS.js | 1080p HLS | Separate audio/video fMP4 tracks fail in AVPlay. |
| FOX WEATHER | Official Fox Weather HLS | AVPlay | 720p HLS | Uses cleaner `247wlive.foxweather.com` playlist. |
| FOX NEWS RADIO | Official Fox News Radio video/radio HLS | AVPlay | 720p HLS | Not the provider-gated Fox News Channel cable stream. |
| CT1 | Official Czech TV live API `CH_1` | HLS.js | 1080p HLS | CT feeds use HLS.js because AVPlay fails on CT fMP4 HLS. |
| CT2 | Official Czech TV live API `CH_2` | HLS.js | 1080p HLS | Can be blocked/off-air depending on current rights. |
| CT24 | Official Czech TV live API `CH_24` | HLS.js | 1080p HLS | Confirmed working; 720p fallback was also tested. |
| CT SPORT | Official Czech TV live API `CH_4` | HLS.js | 1080p HLS | Often blocked for sports rights. |
| CT:D | Official Czech TV live API `CH_5` | HLS.js | 1080p HLS | Shared children/art slot; availability depends on schedule. |
| CT ART | Official Czech TV live API `CH_6` | HLS.js | 1080p HLS | Shares some guide mapping with CT:D. |
| AL JAZEERA | YouTube Android player API | AVPlay | 1080p HLS | Trial YouTube feed added at the end of the list for comparison; verified HLS manifest on 2026-05-24. |
| TRT WORLD | YouTube Android player API | AVPlay | 1080p HLS | Trial YouTube feed added at the end of the list for comparison; verified HLS manifest on 2026-05-24. |
| CNA | YouTube Android player API | AVPlay | 1080p HLS | Trial YouTube feed added at the end of the list for comparison; verified HLS manifest on 2026-05-24. |
| LIVENOW FOX | YouTube Android player API | AVPlay | 720p HLS | Trial YouTube feed added at the end of the list for comparison; verified HLS manifest on 2026-05-24. |
| CNBC MARATHON | YouTube Android player API | AVPlay | 1080p HLS | CNBC's YouTube marathon/deep-dive live feed. Verified HLS manifest on 2026-05-24. |
| CNBC TV18 | YouTube Android player API | AVPlay | 1080p HLS | CNBC-TV18 24/7 YouTube live feed. Verified HLS manifest on 2026-05-24. |
| LIVENOW FOX 24/7 | YouTube Android player API | AVPlay | 720p60 HLS | Alternate LiveNOW from FOX 24/7 YouTube ID. Verified HLS manifest on 2026-05-24. |
| FOX NEWS EVENT | YouTube live-page resolver plus Android player API | AVPlay | HLS if exposed | Watchlist entry for `https://www.youtube.com/@FoxNews/live`. Telka refreshes that live page through YouTube's `navigation/resolve_url` and `browse` endpoints at play time, then tries the discovered video IDs. On 2026-05-24 the page listed archived events with no HLS manifest, so Telka does not play their low-quality progressive MP4 fallbacks. |
| FOX 11 LA | YouTube Android player API | AVPlay | 720p60 HLS | FOX Local Los Angeles 24/7 YouTube feed. Verified HLS manifest on 2026-05-24. |

## Current Quality Audit

Measured from live manifests during the May 2026 channel audit. These can
change by provider, programme, rights, or region.

| Channel group | Current maximum observed |
| --- | --- |
| JOJ, PLUS, JOJKRIMI, JOJ24 | 1080p DASH, about 5.5 Mbps |
| MARKÍZA, DOMA, DAJTO | 640p HLS (AES-128), about 3.6 Mbps |
| MARKÍZA KRIMI, MARKÍZA KLASIK | 576p HLS (AES-128), about 2.1 Mbps |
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
| NBC NEWS NOW, DW, Das Erste, FRANCE 24, BLOOMBERG, NHK WORLD, YAHOO SPORTS | 1080p HLS |
| EURONEWS | 720p HLS |
| Tagesschau24 | 720p HLS |
| YAHOO FINANCE | 720p HLS |
| FOX WEATHER, FOX NEWS RADIO | 720p HLS |
| YouTube trial feeds | 720p to 1080p HLS depending on broadcaster |
| CT1, CT24, CT ART | 1080p HLS, about 6.4 Mbps |
| CT2, CT SPORT, CT:D | blocked/off-air during the audit |

## YouTube Live Entries

YouTube-backed channels (`ABC NEWS`, `ABC7 NEW YORK`, `ABC7 LOS ANGELES`,
`YAHOO FINANCE`, `AL JAZEERA`, `TRT WORLD`, `CNA`, `FOX 11 LA`, `LIVENOW FOX`,
`LIVENOW FOX 24/7`, `FOX NEWS EVENT`, `CNBC MARATHON`, `CNBC TV18`) are grouped
alongside their matching categories. Stable videos use `youtubeVideoId` in
`js/channels.js`; rotating channel live pages also provide `youtubeLivePageUrl`.
Both paths resolve through the hidden opaque-origin YouTube metadata frame and
play the returned HLS URL with AVPlay.

Use this pattern for a stable public YouTube live video:

```js
channelkey: {
  name: "CHANNEL NAME",
  sourcePage: "https://www.youtube.com/watch?v=VIDEO_ID",
  youtubeVideoId: "VIDEO_ID"
}
```

Use this pattern when the broadcaster rotates live/event IDs:

```js
channelkey: {
  name: "CHANNEL NAME",
  sourcePage: "https://www.youtube.com/@Channel/live",
  youtubeLivePageUrl: "https://www.youtube.com/@Channel/live",
  youtubeVideoId: "LAST_KNOWN_VIDEO_ID",
  youtubeLiveCandidateLimit: 8
}
```

Known caveats:

- Some broadcasters rotate live video IDs. For those, use `youtubeLivePageUrl`
  so Telka refreshes `/@channel/live` before calling the player API.
- Do not use a full YouTube iframe for normal playback; the current successful
  path is metadata-only plus AVPlay.
- Do not keep silent fallbacks to known slate feeds. If the YouTube resolver
  fails, the log should show the failure instead of hiding it behind a static
  screen.

## Programme Cards

Always-on international, documentary, weather, music, and lifestyle channels
without a dedicated XMLTV/broadcaster schedule use continuous guide cards.
Telka shows the live-service title with a `00:00 - 24:00` range so the channel
grid and channel-switch overlay have useful programme text even when no
TV-local now/next endpoint is available. This is a fallback only; real guide
sources can override it later.

Guide data loads on startup and refreshes lazily when the channel grid becomes
visible after playback. If the previous refresh is less than five minutes old,
Telka keeps the existing guide data and does not make another request. There is
no background guide polling while watching a channel.

## Adding Another Channel

1. Add a key to the `channels` object in `js/channels.js`.
2. Pick the resolver pattern:
   - `streamUrl` for static HLS/DASH.
   - `frameUrl` for a broadcaster web player that cannot be reduced to a
     durable media URL.
   - `livestreamId` for JOJ/Tivio.
   - `markizaEmbedSlug` for Markíza embeds.
   - `stvrChannelId` for STVR.
   - `ctEncoder` for Czech TV.
   - `primaPlayId` for Prima.
   - `nbcVideoId` for NBC Bento video metadata.
   - a dedicated resolver function in `js/player.js` for anything more complex.
3. Set playback flags only when needed:
   - `preferHlsJs: true` for HLS that AVPlay cannot prepare (separate audio,
     fMP4, or AES-128).
   - `preferDashJs: true` for DASH that AVPlay plays poorly.
4. Add the key to `channelOrder` in `js/channels.js`.
5. Add UI metadata in `uiByChannel` in `js/channels.js`.
6. Add a PNG logo to `assets/logos/<channelKey>.png` if possible.
7. Run `npm run check`.
8. Install and test on the TV.

Use official/free broadcaster sources. Avoid random IPTV aggregator URLs.
