# Telka UI And Data

This document describes the TV interface, remote control behavior, programme
data, logos, and weather/time sidebar.

## Home Screen

The home screen is a large channel-card grid with a right sidebar. It was
redesigned away from the early vertical button list so the app uses the TV's
wide screen instead of leaving most of it black.

Each channel card shows:

- channel logo
- channel name
- best known quality label
- current programme time range, when available
- full-width current programme title underneath the logo
- subtle bottom-edge progress bar for scheduled broadcasts

The provider/source line was removed to keep cards cleaner and shorter.

## Full-Screen Playback Overlay

When a channel starts, changes during playback, or the user presses `OK/Enter`
while watching, Telka briefly shows:

- a bottom-left info card with channel logo, channel name, right-floated
  stacked pills for genre/year metadata (when available) with static reported
  stream resolution and standard broadcast framerate (`WIDTH×HEIGHT · XX fps`,
  or `WIDTH×HEIGHT` when FPS is not advertised) underneath it, current
  programme title, time range with an hourglass icon and remaining duration
  (`XX min` / `X h XX min`), progress bar, plot description (up to 3 lines on
  channel start/switch, expanding to up to 20 lines when opened with
  `OK/Enter`), and a language-neutral next-icon (`⏭`) row for the upcoming show
- an upper-right clock showing the current Bratislava time

Both elements are non-focusable and disappear automatically after ~6 seconds
when starting or switching channels (or starting a cast stream), ~20 seconds
when opened manually with `OK/Enter` on a TV channel (~10 seconds on a cast
stream), and immediately when pressing `OK/Enter` again while visible.
Pressing `OK/Enter` to open the overlay during playback also refreshes the
programme guide if it is older than five minutes. The logo and text spacing were
tuned so wide logos do not touch the programme text and stacked pills never
push the programme title down.

## Sidebar

The right sidebar floats seamlessly on the same ambient canvas as the channel
grid (no dividing border) and is dedicated to time and weather (with the old
System Log removed for a clean living-room look):

- large Bratislava time, date, and current weather card with a 3-column
  horizontal stat strip (`Range`, `Humidity`, `Wind`)
- full-height World Weather list with 2-line city rows (large dual-line flag
  on the left, city name + local time stacked beside it, and aligned SVG
  weather icon + temperature on the right)

Current local weather uses Open-Meteo:

```text
https://api.open-meteo.com/v1/forecast
```

The local weather panel shows temperature, summary, feels-like temperature,
daily range, humidity, and wind.

World weather cities:

- Barcelona
- London
- Los Angeles
- Moscow
- New York
- Rio de Janeiro
- Rome
- Sydney
- Tokyo
- Toronto

World weather uses a single batched Open-Meteo request for all 10 cities (with
retries on failure) instead of 10 separate requests, and both local and world
weather request `is_day` so clear nights show a crescent moon. Weather icons are
rendered as inline SVGs (avoiding missing Tizen 5.0 font glyphs such as the fog
symbol). Bratislava weather refreshes every 20 minutes with startup retries, and
world weather refreshes every 30 minutes.

## Clock Synchronization

The main clock and world city clocks update from the same shared timer. The
timer schedules itself on the next minute boundary, so city times do not lag
behind the main clock by several seconds.

This is cheap: the app creates one `Date` object each minute and formats it for
the sidebar timezones. Weather fetching is separate and much less frequent.

## Programme Guide

Primary guide source:

```text
https://iptv-epg.org/files/epg-cz.xml
```

The guide currently covers many JOJ, Slovak, Czech, and international channels.
If a channel has no reliable guide mapping, Telka shows a compact `LIVE`
fallback instead of an empty card.

Continuous live-service guide cards:

- Always-on international, documentary, weather, music, and YouTube live
  channels without a dedicated schedule (e.g. `ABC NEWS`, `CBS NEWS`,
  `NBC NEWS NOW`, `FRANCE 24`, `NHK WORLD`, `FOX WEATHER`, `LOVE NATURE 4K`,
  `RED BULL TV`, `DUCKTV`, `KRONEHIT TV`, `HITRADIO Ö3`, etc.) use continuous
  live-service cards with a `00:00 - 24:00` range (and no progress bar) so the
  grid and switch overlay stay informative instead of blank.
