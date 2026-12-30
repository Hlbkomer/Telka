#!/usr/bin/env node
"use strict";

const http = require("http");
const https = require("https");
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { execFile, spawn } = require("child_process");

const PORT = parseInt(process.env.TELKA_CAST_PORT || process.env.PORT || "8090", 10);
const TV_IP = process.env.TELKA_TV_IP || "192.168.1.100";
const TV_PORT = process.env.TELKA_TV_PORT || "26101";
const APP_ID = "jojplayer1.JOJPlayer";
const DESKTOP_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36";

const YT_DLP_CANDIDATES = [
  process.env.YT_DLP_PATH,
  "/opt/homebrew/bin/yt-dlp",
  "/usr/local/bin/yt-dlp",
  "yt-dlp"
].filter(Boolean);

const BROWSER_CANDIDATES = [
  process.env.TELKA_BROWSER_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/Applications/Chromium.app/Contents/MacOS/Chromium"
].filter(Boolean);

function findExecutable(candidates) {
  for (const p of candidates) {
    if (p.includes("/") && fs.existsSync(p)) {
      return p;
    }
  }
  return "";
}

const YT_DLP_BIN = findExecutable(YT_DLP_CANDIDATES);
const BROWSER_BIN = findExecutable(BROWSER_CANDIDATES);

function getLanIp() {
  const ifaces = os.networkInterfaces();
  for (const name of Object.keys(ifaces)) {
    for (const info of ifaces[name] || []) {
      if (info && info.family === "IPv4" && !info.internal) {
        return info.address;
      }
    }
  }
  return "127.0.0.1";
}

const LAN_IP = process.env.TELKA_CAST_HOST || getLanIp();
const LAN_BASE = "http://" + LAN_IP + ":" + PORT;

const state = {
  castId: 0,
  currentCommand: null,
  tvLastSeenAt: 0,
  relayTokens: new Map()
};

function rememberRelayToken(token, config) {
  state.relayTokens.set(token, config);
  while (state.relayTokens.size > 10) {
    const oldest = state.relayTokens.keys().next().value;
    state.relayTokens.delete(oldest);
  }
}

function parseYoutubeUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.replace(/^www\./, "").toLowerCase();
    if (host === "youtu.be") {
      const id = u.pathname.replace(/^\/+/, "").split("/")[0];
      if (id && /^[A-Za-z0-9_-]{11}$/.test(id)) {
        return { youtubeVideoId: id };
      }
    }
    if (host === "youtube.com" || host === "m.youtube.com") {
      const v = u.searchParams.get("v");
      if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) {
        return { youtubeVideoId: v };
      }
      const liveMatch = /^\/live\/([A-Za-z0-9_-]{11})/.exec(u.pathname);
      if (liveMatch) {
        return { youtubeVideoId: liveMatch[1] };
      }
      if (/^\/@[^/]+\/live\/?$/.test(u.pathname) || /^\/channel\/[^/]+\/live\/?$/.test(u.pathname)) {
        return { youtubeLivePageUrl: rawUrl };
      }
    }
  } catch (error) {
    // Not a valid URL.
  }
  return null;
}

function isDirectStreamUrl(rawUrl) {
  if (parseYoutubeUrl(rawUrl)) {
    return true;
  }
  return /\.(m3u8|mpd|mp4|m4v|webm|ts)(\?|$)/i.test(String(rawUrl || ""));
}

function defaultTitleForUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    return u.hostname.replace(/^www\./, "");
  } catch (error) {
    return "Cast Stream";
  }
}

function normalizeEngine(engine, rawUrl, relay) {
  const clean = String(engine || "auto").toLowerCase();
  if (clean === "avplay" || clean === "hls" || clean === "dash") {
    return clean;
  }
  if (/\.mpd(\?|$)/i.test(rawUrl)) {
    return "dash";
  }
  if (relay && /\.m3u8(\?|$)/i.test(rawUrl)) {
    return "hls";
  }
  return "auto";
}

function buildCustomHeaders(referer, userAgent) {
  const lines = [];
  if (referer) {
    lines.push("Referer: " + referer);
  }
  if (userAgent) {
    lines.push("User-Agent: " + userAgent);
  }
  return lines.join("\r\n");
}

function launchTelkaOnTv(callback) {
  const tizenPath = (process.env.HOME || "") + "/tizen-studio/tools:" +
    (process.env.HOME || "") + "/tizen-studio/tools/ide/bin:" +
    (process.env.PATH || "/usr/local/bin:/usr/bin:/bin");
  const env = Object.assign({}, process.env, { PATH: tizenPath });
  const target = TV_IP + ":" + TV_PORT;

  execFile("sdb", ["connect", target], { env, timeout: 8000 }, function () {
    execFile("tizen", ["run", "-p", APP_ID, "-s", target], { env, timeout: 15000 }, function (err, stdout, stderr) {
      if (callback) {
        callback(err, (stdout || "") + (stderr || ""));
      }
    });
  });
}

