# Telka Operations

This document is the practical runbook for building, installing, restarting, and
maintaining Telka on the Samsung TV.

## Current Environment

- TV model tested during development: `QE65Q60RATXXH` (2019 Tizen 5.0)
- TV network target: `<tv-ip>:26101` (e.g. `192.168.1.100:26101`)
- Tizen package id: `jojplayer1`
- Tizen application id: `jojplayer1.JOJPlayer`
- Launcher label: `Telka`
- Certificate profile: `<cert-profile>` (stored under `~/SamsungCertificate/<cert-profile>`)

The package id and application id intentionally still contain `JOJPlayer`.
Keeping them stable lets reinstall/run commands and the existing Samsung
certificate profile continue to work.

## Important Files

- `config.xml`: Tizen manifest, package id, app id, name, icon, TV profile,
  privileges, and network access.
- `index.html`: app shell, channel grid, playback stage, overlay, and sidebar.
- `css/app.css`: TV-focused layout, channel cards, sidebar, overlay, and
  full-screen playback state.
- `js/channels.js`: channel inventory (`channels`, `channelOrder`, `uiByChannel`),
  EPG/weather config, and shared `Telka.util` / `Telka.net` helpers.
- `js/guide.js`: weather, clocks, and XMLTV/broadcaster programme guide parsers.
- `js/player.js`: stream resolvers and AVPlay / HLS.js / DASH.js playback engines.
- `js/app.js`: channel grid UI, overlay, remote key handling, and app boot.
- `js/hls.min.js`: bundled HLS.js used where Samsung AVPlay cannot prepare a
  stream cleanly.
- `js/dash.all.min.js`: bundled DASH.js used for JOJ/Tivio channels to avoid
  the AVPlay audio mute issue.
- `js/local-credentials.js`: private local credentials file, intentionally
  gitignored. Do not commit it or paste its contents into docs.
- `assets/logos/`: local channel logos.
- `icon.png`: packaged TV launcher icon.
- `scripts/check.js`: validates required files, JS syntax across all four TV
  modules plus `safari-extension/web/popup.js`, Chromium 63 compatibility
  (`?.`, `??`, `globalThis`, CSS `inset:`), `<video>` without native `controls`,
  and `channelOrder`/`channels`/`uiByChannel` parity.
- `scripts/tizen-install.sh`: build, sign, and install helper.
- `scripts/serve.js`: local browser preview server for UI work only.
- `scripts/cast.js`: optional CLI/LAN stream caster (`npm run cast`).
- `scripts/build-safari-extension.sh`: compiles, signs (using your local `Apple
  Development` identity), and installs `/Applications/Telka Cast.app`
  (zero-daemon Safari toolbar extension with on-demand Swift LAN cast bridge,
  chunked streaming HLS/MP4 relay with upstream retries, macOS idle-sleep
  prevention during active casts, and automatic TV app launch over Samsung's
  `:8001` REST API).

## Build And Install

Run from the project directory:

```sh
PATH="$HOME/tizen-studio/tools:$HOME/tizen-studio/tools/ide/bin:$PATH" ./scripts/tizen-install.sh <tv-ip> <cert-profile>
```

The script:

1. Connects to the TV over SDB.
2. Builds the web app into `.buildResult`.
3. Signs the `.wgt` with your Tizen certificate profile.
4. Transfers and installs the package on the TV.

If transfer fails once, reconnect and retry. A stale SDB session has caused an
occasional one-off transfer failure during development.

## Relaunch Without Reinstalling

```sh
PATH="$HOME/tizen-studio/tools:$HOME/tizen-studio/tools/ide/bin:$PATH" tizen run -p jojplayer1.JOJPlayer -s <tv-ip>:26101
```

## Manual SDB Checks

```sh
PATH="$HOME/tizen-studio/tools:$HOME/tizen-studio/tools/ide/bin:$PATH" sdb devices
PATH="$HOME/tizen-studio/tools:$HOME/tizen-studio/tools/ide/bin:$PATH" sdb connect <tv-ip>:26101
```

If `sdb devices` shows no device, make sure the TV is awake, on the same
network, and still in developer mode.

If the TV itself reports the expected IP but `sdb connect` still fails, the
local SDB server can be stale. Restart it and verify that the TV debug port is
reachable before reinstalling:

```sh
PATH="$HOME/tizen-studio/tools:$HOME/tizen-studio/tools/ide/bin:$PATH" sdb kill-server
PATH="$HOME/tizen-studio/tools:$HOME/tizen-studio/tools/ide/bin:$PATH" sdb start-server
nc -vz -G 2 <tv-ip> 26101
PATH="$HOME/tizen-studio/tools:$HOME/tizen-studio/tools/ide/bin:$PATH" sdb connect <tv-ip>:26101
PATH="$HOME/tizen-studio/tools:$HOME/tizen-studio/tools/ide/bin:$PATH" sdb devices
```

This recovers cases where the TV reports a valid IP on the LAN, but a stale
local SDB server fails to connect until restarted.

## Restarting From The TV

1. Hold `Back/Return` for a couple of seconds to exit Telka.
2. Press `Home`.
3. Open `Apps`.
4. Launch `Telka`.

If the tile still says `JOJPlayer`, Samsung may be caching the old label. Leave
Apps and re-enter, or delete the old app and reinstall the current build.