- The continuous card is a fallback only: channels that also have an XMLTV
  mapping (`SKY NEWS`, `DW`, `BLOOMBERG`, `EURONEWS`, `ARIRANG TV`,
  `AL JAZEERA`, `ÓČKO`, `ÓČKO STAR`, `ÓČKO EXPRES`, `MŇAU TV`) automatically
  override the continuous label with their real programme title, time range,
  progress bar, and Up Next data whenever `epg-cz.xml` has an active entry.
- Telka loads programme data at startup and refreshes it lazily when returning
  to the channel grid or pressing `OK/Enter` during playback if the previous
  refresh is older than five minutes. Existing programme titles stay visible
  while fresh guide data loads so the overlay never flashes a placeholder. There
  is no background programme-guide timer while a stream is playing.

Important XMLTV (`epg-cz.xml`) guide mappings:

- `TV8` maps to `TVOSEM.cz`.
- `CNN PRIMA` maps to `CNNPRIMANEWS.cz`.
- `CT24` maps to `CT24.cz`, `CT:D` maps to `CTD.cz`, and `CT ART` maps to
  `CTart.cz` (updated after `epg-cz.xml` split and renamed the older Czech TV
  IDs).
- `STVR :24` fallback maps to `STVR24.cz`.
- `MARKÍZA` maps to `MARKÍZA.cz`, `DOMA` to `DOMA.cz`, `DAJTO` to `DAJTO.cz`,
  and `MARKÍZA KRIMI` to `MARKIZA_KRIMI.cz` (all 5 Markíza channels are also
  synced from Markíza's official JSON EPG endpoint below).
- `SENZI TV` maps to `SENZITV.cz`, `RETRO MUSIC TV` to `RETROMUSICTV.cz`,
  `DELUXE MUSIC` to `DELUXEMUSIC.cz`, `ÓČKO` to `ÓČKO.cz`, `ÓČKO STAR` to
  `ÓČKOSTAR.cz`, and `ÓČKO EXPRES` to `ÓČKOEXPRES.cz`.
- `POLAR TV` maps to `POLAR.cz`, `VÝCHODOČESKÁ TV` to `V1.cz`, and `MŇAU TV` to
  `MŇAU.cz`.
- `AL JAZEERA` maps to `ALJAZEERA.cz`, `ARIRANG TV` to `ARIRANG.cz`,
  `BLOOMBERG` to `BLOOMBERG.cz`, `DW` to `DEUTSCHEWELLE.cz`, `EURONEWS` to
  `EURONEWS.cz`, and `SKY NEWS` to `SKYNEWS.cz` (falling back to their
  continuous live-service labels if XMLTV has a gap).

Local / official broadcaster guide sources:

- `JOJKRIMI`: parsed from `https://tv-program.aktuality.sk/stanica/joj-krimi/`
  (`parseAktualityGuide`, reading today's `tv-channel-day` block with overnight
  wrap handling), because `epg-cz.xml` dropped the old `WAU.cz` identifier.
- `TV LUX`: parsed from `https://tv-program.aktuality.sk/stanica/lux/`
  (`parseAktualityGuide`), because `TVLUX.cz` in `epg-cz.xml` carries Luxe.TV
  rather than Slovak TV LUX.
- `MARKÍZA`, `DOMA`, `DAJTO`, `MARKÍZA KRIMI`, and `MARKÍZA KLASIK`: loaded
  from Markíza's official JSON EPG API at
  `https://www.markiza.sk/api/v1/program/epg/648?day=YYYY-MM-DD` (rolling back
  to the previous calendar date before `05:00` to match the Slovak broadcast
  day). This supplies live programme titles for `MARKÍZA KLASIK` (not in
  `epg-cz.xml`) and keeps all five Markíza channels in sync with the official
  schedule.
- `TV BA`: parsed from `https://www.tvbratislava.sk/livestream/`.
- `ORF III`: parsed from `https://tv.orf.at/program/orf3/index.html` (`parseOrfGuide`).
- `W24`: parsed from `https://www.w24.at/Programm/Heute` (`parseW24Guide`).
- `DOKUSAT`: parsed from `https://www.dokusat.de/tv-programm` (`parseDokusatGuide`).
- `OKTO`: parsed from `https://www.okto.tv/de/tv/` (`parseOktoGuide`).
- `FS1 SALZBURG`: parsed from `https://fs1.tv/programm/` (`parseFs1Guide`).
- `STVR 1`, `STVR 2`, `STVR SPORT`, and `STVR :24`: loaded from STVR's own live snippets at
  `https://www.stvr.sk/json/snippet/broadcast_live_all.json?...`. This
  overrides XMLTV for STVR because the external `DVOJKA.cz` entry was observed
  showing misleading overnight data that looked like STVR SPORT. Telka prefers
  the STVR snippet even when its timing looks premature, so the card matches the
  official STVR page.
- `DAS ERSTE`, `TAGESSCHAU24`, `BR FERNSEHEN`, `WDR`, `NDR`, `HR-FERNSEHEN`,
  and `ARD-ALPHA`: loaded from ARD's public now/next API at
  `https://programm-api.ard.de/nownext/api/channel`.

Note: `tvtelo.cz` (previous `CENTRAL` fallback) began serving a self-signed TLS
certificate in December 2026 and was removed so it does not generate failing
network requests on every guide refresh.

## Logos

Channel logos are stored as local PNGs in `assets/logos/`. The app derives the
path from the channel key:

```text
assets/logos/<channelKey>.png
```

If a logo fails to load, the app falls back to a text mark from `uiByChannel`.

Logo sources used during development:

- embedded JOJ live-page metadata for JOJ-family logos
- official STVR logo ZIPs for STVR logos
- iptv-org metadata for TA3, TV LUX, TV BA, CNN PRIMA, CT, Bloomberg, Euronews,
  Markíza family, Slovak/Czech regional, German/Austrian, NBC FAST, and Red Bull
  TV logos
- official site assets for Love Nature (2024 full-color logo), CENTRAL, TV8,
  Fox News Radio, NBC News NOW, and MTR
- Wikimedia/Commons-hosted assets for PLZEŇ TV, KRONEHIT TV, TV NOE, Das
  Erste, Tagesschau24, Óčko, Óčko Expres, BR, WDR, NDR, hr-fernsehen,
  ARD-alpha, ORF III, Hitradio Ö3, and several international logos
- originally white-on-transparent broadcaster marks (`BLOOMBERG ORIGINALS`,
  `DOCUMENTARY+`, `WATERBEAR`, `ADVENTURE EARTH`, `ABC NEWS AU`, `DATELINE`,
  `LIFE TV`, `CRIME 360`, and mixed-text NBC/AccuWeather/Curiosity/Get.factual
  marks) were normalized for crisp legibility on the light `.channel-mark` tile

## Remote Control Behavior

Home screen:

- Left/right: move across the current grid row.
- Up/down: move to the previous or next grid row.
- OK/Enter: play the focused channel.
- Back/Return: exit or stop playback.

Playback:

- OK/Enter: toggle the full-screen programme overlay and upper-right clock.
- Channel Up: previous channel in Telka's list.
- Channel Down: next channel in Telka's list.
- Up: previous channel fallback during full-screen playback.
- Down: next channel fallback during full-screen playback.
- Back/Return: stop playback and return to the channel grid.
- Media Play/Pause: pause or resume.
- Media Stop: stop playback.

Colour shortcuts:

- Red: JOJ
- Green: JOJ24
- Yellow: JOJKRIMI
- Blue: show controls and focus the first channel card

The Channel Up/Down direction was intentionally swapped during tuning so it
matches the user's preferred channel-list direction.

## Direct URL And Account Controls

The early visible Accounts and Direct Stream URL sections were removed from the
main UI because they were not needed in normal TV use.

JOJ login credentials are configured locally in `js/local-credentials.js`
(copied from `js/local-credentials.example.js`, gitignored, and packaged only
into your local `.wgt` build). `js/player.js` reads `window.JOJ_LOCAL_LOGIN`
directly without copying credentials into `localStorage`, and `js/app.js` clears
any legacy `joj-tizen-player.*` storage keys on startup. The app does not expose
manual login fields during normal living-room use.