function queuePlayCommand(input) {
  const rawUrl = String(input.url || "").trim();
  if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) {
    throw new Error("Please enter a valid http:// or https:// URL");
  }

  const referer = String(input.referer || "").trim();
  const origin = String(input.origin || "").trim();
  const userAgent = String(input.userAgent || "").trim();
  const yt = parseYoutubeUrl(rawUrl);
  const useRelay = !yt && Boolean(input.relay);
  const engine = yt ? "auto" : normalizeEngine(input.engine, rawUrl, useRelay);
  const title = String(input.title || "").trim() || defaultTitleForUrl(rawUrl);

  let playbackUrl = rawUrl;
  let customHeaders = "";

  if (useRelay) {
    const token = crypto.randomBytes(12).toString("hex");
    let resolvedOrigin = origin;
    if (!resolvedOrigin && referer) {
      try {
        resolvedOrigin = new URL(referer).origin;
      } catch (error) {
        resolvedOrigin = "";
      }
    }
    rememberRelayToken(token, {
      referer: referer,
      origin: resolvedOrigin,
      userAgent: userAgent || DESKTOP_UA
    });
    playbackUrl = LAN_BASE + "/proxy?token=" + encodeURIComponent(token) +
      "&url=" + encodeURIComponent(rawUrl);
  } else if (referer || userAgent) {
    customHeaders = buildCustomHeaders(referer, userAgent);
  }

  state.castId += 1;
  state.currentCommand = {
    id: state.castId,
    action: "play",
    url: playbackUrl,
    originalUrl: rawUrl,
    title: title,
    engine: engine,
    relay: useRelay,
    referer: referer,
    customHeaders: customHeaders,
    youtubeVideoId: (yt && yt.youtubeVideoId) || "",
    youtubeLivePageUrl: (yt && yt.youtubeLivePageUrl) || "",
    createdAt: Date.now()
  };

  const tvOnline = Date.now() - state.tvLastSeenAt < 7000;
  let launched = false;
  if (input.autoLaunch !== false && !tvOnline) {
    launched = true;
    launchTelkaOnTv(function (err) {
      if (err) {
        console.log("[cast] Auto-launch warning:", err.message);
      } else {
        console.log("[cast] Launched Telka on " + TV_IP);
      }
    });
  }

  console.log("[cast] #" + state.castId + " PLAY " + title + " (" + engine + (useRelay ? ", relayed" : "") + ")");
  return { command: state.currentCommand, tvOnline: tvOnline, launched: launched };
}

function queueStopCommand() {
  state.castId += 1;
  state.currentCommand = {
    id: state.castId,
    action: "stop",
    createdAt: Date.now()
  };
  console.log("[cast] #" + state.castId + " STOP");
  return state.currentCommand;
}

function fetchUpstream(targetUrl, headers, redirectCount, onResponse, onError) {
  let parsed;
  try {
    parsed = new URL(targetUrl);
  } catch (error) {
    onError(new Error("Invalid upstream URL"));
    return;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    onError(new Error("Unsupported protocol"));
    return;
  }

  const client = parsed.protocol === "https:" ? https : http;
  const req = client.request(parsed, {
    method: "GET",
    headers: headers,
    timeout: 15000
  }, function (upstreamRes) {
    const status = upstreamRes.statusCode || 0;
    const loc = upstreamRes.headers && upstreamRes.headers.location;
    if (status >= 300 && status < 400 && loc && redirectCount < 6) {
      upstreamRes.resume();
      const nextUrl = new URL(loc, targetUrl).toString();
      fetchUpstream(nextUrl, headers, redirectCount + 1, onResponse, onError);
      return;
    }
    onResponse(upstreamRes, targetUrl);
  });

  req.on("timeout", function () {
    req.destroy(new Error("Upstream timed out"));
  });
  req.on("error", onError);
  req.end();
}

function rewriteHlsPlaylist(text, baseUrl, token) {
  const proxyPrefix = LAN_BASE + "/proxy?token=" + encodeURIComponent(token) + "&url=";

  function toProxy(rawRef) {
    try {
      const resolved = new URL(rawRef.trim(), baseUrl).toString();
      return proxyPrefix + encodeURIComponent(resolved);
    } catch (error) {
      return rawRef;
    }
  }

  return text.split(/\r?\n/).map(function (line) {
    const trimmed = line.trim();
    if (!trimmed) {
      return line;
    }
    if (trimmed.startsWith("#")) {
      return line.replace(/URI="([^"]+)"/g, function (match, uri) {
        return 'URI="' + toProxy(uri) + '"';
      });
    }
    return toProxy(trimmed);
  }).join("\n");
}

function handleProxyRequest(req, res, parsedUrl) {
  const token = parsedUrl.searchParams.get("token") || "";
  const targetUrl = parsedUrl.searchParams.get("url") || "";
  const cfg = state.relayTokens.get(token);

  if (!cfg || !targetUrl) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8", "Access-Control-Allow-Origin": "*" });
    res.end("Invalid or expired relay token");
    return;
  }

  const headers = {
    "User-Agent": cfg.userAgent || DESKTOP_UA,
    "Accept": "*/*"
  };
  if (cfg.referer) {
    headers["Referer"] = cfg.referer;
  }
  if (cfg.origin) {
    headers["Origin"] = cfg.origin;
  }
  if (req.headers.range) {
    headers["Range"] = req.headers.range;
  }

  fetchUpstream(targetUrl, headers, 0, function (upstreamRes, finalUrl) {
    const contentType = String(upstreamRes.headers["content-type"] || "");
    const isHls = /\.m3u8(\?|$)/i.test(finalUrl) || /mpegurl/i.test(contentType);

    if (isHls && (upstreamRes.statusCode || 0) >= 200 && (upstreamRes.statusCode || 0) < 300) {
      const chunks = [];
      upstreamRes.on("data", function (c) { chunks.push(c); });
      upstreamRes.on("end", function () {
        const body = Buffer.concat(chunks).toString("utf8");
        const rewritten = rewriteHlsPlaylist(body, finalUrl, token);
        res.writeHead(200, {
          "Content-Type": "application/vnd.apple.mpegurl; charset=utf-8",
          "Cache-Control": "no-store",
          "Access-Control-Allow-Origin": "*"
        });
        res.end(rewritten);
      });
      return;
    }

    const outHeaders = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Expose-Headers": "Content-Length, Content-Range, Accept-Ranges",
      "Cache-Control": "no-store"
    };
    for (const key of ["content-type", "content-length", "content-range", "accept-ranges"]) {
      if (upstreamRes.headers[key]) {
        outHeaders[key] = upstreamRes.headers[key];
      }
    }
    res.writeHead(upstreamRes.statusCode || 502, outHeaders);
    upstreamRes.pipe(res);
  }, function (error) {
    if (!res.headersSent) {
      res.writeHead(502, { "Content-Type": "text/plain; charset=utf-8", "Access-Control-Allow-Origin": "*" });
      res.end("Relay error: " + error.message);
    }
  });
}