## TV Developer Mode Checklist

1. On the TV, open `Apps`.
2. Enter developer mode.
3. Turn developer mode on.
4. Set the developer PC IP to this Mac's current local IP.
5. Restart Apps if Samsung asks for it.
6. Reinstall from this Mac with `scripts/tizen-install.sh`.

## Local Preview

Local preview is for UI layout only. Real playback must be tested on the TV
because desktop browsers do not expose Samsung `webapis.avplay`.

```sh
npm run check
npm run serve
```

Open `http://localhost:8088`.

## Verification Checklist

Before installing a meaningful code change:

```sh
npm run check
```

For new static streams, probe that the manifest still returns HLS:

```sh
node -e "fetch('STREAM_URL').then(r=>r.text()).then(t=>console.log(t.startsWith('#EXTM3U')))"
```

For new YouTube live candidates, first check whether the video is public/live
and whether YouTube returns an HLS manifest. The app's TV path uses the hidden
opaque-origin resolver in `js/player.js`; a desktop Node probe is still useful for
quick triage before installing:

```sh
node <<'NODE'
const videoId = "VIDEO_ID";
const apiKey = "AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8";
const payload = {
  videoId,
  context: {
    client: {
      clientName: "ANDROID",
      clientVersion: "20.10.38",
      androidSdkVersion: 35,
      hl: "en",
      gl: "US"
    }
  }
};

const response = await fetch(`https://www.youtube.com/youtubei/v1/player?key=${apiKey}`, {
  method: "POST",
  headers: { "content-type": "text/plain;charset=UTF-8" },
  body: JSON.stringify(payload)
});
const data = await response.json();
console.log(data.playabilityStatus && data.playabilityStatus.status);
console.log(data.videoDetails && data.videoDetails.title);
console.log(Boolean(data.streamingData && data.streamingData.hlsManifestUrl));
NODE
```

If this prints `OK` and `true`, add the channel with `youtubeVideoId` and test
on the TV. If a YouTube live channel later fails because the video ID rotated,
add `youtubeLivePageUrl: "https://www.youtube.com/@Channel/live"` and keep the
last known `youtubeVideoId` as a fallback. Telka will refresh that live page at
play time, collect the current video IDs from YouTube's `navigation/resolve_url`
and `browse` endpoints, and try them before falling back to the stored ID.

After install, test on the actual TV:

- Launch app.
- Confirm the channel grid, progress bars, and weather sidebar render and
  remote focus moves smoothly.
- Start at least one AVPlay channel and any changed HLS.js or DASH.js channel.
- Press `OK/Enter` during playback to verify the full-screen programme overlay
  (category/year metadata pill with static resolution/fps pill stacked beneath
  it, hourglass remaining time, progress bar, description, Up Next, and clock)
  and press `OK/Enter` again to confirm instant toggle-off.
- The on-screen System Log panel was removed from the sidebar for a cleaner
  living-room UI; if you need verbose playback diagnostics (`AVPlay` events,
  HLS.js/DASH.js errors, or stream info), attach Tizen WebInspector with
  `tizen debug -p jojplayer1.JOJPlayer -s <tv-ip>:26101`.

## Git Workflow

Keep changes committed in small, clean checkpoints. Do not commit:

- `js/local-credentials.js`
- built `.wgt` packages
- `.buildResult`
- any copied credentials, tokens, or session data

## Troubleshooting

### App install cannot transfer package

Reconnect SDB and retry:

```sh
PATH="$HOME/tizen-studio/tools:$HOME/tizen-studio/tools/ide/bin:$PATH" sdb connect <tv-ip>:26101
PATH="$HOME/tizen-studio/tools:$HOME/tizen-studio/tools/ide/bin:$PATH" ./scripts/tizen-install.sh <tv-ip> <cert-profile>
```

If the TV reports the right IP but `sdb connect` cannot see it, restart the
local SDB server as described in [Manual SDB Checks](#manual-sdb-checks).

### App is stuck on Resolving

Wait for the timeout, then press `Back/Return` and try another channel. For
STVR and CT event feeds this can also mean the programme is not broadcasting or
is blocked online.

### Black screen after stream starts

Press `Back/Return` and reopen the channel. Typical causes (inspectable via
`tizen debug` if needed):

- AVPlay never reached `READY`.
- AVPlay reported `PLAYER_ERROR_NOT_SUPPORTED_FILE`.
- The manifest points at stale child playlists.
- A channel is using a split audio/video fMP4 format that needs HLS.js.

### Signature error during install (`install failed[118, -12]`)

On macOS, Finder can leave `.DS_Store` files inside the project root or
subdirectories such as `assets/`. If a `.DS_Store` slips into the built `.wgt`
after or outside XMLDSig signing, Samsung TVs reject the install with
`install failed[118, -12]` (`Invalid signature` or `Invalid file reference. An
unsigned file was found.`).

`scripts/tizen-install.sh` now removes `.DS_Store` files before building and
passes `-e ".DS_Store" -e "*/.DS_Store" -e ".git/*"` to `tizen build-web` so
macOS metadata files never enter `.buildResult` or `Telka.wgt`.

### JOJ login fails

Confirm the local private credentials file exists before building:

```sh
ls -l js/local-credentials.js
```

Never commit or share that file.
