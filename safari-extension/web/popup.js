"use strict";

const dotEl = document.getElementById("dot");
const stateEl = document.getElementById("state");
const titleEl = document.getElementById("title");
const hintEl = document.getElementById("hint");
const mainBtn = document.getElementById("main-btn");
const secondaryBtn = document.getElementById("secondary-btn");
const extrasEl = document.getElementById("extras");
const compatBtn = document.getElementById("compat-btn");
const stopLinkBtn = document.getElementById("stop-link-btn");
const altWrapEl = document.getElementById("alt-wrap");
const altListEl = document.getElementById("alt-list");

let activeTabUrl = "";
let activeTabTitle = "";
let detectedStreams = [];
let currentStream = null;
let mode = "scanning";

function sendNative(payload) {
  return browser.runtime.sendNativeMessage("com.telka.cast.Extension", payload);
}

function setUi(status, stateText, titleText, hintText, btnText, btnClass) {
  dotEl.className = "dot" + (status ? " " + status : "");
  stateEl.textContent = stateText;
  titleEl.textContent = titleText || "";
  hintEl.textContent = hintText || "";
  mainBtn.textContent = btnText;
  mainBtn.className = "btn " + (btnClass || "primary");
  mainBtn.disabled = false;
}

function parseYoutubeUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.replace(/^www\./, "").toLowerCase();
    if (host === "youtu.be") {
      const id = u.pathname.replace(/^\/+/, "").split("/")[0];
      if (id && /^[A-Za-z0-9_-]{11}$/.test(id)) return { youtubeVideoId: id };
    }
    if (host === "youtube.com" || host === "m.youtube.com") {
      const v = u.searchParams.get("v");
      if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return { youtubeVideoId: v };
      const liveMatch = /^\/live\/([A-Za-z0-9_-]{11})/.exec(u.pathname);
      if (liveMatch) return { youtubeVideoId: liveMatch[1] };
      if (/^\/@[^/]+\/live\/?$/.test(u.pathname) || /^\/channel\/[^/]+\/live\/?$/.test(u.pathname)) {
        return { youtubeLivePageUrl: rawUrl };
      }
    }
  } catch (e) {}
  return null;
}

function scoreStream(item) {
  const u = item.url.toLowerCase();
  let s = 0;
  if (item.type === "hls") s += 50;
  else if (item.type === "dash") s += 40;
  else if (item.type === "youtube") s += 45;
  else if (item.type === "mp4") s += 25;
  if (item.source === "video") s += 25;
  if (item.source === "resource") s += 15;
  if (u.includes("master") || u.includes("index") || u.includes("playlist")) s += 15;
  if (u.includes("chunklist") || u.includes("media_") || u.includes("subtitles") || u.includes("caption") || u.includes("vtt")) s -= 30;
  if (u.includes("doubleclick") || u.includes("googlesyndication") || u.includes("imasdk")) s -= 100;
  return s;
}