function scoreStreamCandidate(item) {
  const u = item.url.toLowerCase();
  let score = 0;
  if (item.type === "hls") score += 40;
  else if (item.type === "dash") score += 30;
  else if (item.type === "youtube") score += 35;
  else if (item.type === "mp4") score += 20;
  if (u.includes("master") || u.includes("index") || u.includes("playlist")) score += 15;
  if (u.includes("chunklist") || u.includes("media_") || u.includes("subtitles") || u.includes("caption") || u.includes("vtt")) score -= 25;
  if (u.includes("ad") && (u.includes("doubleclick") || u.includes("imasdk") || u.includes("googlesyndication"))) score -= 80;
  if (item.source === "browser") score += 10;
  if (item.source === "yt-dlp") score += 12;
  return score;
}

function extractWithYtDlp(pageUrl) {
  return new Promise(function (resolve) {
    if (!YT_DLP_BIN) {
      resolve(null);
      return;
    }
    execFile(
      YT_DLP_BIN,
      ["-J", "--no-playlist", "--no-warnings", "--socket-timeout", "8", pageUrl],
      { timeout: 14000, maxBuffer: 8 * 1024 * 1024 },
      function (err, stdout) {
        if (err || !stdout) {
          resolve(null);
          return;
        }
        try {
          const info = JSON.parse(stdout);
          const streams = [];
          const seen = new Set();

          function pushFmt(url, type, headers, label) {
            if (!url || !/^https?:\/\//i.test(url) || seen.has(url)) {
              return;
            }
            seen.add(url);
            streams.push({
              url: url,
              type: type,
              referer: (headers && (headers.Referer || headers.referer)) || pageUrl,
              userAgent: (headers && (headers["User-Agent"] || headers["user-agent"])) || "",
              label: label || "",
              source: "yt-dlp"
            });
          }

          if (info.manifest_url && /\.m3u8(\?|$)/i.test(info.manifest_url)) {
            pushFmt(info.manifest_url, "hls", info.http_headers, "Master HLS");
          }

          const fmts = Array.isArray(info.formats) ? info.formats.slice().reverse() : [];
          for (const f of fmts) {
            if (!f || !f.url) continue;
            const proto = String(f.protocol || "");
            const ext = String(f.ext || "");
            const hasVideo = f.vcodec && f.vcodec !== "none";
            if (!hasVideo && info.formats.length > 1) continue;
            const label = f.height ? (f.height + "p") : (f.format_note || "");
            if (proto.includes("m3u8") || /\.m3u8(\?|$)/i.test(f.url)) {
              pushFmt(f.manifest_url || f.url, "hls", f.http_headers || info.http_headers, label);
            } else if (proto.includes("dash") || /\.mpd(\?|$)/i.test(f.url)) {
              pushFmt(f.manifest_url || f.url, "dash", f.http_headers || info.http_headers, label);
            } else if (ext === "mp4" && f.acodec && f.acodec !== "none") {
              pushFmt(f.url, "mp4", f.http_headers || info.http_headers, label);
            }
          }

          if (!streams.length && info.url && /^https?:\/\//i.test(info.url)) {
            const t = /\.m3u8/i.test(info.url) ? "hls" : (/\.mpd/i.test(info.url) ? "dash" : "mp4");
            pushFmt(info.url, t, info.http_headers, "");
          }

          if (!streams.length) {
            resolve(null);
            return;
          }
          resolve({ title: info.title || defaultTitleForUrl(pageUrl), streams: streams.slice(0, 8), method: "yt-dlp" });
        } catch (parseErr) {
          resolve(null);
        }
      }
    );
  });
}

function extractWithBrowserSniffer(pageUrl) {
  return new Promise(function (resolve) {
    if (!BROWSER_BIN || typeof WebSocket !== "function") {
      resolve(null);
      return;
    }

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "telka-sniff-"));
    const child = spawn(BROWSER_BIN, [
      "--headless=new",
      "--remote-debugging-port=0",
      "--user-data-dir=" + tmpDir,
      "--autoplay-policy=no-user-gesture-required",
      "--mute-audio",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-background-networking",
      "--window-size=1280,720",
      "about:blank"
    ], { stdio: ["ignore", "ignore", "pipe"] });

    let ws = null;
    let finished = false;
    let pageTitle = "";
    let earlyStopTimer = null;
    let hardTimer = null;
    let msgId = 0;
    const pending = new Map();
    const found = [];
    const seen = new Set();

    function cleanup() {
      if (earlyStopTimer) clearTimeout(earlyStopTimer);
      if (hardTimer) clearTimeout(hardTimer);
      if (ws) {
        try { ws.close(); } catch (e) {}
        ws = null;
      }
      try { child.kill("SIGKILL"); } catch (e) {}
      setTimeout(function () {
        try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) {}
      }, 400);
    }

    function done() {
      if (finished) return;
      finished = true;
      cleanup();
      found.sort(function (a, b) { return scoreStreamCandidate(b) - scoreStreamCandidate(a); });
      resolve({
        title: pageTitle || defaultTitleForUrl(pageUrl),
        streams: found.slice(0, 10),
        method: "browser-sniffer"
      });
    }

    function cdpSend(method, params, sessionId) {
      return new Promise(function (res) {
        if (!ws || ws.readyState !== WebSocket.OPEN) {
          res(null);
          return;
        }
        const id = ++msgId;
        const payload = { id: id, method: method, params: params || {} };
        if (sessionId) payload.sessionId = sessionId;
        pending.set(id, res);
        try {
          ws.send(JSON.stringify(payload));
        } catch (e) {
          pending.delete(id);
          res(null);
        }
      });
    }

    function recordStream(url, headers, contentType) {
      if (!url || !/^https?:\/\//i.test(url) || seen.has(url)) return;
      const lower = url.toLowerCase();
      const ct = String(contentType || "").toLowerCase();
      let type = "";
      if (/\.m3u8(\?|$)/i.test(lower) || ct.includes("mpegurl")) {
        type = "hls";
      } else if (/\.mpd(\?|$)/i.test(lower) || ct.includes("dash+xml")) {
        type = "dash";
      } else if (parseYoutubeUrl(url)) {
        type = "youtube";
      } else if (/\.mp4(\?|$)/i.test(lower) && !lower.includes("preview") && !lower.includes("thumb")) {
        type = "mp4";
      }
      if (!type) return;
      if (lower.includes("doubleclick.net") || lower.includes("googlesyndication") || lower.includes("imasdk")) {
        return;
      }

      seen.add(url);
      const h = headers || {};
      found.push({
        url: url,
        type: type,
        referer: h.Referer || h.referer || pageUrl,
        origin: h.Origin || h.origin || "",
        userAgent: h["User-Agent"] || h["user-agent"] || DESKTOP_UA,
        source: "browser"
      });

      if ((type === "hls" || type === "dash") && !earlyStopTimer) {
        earlyStopTimer = setTimeout(done, 2800);
      }
    }

    hardTimer = setTimeout(done, 15000);

    let stderrBuf = "";
    child.stderr.on("data", function (chunk) {
      if (ws || finished) return;
      stderrBuf += chunk.toString("utf8");
      const m = /DevTools listening on (ws:\/\/[^\s]+)/.exec(stderrBuf);
      if (!m) return;

      ws = new WebSocket(m[1]);
      ws.onmessage = function (ev) {
        let msg;
        try { msg = JSON.parse(String(ev.data)); } catch (e) { return; }

        if (msg.id && pending.has(msg.id)) {
          const fn = pending.get(msg.id);
          pending.delete(msg.id);
          fn(msg.result || null);
          return;
        }

        if (msg.method === "Target.attachedToTarget") {
          const sid = msg.params && msg.params.sessionId;
          if (sid) {
            cdpSend("Network.enable", {}, sid);
            cdpSend("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }, sid);
          }
          return;
        }

        if (msg.method === "Network.requestWillBeSent") {
          const req = msg.params && msg.params.request;
          if (req && req.url) {
            recordStream(req.url, req.headers, "");
          }
          return;
        }

        if (msg.method === "Network.responseReceived") {
          const r = msg.params && msg.params.response;
          if (r && r.url) {
            const ct = (r.headers && (r.headers["content-type"] || r.headers["Content-Type"])) || r.mimeType || "";
            if (/mpegurl|dash\+xml/i.test(ct)) {
              recordStream(r.url, r.requestHeaders, ct);
            }
          }
        }
      };

      ws.onopen = async function () {
        const created = await cdpSend("Target.createTarget", { url: "about:blank" });
        const targetId = created && created.targetId;
        if (!targetId) {
          done();
          return;
        }
        const attached = await cdpSend("Target.attachToTarget", { targetId: targetId, flatten: true });
        const sessionId = attached && attached.sessionId;
        if (!sessionId) {
          done();
          return;
        }
        await cdpSend("Page.enable", {}, sessionId);
        await cdpSend("Network.enable", {}, sessionId);
        await cdpSend("Network.setUserAgentOverride", { userAgent: DESKTOP_UA }, sessionId);
        await cdpSend("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }, sessionId);
        await cdpSend("Page.navigate", { url: pageUrl }, sessionId);

        setTimeout(async function () {
          if (finished) return;
          const res = await cdpSend("Runtime.evaluate", {
            expression: "(function(){try{var btns=document.querySelectorAll('button,[role=button],.vjs-big-play-button,.play,.jw-display-icon-container');for(var i=0;i<btns.length&&i<6;i++){var t=(btns[i].innerText||btns[i].getAttribute('aria-label')||'').toLowerCase();if(!t||t.indexOf('play')>-1||t.indexOf('watch')>-1||t.indexOf('spust')>-1||t.indexOf('prehr')>-1){try{btns[i].click();}catch(e){}}}return document.title||'';}catch(e){return '';}})()",
            returnByValue: true
          }, sessionId);
          if (res && res.result && res.result.value) {
            pageTitle = String(res.result.value).trim();
          }
        }, 3500);
      };

      ws.onerror = function () { done(); };
    });

    child.on("exit", function () {
      if (!finished) done();
    });
  });
}