function collectFrameStreams() {
  const found = [];
  const seen = new Set();
  const frameUrl = location.href;

  function add(raw, type, source) {
    if (!raw || typeof raw !== "string") return;
    let url = raw.replace(/&amp;/g, "&").trim();
    if (!url || url.indexOf("blob:") === 0 || url.indexOf("data:") === 0) return;
    if (url.indexOf("//") === 0) url = location.protocol + url;
    try {
      url = new URL(url, frameUrl).toString();
    } catch (e) {
      return;
    }
    if (!/^https?:\/\//i.test(url) || seen.has(url)) return;
    const lower = url.toLowerCase();
    if (lower.includes("doubleclick.net") || lower.includes("googlesyndication") || lower.includes("imasdk")) return;
    seen.add(url);
    found.push({ url: url, type: type, source: source, referer: frameUrl });
  }

  function classify(url) {
    const lower = url.toLowerCase();
    if (/\.m3u8(\?|$)/i.test(lower)) return "hls";
    if (/\.mpd(\?|$)/i.test(lower)) return "dash";
    if (/\.mp4(\?|$)/i.test(lower) && !lower.includes("thumb") && !lower.includes("preview")) return "mp4";
    return "";
  }

  document.querySelectorAll("video, video source").forEach(function (el) {
    const src = el.currentSrc || el.src || el.getAttribute("src") || "";
    const type = classify(src) || (el.tagName === "VIDEO" ? "hls" : "");
    if (src && type) add(src, type, "video");
  });

  if (window.performance && performance.getEntriesByType) {
    const entries = performance.getEntriesByType("resource") || [];
    for (let i = entries.length - 1; i >= 0; i -= 1) {
      const name = entries[i] && entries[i].name;
      if (!name) continue;
      const type = classify(name);
      if (type) add(name, type, "resource");
    }
  }

  document.querySelectorAll("iframe").forEach(function (frame) {
    const src = frame.src || "";
    const yt = /youtube\.com\/embed\/([A-Za-z0-9_-]{11})/i.exec(src);
    if (yt) add("https://www.youtube.com/watch?v=" + yt[1], "youtube", "iframe");
  });

  if (!found.length && document.documentElement) {
    const html = (document.documentElement.innerHTML || "").slice(0, 600000).replace(/\\\//g, "/");
    let m;
    const hlsRe = /https?:\/\/[^"'<>\s\\]+\.m3u8(?:\?[^"'<>\s\\]*)?/gi;
    while ((m = hlsRe.exec(html)) && found.length < 8) add(m[0], "hls", "html");
    const mpdRe = /https?:\/\/[^"'<>\s\\]+\.mpd(?:\?[^"'<>\s\\]*)?/gi;
    while ((m = mpdRe.exec(html)) && found.length < 8) add(m[0], "dash", "html");
  }

  return found;
}

function renderAlternates() {
  const others = detectedStreams.filter(function (s) {
    return !currentStream || s.url !== currentStream.url;
  }).slice(0, 4);

  if (!others.length) {
    altWrapEl.hidden = true;
    return;
  }

  altWrapEl.hidden = false;
  altListEl.innerHTML = "";
  others.forEach(function (s) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "alt-btn";
    b.textContent = "[" + s.type.toUpperCase() + "] " + s.url;
    b.addEventListener("click", function () {
      playStream(s, true);
    });
    altListEl.appendChild(b);
  });
}

function updateExtrasVisibility() {
  extrasEl.hidden = compatBtn.hidden && stopLinkBtn.hidden && altWrapEl.hidden;
}

async function stopTvPlayback() {
  mainBtn.disabled = true;
  secondaryBtn.hidden = true;
  stopLinkBtn.hidden = true;
  try {
    await sendNative({ action: "stop" });
    mode = "retry";
    compatBtn.hidden = true;
    altWrapEl.hidden = true;
    updateExtrasVisibility();
    setUi("", "Stopped TV", activeTabTitle, "", detectedStreams.length ? "Play on TV" : "Retry", "primary");
  } catch (err) {
    setUi("err", "Stop failed", activeTabTitle, err.message || String(err), "Retry", "primary");
  }
}

async function playStream(item, useRelay) {
  currentStream = item;
  mode = "sending";
  secondaryBtn.hidden = true;
  compatBtn.hidden = true;
  stopLinkBtn.hidden = true;
  altWrapEl.hidden = true;
  updateExtrasVisibility();
  setUi("", "Sending to TV...", item.title || activeTabTitle || item.url, useRelay ? "" : "Trying direct TV player...", "Sending...", "primary");
  mainBtn.disabled = true;

  const isYt = item.type === "youtube" || Boolean(parseYoutubeUrl(item.url));
  const engine = isYt
    ? "auto"
    : (item.type === "dash"
      ? "dash"
      : (useRelay && item.type === "hls" ? "hls" : "auto"));

  try {
    const res = await sendNative({
      action: "cast",
      url: item.url,
      title: item.title || activeTabTitle || "Safari Stream",
      referer: item.referer || activeTabUrl || "",
      engine: engine,
      relay: !isYt && useRelay
    });
    if (!res || !res.ok) {
      throw new Error((res && res.error) || "Could not reach TV");
    }
    mode = "playing";
    setUi(
      "ok",
      "Playing on TV",
      res.title || activeTabTitle || "Stream",
      res.launched ? "Opening Telka on your TV..." : (!useRelay && !isYt ? "Direct TV player active" : ""),
      "Stop TV",
      "danger"
    );
    compatBtn.hidden = isYt || !useRelay;
    renderAlternates();
    updateExtrasVisibility();
  } catch (err) {
    mode = "retry";
    setUi("err", "Failed to send", activeTabTitle, err.message || String(err), "Try Again", "primary");
  }
}

async function scanActiveTab() {
  const tabs = await browser.tabs.query({ active: true, currentWindow: true });
  const tab = tabs && tabs[0];
  if (!tab || !tab.id) {
    throw new Error("No active Safari tab");
  }

  activeTabUrl = tab.url || "";
  activeTabTitle = (tab.title || "").replace(/\s*[-|–]\s*YouTube$/i, "").trim();

  const collected = [];
  const seen = new Set();

  if (parseYoutubeUrl(activeTabUrl)) {
    seen.add(activeTabUrl);
    collected.push({ url: activeTabUrl, type: "youtube", source: "video", referer: activeTabUrl });
  }

  if (/^https?:\/\//i.test(activeTabUrl)) {
    try {
      const results = await browser.scripting.executeScript({
        target: { tabId: tab.id, allFrames: true },
        func: collectFrameStreams
      });
      for (const r of results || []) {
        for (const item of (r && r.result) || []) {
          if (!seen.has(item.url)) {
            seen.add(item.url);
            collected.push(item);
          }
        }
      }
    } catch (e) {}
  }

  collected.sort(function (a, b) { return scoreStream(b) - scoreStream(a); });
  detectedStreams = collected;
  return detectedStreams;
}

async function scanAndPlay() {
  mode = "scanning";
  secondaryBtn.hidden = true;
  compatBtn.hidden = true;
  stopLinkBtn.hidden = true;
  altWrapEl.hidden = true;
  updateExtrasVisibility();
  setUi("", "Finding stream...", "", "", "Scanning...", "primary");
  mainBtn.disabled = true;

  try {
    await scanActiveTab();

    if (!detectedStreams.length) {
      mode = "retry";
      setUi(
        "err",
        "No stream found",
        activeTabTitle,
        "Start playing the video on this page first, then click Retry.",
        "Retry",
        "primary"
      );
      stopLinkBtn.hidden = false;
      updateExtrasVisibility();
      return;
    }

    await playStream(detectedStreams[0], true);
  } catch (err) {
    mode = "retry";
    setUi("err", "Scan failed", activeTabTitle, err.message || String(err), "Retry", "primary");
    stopLinkBtn.hidden = false;
    updateExtrasVisibility();
  }
}

async function initPopup() {
  mode = "scanning";
  secondaryBtn.hidden = true;
  compatBtn.hidden = true;
  stopLinkBtn.hidden = true;
  altWrapEl.hidden = true;
  updateExtrasVisibility();
  setUi("", "Checking TV...", "", "", "Checking...", "primary");
  mainBtn.disabled = true;

  try {
    const st = await sendNative({ action: "state" });
    if (st && st.active) {
      const playingUrl = st.originalUrl || "";
      const isYt = Boolean(parseYoutubeUrl(playingUrl));
      currentStream = playingUrl ? {
        url: playingUrl,
        title: st.title || "",
        type: isYt ? "youtube" : (st.engine === "dash" ? "dash" : "hls"),
        referer: st.referer || ""
      } : null;
      mode = "playing";
      setUi(
        "ok",
        "Playing on TV",
        st.title || "Stream",
        "",
        "Stop TV",
        "danger"
      );
      compatBtn.hidden = isYt || !st.relay || !currentStream;
      updateExtrasVisibility();

      try {
        await scanActiveTab();
        const sameTab = Boolean(st.referer && activeTabUrl && activeTabUrl === st.referer);
        if (detectedStreams.length && (!playingUrl || detectedStreams[0].url !== playingUrl) && !sameTab) {
          secondaryBtn.textContent = "Play this tab instead";
          secondaryBtn.hidden = false;
        }
        if (sameTab) {
          renderAlternates();
        }
        updateExtrasVisibility();
      } catch (e) {}
      return;
    }
  } catch (e) {}

  await scanAndPlay();
}

mainBtn.addEventListener("click", function () {
  if (mode === "playing") {
    stopTvPlayback();
    return;
  }
  scanAndPlay();
});

secondaryBtn.addEventListener("click", function () {
  if (detectedStreams.length) {
    playStream(detectedStreams[0], true);
  }
});

compatBtn.addEventListener("click", function () {
  if (currentStream) {
    playStream(currentStream, false);
  }
});

stopLinkBtn.addEventListener("click", function () {
  stopTvPlayback();
});

initPopup();