function extractStreamsFromHtml(html, pageUrl) {
  const cleaned = String(html || "").replace(/\\\//g, "/");
  const titleMatch = /<title[^>]*>([^<]+)<\/title>/i.exec(cleaned);
  const title = titleMatch ? titleMatch[1].replace(/\s+/g, " ").trim() : defaultTitleForUrl(pageUrl);
  const found = [];
  const seen = new Set();

  function add(raw, type) {
    let resolved = raw.replace(/&amp;/g, "&").trim();
    if (resolved.startsWith("//")) {
      resolved = "https:" + resolved;
    }
    try {
      resolved = new URL(resolved, pageUrl).toString();
    } catch (error) {
      return;
    }
    if (!/^https?:\/\//i.test(resolved) || seen.has(resolved)) {
      return;
    }
    seen.add(resolved);
    found.push({ url: resolved, type: type, referer: pageUrl, source: "html" });
  }

  for (const m of cleaned.matchAll(/https?:\/\/[^"'<>\s\\]+\.m3u8(?:\?[^"'<>\s\\]*)?/gi)) {
    add(m[0], "hls");
  }
  for (const m of cleaned.matchAll(/https?:\/\/[^"'<>\s\\]+\.mpd(?:\?[^"'<>\s\\]*)?/gi)) {
    add(m[0], "dash");
  }
  for (const m of cleaned.matchAll(/https?:\/\/[^"'<>\s\\]+\.mp4(?:\?[^"'<>\s\\]*)?/gi)) {
    add(m[0], "mp4");
  }
  for (const m of cleaned.matchAll(/https?:\/\/(?:www\.)?youtube\.com\/embed\/([A-Za-z0-9_-]{11})/gi)) {
    add("https://www.youtube.com/watch?v=" + m[1], "youtube");
  }

  return { title: title, streams: found.slice(0, 10), method: "html" };
}

function extractWithHtml(pageUrl) {
  return new Promise(function (resolve) {
    fetchUpstream(pageUrl, { "User-Agent": DESKTOP_UA, "Accept": "text/html,*/*" }, 0, function (upstreamRes, finalUrl) {
      const chunks = [];
      let total = 0;
      upstreamRes.on("data", function (c) {
        total += c.length;
        if (total <= 4 * 1024 * 1024) {
          chunks.push(c);
        }
      });
      upstreamRes.on("end", function () {
        const html = Buffer.concat(chunks).toString("utf8");
        resolve(extractStreamsFromHtml(html, finalUrl));
      });
    }, function () {
      resolve({ title: defaultTitleForUrl(pageUrl), streams: [], method: "html" });
    });
  });
}

async function smartExtractStreams(pageUrl) {
  console.log("[extract] Scanning " + pageUrl);

  const ytRes = await extractWithYtDlp(pageUrl);
  if (ytRes && ytRes.streams && ytRes.streams.length) {
    console.log("[extract] yt-dlp found " + ytRes.streams.length + " stream(s)");
    return ytRes;
  }

  const browserRes = await extractWithBrowserSniffer(pageUrl);
  if (browserRes && browserRes.streams && browserRes.streams.length) {
    console.log("[extract] browser sniffer found " + browserRes.streams.length + " stream(s)");
    return browserRes;
  }

  const htmlRes = await extractWithHtml(pageUrl);
  console.log("[extract] html fallback found " + htmlRes.streams.length + " stream(s)");
  return htmlRes;
}

function readJsonBody(req, callback) {
  const chunks = [];
  let total = 0;
  req.on("data", function (chunk) {
    total += chunk.length;
    if (total > 128 * 1024) {
      req.destroy();
      return;
    }
    chunks.push(chunk);
  });
  req.on("end", function () {
    try {
      callback(null, JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
    } catch (error) {
      callback(new Error("Invalid JSON body"));
    }
  });
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type"
  });
  res.end(JSON.stringify(payload));
}

function renderHtml() {
  const bookmarklet = "javascript:(function(){var v=document.querySelector('video');var s=(v&&(v.currentSrc||v.src))||'';if(s.indexOf('blob:')===0){s='';}var u='" +
    LAN_BASE + "/?url='+encodeURIComponent(s||location.href)+'&referer='+encodeURIComponent(location.href)+'&title='+encodeURIComponent(document.title||'')+'&autoplay=1';window.open(u,'_blank');})();";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Telka Caster</title>
<style>
  :root {
    --bg: #0c0d0c; --card: #161816; --line: rgba(246,242,232,.14);
    --text: #f6f2e8; --muted: #a9a396; --accent: #1fb7a6; --warm: #e7b95d; --danger: #ff6e5f;
  }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: var(--bg); color: var(--text); padding: 28px 18px 48px; }
  .wrap { max-width: 720px; margin: 0 auto; }
  header { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 20px; flex-wrap: wrap; }
  h1 { margin: 0; font-size: 28px; letter-spacing: -0.02em; }
  .eyebrow { color: var(--accent); font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: .08em; margin: 0 0 4px; }
  .pill { padding: 7px 12px; border-radius: 999px; border: 1px solid var(--line); font-size: 13px; font-weight: 700; color: var(--muted); background: rgba(255,255,255,.04); }
  .pill.ok { border-color: rgba(31,183,166,.55); color: #67f0df; }
  .card { background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 20px; margin-bottom: 16px; }
  label { display: block; font-size: 12px; font-weight: 700; text-transform: uppercase; color: var(--muted); margin: 0 0 6px; }
  input[type=text], input[type=url], select {
    width: 100%; padding: 11px 13px; border-radius: 8px; border: 1px solid var(--line);
    background: #0f100f; color: var(--text); font-size: 15px; outline: none;
  }
  input:focus, select:focus { border-color: var(--accent); }
  .field { margin-bottom: 14px; }
  .row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  @media (max-width: 560px) { .row { grid-template-columns: 1fr; } }
  details { margin-bottom: 14px; }
  summary { cursor: pointer; font-size: 13px; font-weight: 700; color: var(--muted); margin-bottom: 10px; user-select: none; }
  .check { display: flex; align-items: center; gap: 9px; font-size: 14px; color: var(--text); cursor: pointer; margin: 6px 0 4px; }
  .check input { width: 17px; height: 17px; accent-color: var(--accent); }
  .actions { display: flex; flex-wrap: wrap; gap: 10px; }
  button, a.btn {
    padding: 11px 18px; border-radius: 8px; border: 1px solid var(--line); background: #232623;
    color: var(--text); font-size: 14px; font-weight: 700; cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; gap: 6px;
  }
  button.primary { background: var(--accent); border-color: var(--accent); color: #061412; }
  button.danger { border-color: rgba(255,110,95,.45); color: var(--danger); }
  button:disabled { opacity: .5; cursor: wait; }
  .msg { margin-top: 12px; font-size: 14px; color: var(--warm); min-height: 20px; }
  .msg.err { color: var(--danger); }
  .found-list { margin-top: 12px; display: flex; flex-direction: column; gap: 8px; }
  .found-item { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 8px; background: #101210; border: 1px solid var(--line); }
  .found-url { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .recent-item { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 9px 0; border-top: 1px solid var(--line); }
  .recent-item:first-child { border-top: 0; padding-top: 0; }
  .recent-meta { min-width: 0; }
  .recent-title { font-weight: 700; font-size: 14px; }
  .hint { font-size: 13px; color: var(--muted); line-height: 1.45; margin: 0; }
  .bm { background: rgba(231,185,93,.14); border-color: rgba(231,185,93,.45); color: var(--warm); margin-top: 10px; }
  code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; color: #c7f2ec; }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div>
      <p class="eyebrow">Telka</p>
      <h1>Send Stream to TV</h1>
    </div>
    <span id="tv-status" class="pill">Checking TV...</span>
  </header>

  <section class="card">
    <form id="cast-form">
      <div class="field">
        <label for="url">Paste ANY Webpage URL, YouTube Link, or Direct Stream (.m3u8 / .mpd / .mp4)</label>
        <input id="url" type="url" required placeholder="https://...">
      </div>
      <details>
        <summary>Advanced options (title, player engine, Referer / Mac relay)</summary>
        <div class="row">
          <div class="field">
            <label for="title">Title (optional)</label>
            <input id="title" type="text" placeholder="Shown in TV overlay">
          </div>
          <div class="field">
            <label for="engine">TV Player Engine</label>
            <select id="engine">
              <option value="auto">Auto (recommended)</option>
              <option value="avplay">AVPlay (Samsung native)</option>
              <option value="hls">HLS.js (separate audio / AES-128 / relay)</option>
              <option value="dash">DASH.js (.mpd)</option>
            </select>
          </div>
        </div>
        <div class="field">
          <label for="referer">Referer (optional — auto-filled for webpages)</label>
          <input id="referer" type="url" placeholder="https://source-website.com/watch">
        </div>
        <label class="check">
          <input id="relay" type="checkbox">
          <span>Relay stream &amp; headers through this Mac (fixes 403 / CORS blocks)</span>
        </label>
      </details>
      <div class="actions">
        <button type="submit" class="primary" id="play-btn">Play on TV</button>
        <button type="button" id="extract-btn">List Streams on Page</button>
        <button type="button" class="danger" id="stop-btn">Stop TV</button>
        <button type="button" id="launch-btn">Launch Telka</button>
      </div>
      <div id="msg" class="msg"></div>
      <div id="found" class="found-list"></div>
    </form>
  </section>

  <section class="card">
    <p class="eyebrow">1-Click Safari Bookmarklet</p>
    <p class="hint">Drag this button to your Safari bookmarks bar. On any streaming page, click it to automatically sniff the video stream and send it straight to your TV:</p>
    <a class="btn bm" href="${bookmarklet}">Send to Telka</a>
    <p class="hint" style="margin-top:12px;">Smart extractor: <code>${YT_DLP_BIN ? "yt-dlp" : "no yt-dlp"}</code> + <code>${BROWSER_BIN ? "headless browser sniffer" : "HTML only"}</code> &middot; LAN: <code>${LAN_BASE}</code></p>
  </section>

  <section class="card" id="recent-card" style="display:none;">
    <p class="eyebrow">Recent Casts</p>
    <div id="recent-list"></div>
  </section>
</div>
<script>
  var urlInput = document.getElementById("url");
  var titleInput = document.getElementById("title");
  var refererInput = document.getElementById("referer");
  var engineInput = document.getElementById("engine");
  var relayInput = document.getElementById("relay");
  var playBtn = document.getElementById("play-btn");
  var extractBtn = document.getElementById("extract-btn");
  var msgEl = document.getElementById("msg");
  var foundEl = document.getElementById("found");
  var statusEl = document.getElementById("tv-status");
  var recentCard = document.getElementById("recent-card");
  var recentList = document.getElementById("recent-list");

  function setBusy(busy) {
    playBtn.disabled = busy;
    extractBtn.disabled = busy;
  }

  function setMsg(text, isErr) {
    msgEl.textContent = text || "";
    msgEl.className = "msg" + (isErr ? " err" : "");
  }

  function loadRecent() {
    try { return JSON.parse(localStorage.getItem("telka-caster-recent") || "[]"); } catch (e) { return []; }
  }
  function saveRecent(item) {
    var list = loadRecent().filter(function (x) { return x.url !== item.url; });
    list.unshift(item);
    list = list.slice(0, 8);
    try { localStorage.setItem("telka-caster-recent", JSON.stringify(list)); } catch (e) {}
    renderRecent();
  }
  function renderRecent() {
    var list = loadRecent();
    if (!list.length) { recentCard.style.display = "none"; return; }
    recentCard.style.display = "block";
    recentList.innerHTML = "";
    list.forEach(function (item) {
      var row = document.createElement("div");
      row.className = "recent-item";
      row.innerHTML = '<div class="recent-meta"><div class="recent-title"></div><div class="found-url"></div></div>';
      row.querySelector(".recent-title").textContent = item.title || item.url;
      row.querySelector(".found-url").textContent = item.url;
      var btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = "Play";
      btn.onclick = function () {
        urlInput.value = item.url;
        titleInput.value = item.title || "";
        refererInput.value = item.referer || "";
        engineInput.value = item.engine || "auto";
        relayInput.checked = !!item.relay;
        submitCast();
      };
      row.appendChild(btn);
      recentList.appendChild(row);
    });
  }

  refererInput.addEventListener("input", function () {
    if (refererInput.value.trim()) { relayInput.checked = true; }
  });

  async function submitCast() {
    foundEl.innerHTML = "";
    var payload = {
      url: urlInput.value.trim(),
      title: titleInput.value.trim(),
      referer: refererInput.value.trim(),
      engine: engineInput.value,
      relay: relayInput.checked,
      autoExtract: true
    };
    if (!payload.url) { return; }
    setBusy(true);
    setMsg("Resolving & sending to TV (may take a few seconds for webpages)...");
    try {
      var r = await fetch("/api/cast", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      var d = await r.json();
      if (!r.ok) { throw new Error(d.error || ("HTTP " + r.status)); }
      saveRecent({
        url: d.command.originalUrl || payload.url,
        title: d.command.title,
        referer: d.command.referer || "",
        engine: d.command.engine || "auto",
        relay: !!d.command.relay
      });
      var note = d.extractedBy ? (" [found via " + d.extractedBy + "]") : "";
      setMsg("Playing on TV: " + d.command.title + note + (d.launched ? " (launching Telka...)" : ""));
    } catch (e) {
      setMsg(e.message, true);
    } finally {
      setBusy(false);
    }
  }

  document.getElementById("cast-form").addEventListener("submit", function (e) {
    e.preventDefault();
    submitCast();
  });

  extractBtn.addEventListener("click", async function () {
    var pageUrl = urlInput.value.trim();
    if (!pageUrl) { setMsg("Paste a webpage URL first", true); return; }
    foundEl.innerHTML = "";
    setBusy(true);
    setMsg("Sniffing page for live video streams (takes ~5-12s)...");
    try {
      var r = await fetch("/api/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: pageUrl })
      });
      var d = await r.json();
      if (!r.ok) { throw new Error(d.error || ("HTTP " + r.status)); }
      if (!d.streams || !d.streams.length) {
        setMsg("No stream found (site may require login, click-through, or anti-bot verification).", true);
        return;
      }
      if (!titleInput.value.trim() && d.title) { titleInput.value = d.title; }
      setMsg("Found " + d.streams.length + " stream(s) via " + d.method + " — click Play on one:");
      d.streams.forEach(function (s) {
        var row = document.createElement("div");
        row.className = "found-item";
        row.innerHTML = '<div class="found-url"></div>';
        row.querySelector(".found-url").textContent = "[" + s.type.toUpperCase() + (s.label ? " " + s.label : "") + "] " + s.url;
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "primary";
        btn.textContent = "Play";
        btn.onclick = function () {
          urlInput.value = s.url;
          refererInput.value = s.referer || pageUrl;
          relayInput.checked = s.type !== "youtube";
          engineInput.value = s.type === "dash" ? "dash" : (s.type === "hls" ? "hls" : "auto");
          submitCast();
        };
        row.appendChild(btn);
        foundEl.appendChild(row);
      });
    } catch (e) {
      setMsg(e.message, true);
    } finally {
      setBusy(false);
    }
  });

  document.getElementById("stop-btn").addEventListener("click", async function () {
    await fetch("/api/stop", { method: "POST" });
    setMsg("Stop sent to TV.");
  });

  document.getElementById("launch-btn").addEventListener("click", async function () {
    setMsg("Launching Telka on TV...");
    var r = await fetch("/api/launch", { method: "POST" });
    var d = await r.json();
    setMsg(d.ok ? "Telka launched on TV." : ("Launch failed: " + d.error), !d.ok);
  });

  async function refreshStatus() {
    try {
      var r = await fetch("/api/status");
      var d = await r.json();
      if (d.tvConnected) {
        statusEl.textContent = "TV connected";
        statusEl.className = "pill ok";
      } else {
        statusEl.textContent = "TV idle (auto-launches Telka)";
        statusEl.className = "pill";
      }
    } catch (e) {}
  }

  var qs = new URLSearchParams(location.search);
  if (qs.get("url")) { urlInput.value = qs.get("url"); }
  if (qs.get("referer")) { refererInput.value = qs.get("referer"); }
  if (qs.get("title")) { titleInput.value = qs.get("title"); }

  renderRecent();
  refreshStatus();
  setInterval(refreshStatus, 2500);
  if (qs.get("autoplay") === "1" && urlInput.value.trim()) {
    submitCast();
  }
</script>
</body>
</html>`;
}

function startServer(initialCliCast) {
  const server = http.createServer(function (req, res) {
    if (req.method === "OPTIONS") {
      res.writeHead(204, {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type"
      });
      res.end();
      return;
    }

    const parsedUrl = new URL(req.url || "/", "http://localhost:" + PORT);
    const pathname = parsedUrl.pathname;

    if (req.method === "GET" && pathname === "/") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      res.end(renderHtml());
      return;
    }

    if (req.method === "GET" && pathname === "/api/status") {
      const ago = state.tvLastSeenAt ? Date.now() - state.tvLastSeenAt : null;
      sendJson(res, 200, {
        tvConnected: ago !== null && ago < 7000,
        tvLastSeenMs: ago,
        lanUrl: LAN_BASE,
        tvIp: TV_IP,
        ytDlp: Boolean(YT_DLP_BIN),
        browserSniffer: Boolean(BROWSER_BIN),
        currentCommand: state.currentCommand
      });
      return;
    }

    if (req.method === "GET" && pathname === "/api/tv/poll") {
      const since = parseInt(parsedUrl.searchParams.get("since") || "0", 10) || 0;
      const boot = parsedUrl.searchParams.get("boot") === "1";
      state.tvLastSeenAt = Date.now();

      const cmd = state.currentCommand;
      const isFresh = cmd && (Date.now() - cmd.createdAt < 90000);
      if (cmd && cmd.id > since && (!boot || (cmd.action === "play" && isFresh))) {
        sendJson(res, 200, { ok: true, id: cmd.id, command: cmd });
        return;
      }

      sendJson(res, 200, { ok: true, id: state.castId, command: null });
      return;
    }

    if (req.method === "POST" && pathname === "/api/cast") {
      readJsonBody(req, async function (err, body) {
        if (err) {
          sendJson(res, 400, { error: err.message });
          return;
        }
        try {
          const input = Object.assign({}, body);
          let extractedBy = "";
          if (input.autoExtract !== false && !isDirectStreamUrl(input.url)) {
            const extracted = await smartExtractStreams(input.url);
            if (!extracted || !extracted.streams || !extracted.streams.length) {
              sendJson(res, 422, {
                error: "Could not find a video stream on that page (it may require login, interactive click, or anti-bot verification)."
              });
              return;
            }
            const best = extracted.streams[0];
            extractedBy = extracted.method || best.source || "extractor";
            input.title = input.title || extracted.title;
            input.referer = input.referer || best.referer || input.url;
            input.origin = best.origin || "";
            input.userAgent = best.userAgent || "";
            input.url = best.url;
            if (best.type !== "youtube") {
              input.relay = true;
              if (!input.engine || input.engine === "auto") {
                input.engine = best.type === "dash" ? "dash" : (best.type === "hls" ? "hls" : "auto");
              }
            }
          }
          const result = queuePlayCommand(input);
          sendJson(res, 200, Object.assign({ ok: true, extractedBy: extractedBy }, result));
        } catch (castErr) {
          sendJson(res, 400, { error: castErr.message });
        }
      });
      return;
    }

    if (req.method === "POST" && pathname === "/api/stop") {
      const cmd = queueStopCommand();
      sendJson(res, 200, { ok: true, command: cmd });
      return;
    }

    if (req.method === "POST" && pathname === "/api/launch") {
      launchTelkaOnTv(function (err, output) {
        sendJson(res, err ? 500 : 200, {
          ok: !err,
          error: err ? err.message : "",
          output: output.trim()
        });
      });
      return;
    }

    if (req.method === "POST" && pathname === "/api/extract") {
      readJsonBody(req, async function (err, body) {
        const pageUrl = body && String(body.url || "").trim();
        if (err || !pageUrl || !/^https?:\/\//i.test(pageUrl)) {
          sendJson(res, 400, { error: "Please provide a valid webpage URL" });
          return;
        }
        try {
          const extracted = await smartExtractStreams(pageUrl);
          sendJson(res, 200, Object.assign({ ok: true, pageUrl: pageUrl }, extracted));
        } catch (extractErr) {
          sendJson(res, 502, { error: "Extraction failed: " + extractErr.message });
        }
      });
      return;
    }

    if (req.method === "GET" && pathname === "/proxy") {
      handleProxyRequest(req, res, parsedUrl);
      return;
    }

    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
  });

  server.listen(PORT, "0.0.0.0", function () {
    console.log("Telka Caster running:");
    console.log("  Local:   http://localhost:" + PORT);
    console.log("  LAN:     " + LAN_BASE);
    console.log("  TV:      " + TV_IP + ":" + TV_PORT);
    console.log("  yt-dlp:  " + (YT_DLP_BIN || "not found"));
    console.log("  Browser: " + (BROWSER_BIN || "not found"));
    if (initialCliCast) {
      Promise.resolve().then(async function () {
        const input = Object.assign({}, initialCliCast);
        if (!isDirectStreamUrl(input.url)) {
          const ex = await smartExtractStreams(input.url);
          if (ex && ex.streams && ex.streams.length) {
            const best = ex.streams[0];
            input.title = input.title || ex.title;
            input.referer = input.referer || best.referer || input.url;
            input.url = best.url;
            input.relay = best.type !== "youtube";
          }
        }
        queuePlayCommand(input);
      }).catch(function (err) {
        console.error("[cast]", err.message);
      });
    }
  });
}

function parseCliArgs(argv) {
  const opts = { url: "", referer: "", engine: "auto", relay: false, title: "" };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--referer" && argv[i + 1]) {
      opts.referer = argv[++i];
      opts.relay = true;
    } else if (a === "--engine" && argv[i + 1]) {
      opts.engine = argv[++i];
    } else if (a === "--title" && argv[i + 1]) {
      opts.title = argv[++i];
    } else if (a === "--relay") {
      opts.relay = true;
    } else if (/^https?:\/\//i.test(a) && !opts.url) {
      opts.url = a;
    }
  }
  return opts;
}

const cli = parseCliArgs(process.argv.slice(2));
if (cli.url) {
  const payload = JSON.stringify(Object.assign({ autoExtract: true }, cli));
  const req = http.request({
    hostname: "127.0.0.1",
    port: PORT,
    path: "/api/cast",
    method: "POST",
    headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) },
    timeout: 25000
  }, function (res) {
    const chunks = [];
    res.on("data", function (c) { chunks.push(c); });
    res.on("end", function () {
      console.log(Buffer.concat(chunks).toString("utf8"));
    });
  });
  req.on("error", function () {
    startServer(cli);
  });
  req.write(payload);
  req.end();
} else {
  startServer(null);
}
