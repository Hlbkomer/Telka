(function () {
  "use strict";

  var Telka = window.Telka = window.Telka || {};
  var channels = Telka.channels;
  var channelOrder = Telka.channelOrder;
  var requestTimeoutMs = Telka.requestTimeoutMs;
  var errorMessage = Telka.util.errorMessage;
  var postJson = Telka.net.postJson;
  var postJsonAsText = Telka.net.postJsonAsText;
  var getText = Telka.net.getText;
  var getJson = Telka.net.getJson;

  var html5Video = document.getElementById("html5-video");
  var externalFramePlayer = document.getElementById("external-frame-player");

  var avplayStartTimer = null;
  var avplayStarted = false;
  var avplayInfoLogged = false;
  var avplayInfoLogTimers = [];
  var avplayLastInfoSignature = "";
  var avplayLastBitrate = "";
  var avplayMasterVariants = [];
  var avplayMatchedVariant = false;
  var hlsPlayer = null;
  var hlsNetworkRetryTimer = null;
  var dashPlayer = null;
  var externalFrameActive = false;
  var youtubeResolverFrame = null;
  var youtubeResolverCleanup = null;
  var youtubeResolverRequestId = 0;
  var playbackRequestId = 0;
  var currentChannelIndex = 0;
  var currentChannelKey = "";
  var currentCastItem = null;
  var userPaused = false;
  var activeRecoveryContext = null;
  var recoveryAttempts = 0;
  var recoveryTimer = null;
  var playbackWatchdogTimer = null;
  var watchdogState = null;
  var pendingResumeTime = 0;
  var currentStreamInfo = { width: 0, height: 0, fps: 0 };

  var tivioApiKey = "AIzaSyB02udgMkNLADkLJ_w5YNBMR2VR1WHfusI";
  var tivioTenantId = "XEpbY0V54AE34rFO7dB2-i9m04";
  var tivioAuth = {
    idToken: "",
    expiresAt: 0
  };
  var tivioCapabilities = [
    { codec: "h264", protocol: "dash", encryption: "none" },
    { codec: "h264", protocol: "hls", encryption: "none" }
  ];
  var tivioHlsFirstCapabilities = [
    { codec: "h264", protocol: "hls", encryption: "none" },
    { codec: "h264", protocol: "dash", encryption: "none" }
  ];

  var hooks = {
    log: function () {},
    setPlaybackUi: function () {},
    isPlaybackFullscreen: function () { return false; },
    setActiveChannel: function () {},
    showChannelOverlay: function () {},
    showCastOverlay: function () {},
    setPendingOverlayChannelKey: function () {},
    onStreamInfoChanged: function () {}
  };

  function log(message) {
    hooks.log(message);
  }

  function setPlaybackUi(isPlaying) {
    hooks.setPlaybackUi(isPlaying);
  }

  function isPlaybackFullscreen() {
    return hooks.isPlaybackFullscreen();
  }

  function setActiveChannel(channelKey) {
    currentChannelKey = channelKey || currentChannelKey;
    hooks.setActiveChannel(channelKey);
  }

  function showChannelOverlay(channelKey) {
    hooks.showChannelOverlay(channelKey);
  }

  function hasAvplay() {
    return !!(window.webapis && window.webapis.avplay);
  }

  function getLoginCredentials() {
    var local = window.JOJ_LOCAL_LOGIN;
    if (local && local.email && local.password) {
      return {
        email: String(local.email),
        password: String(local.password)
      };
    }

    return {
      email: "",
      password: ""
    };
  }

  function destroyHlsPlayer() {
    if (hlsNetworkRetryTimer) {
      window.clearTimeout(hlsNetworkRetryTimer);
      hlsNetworkRetryTimer = null;
    }
    if (!hlsPlayer) {
      return;
    }

    logHtml5VideoInfo("before HLS.js stop");

    try {
      hlsPlayer.destroy();
    } catch (error) {
      // Destroy is best-effort when switching playback engines.
    }
    hlsPlayer = null;
  }

  function destroyDashPlayer() {
    if (!dashPlayer) {
      return;
    }

    logHtml5VideoInfo("before DASH.js stop");

    try {
      dashPlayer.reset();
    } catch (error) {
      // Reset is best-effort when switching playback engines.
    }
    dashPlayer = null;
  }

  function ensureExternalFramePlayer() {
    var playerStage;

    if (externalFramePlayer) {
      return externalFramePlayer;
    }

    playerStage = document.querySelector(".player-stage");
    if (!playerStage) {
      return null;
    }

    externalFramePlayer = document.createElement("iframe");
    externalFramePlayer.id = "external-frame-player";
    externalFramePlayer.className = "external-frame-player";
    externalFramePlayer.title = "External live player";
    externalFramePlayer.setAttribute("allow", "autoplay; fullscreen; encrypted-media; picture-in-picture");
    playerStage.appendChild(externalFramePlayer);
    return externalFramePlayer;
  }

  function closeExternalFramePlayer() {
    if (!externalFramePlayer) {
      return;
    }

    externalFrameActive = false;
    externalFramePlayer.onload = null;
    externalFramePlayer.onerror = null;
    externalFramePlayer.style.display = "none";
    try {
      externalFramePlayer.src = "about:blank";
    } catch (error) {
      // Some TV web engines make iframe cleanup best-effort.
    }
  }


  function clearAvplayStartWatchdog() {
    if (avplayStartTimer) {
      window.clearTimeout(avplayStartTimer);
      avplayStartTimer = null;
    }
  }

  function clearAvplayInfoTimers() {
    while (avplayInfoLogTimers.length) {
      window.clearTimeout(avplayInfoLogTimers.pop());
    }
  }

  function clearPlaybackWatchdog() {
    if (playbackWatchdogTimer) {
      window.clearInterval(playbackWatchdogTimer);
      playbackWatchdogTimer = null;
    }
    watchdogState = null;
  }

  function clearRecoveryTimer() {
    if (recoveryTimer) {
      window.clearTimeout(recoveryTimer);
      recoveryTimer = null;
    }
  }

  function resetRecoveryState() {
    clearRecoveryTimer();
    recoveryAttempts = 0;
    pendingResumeTime = 0;
  }

  function parseFrameRateValue(raw) {
    var text;
    var parts;
    var num;
    var den;
    var val;

    if (typeof raw === "number") {
      val = raw;
    } else if (typeof raw === "string") {
      text = raw.trim();
      if (!text) {
        return 0;
      }
      if (text.indexOf("/") > -1) {
        parts = text.split("/");
        num = parseFloat(parts[0]);
        den = parseFloat(parts[1]);
        val = (isFinite(num) && isFinite(den) && den > 0) ? (num / den) : 0;
      } else {
        val = parseFloat(text);
      }
    } else {
      return 0;
    }

    if (!isFinite(val) || val < 10 || val > 240) {
      return 0;
    }

    return Math.round(val);
  }

  function extractDashVideoFps(mpd) {
    var periods = (mpd && mpd.Period_asArray) || [];
    var byHeight = {};
    var fallback = 0;
    var p;
    var a;
    var r;
    var sets;
    var set;
    var reps;
    var rep;
    var isVideo;
    var fps;

    for (p = 0; p < periods.length; p += 1) {
      sets = (periods[p] && periods[p].AdaptationSet_asArray) || [];
      for (a = 0; a < sets.length; a += 1) {
        set = sets[a] || {};
        reps = set.Representation_asArray || [];
        isVideo = String(set.contentType || set.mimeType || "").indexOf("video") > -1 ||
          (reps[0] && (String(reps[0].mimeType || "").indexOf("video") > -1 || reps[0].width || reps[0].height));
        if (!isVideo) {
          continue;
        }
        for (r = 0; r < reps.length; r += 1) {
          rep = reps[r] || {};
          fps = parseFrameRateValue(rep.frameRate || set.frameRate || set.maxFrameRate);
          if (fps > 0) {
            if (!fallback) {
              fallback = fps;
            }
            if (rep.height) {
              byHeight[String(rep.height)] = fps;
            }
          }
        }
      }
    }

    return { byHeight: byHeight, fallback: fallback };
  }

  function parseHlsMasterVariants(text) {
    var lines = String(text || "").split(/\r?\n/);
    var variants = [];
    var i;
    var line;
    var resMatch;
    var bwMatch;
    var avgMatch;
    var fpsMatch;

    for (i = 0; i < lines.length; i += 1) {
      line = lines[i];
      if (line.indexOf("#EXT-X-STREAM-INF:") !== 0) {
        continue;
      }
      resMatch = /RESOLUTION=(\d+)x(\d+)/i.exec(line);
      bwMatch = /(?:^|,)BANDWIDTH=(\d+)/i.exec(line);
      avgMatch = /AVERAGE-BANDWIDTH=(\d+)/i.exec(line);
      fpsMatch = /FRAME-RATE=([0-9.]+)/i.exec(line);
      if (resMatch) {
        variants.push({
          width: parseInt(resMatch[1], 10) || 0,
          height: parseInt(resMatch[2], 10) || 0,
          bandwidth: bwMatch ? (parseInt(bwMatch[1], 10) || 0) : 0,
          avgBandwidth: avgMatch ? (parseInt(avgMatch[1], 10) || 0) : 0,
          fps: fpsMatch ? parseFrameRateValue(fpsMatch[1]) : 0
        });
      }
    }

    return variants;
  }

  function matchAvplayVariantByBitrate(rawBitrate) {
    var bps = parseInt(rawBitrate, 10) || 0;
    var best = null;
    var bestDiff = Infinity;
    var i;
    var v;
    var refBw;
    var diff;

    if (!bps || !avplayMasterVariants.length) {
      return null;
    }
    if (bps < 50000) {
      bps *= 1000;
    }

    for (i = 0; i < avplayMasterVariants.length; i += 1) {
      v = avplayMasterVariants[i];
      refBw = v.bandwidth || v.avgBandwidth;
      if (!refBw) {
        continue;
      }
      diff = Math.abs(refBw - bps) / Math.max(refBw, bps);
      if (v.avgBandwidth) {
        diff = Math.min(diff, Math.abs(v.avgBandwidth - bps) / Math.max(v.avgBandwidth, bps));
      }
      if (diff < bestDiff) {
        bestDiff = diff;
        best = v;
      }
    }

    if (best && bestDiff <= 0.45) {
      return best;
    }
    return null;
  }

  function applyAvplayMasterInfo(bitrateOverride) {
    var matched;

    if (!avplayMasterVariants.length) {
      return false;
    }

    matched = matchAvplayVariantByBitrate(bitrateOverride || avplayLastBitrate);
    if (!matched && avplayMasterVariants.length === 1) {
      matched = avplayMasterVariants[0];
    }
    if (!matched) {
      return false;
    }

    avplayMatchedVariant = true;
    updateStreamInfo(matched.width, matched.height, matched.fps);
    return true;
  }

  function loadAvplayMasterManifest(url, requestId) {
    if (!url || url.indexOf("m3u8") === -1) {
      return;
    }
    getText(url, function (text) {
      if (requestId !== playbackRequestId) {
        return;
      }
      avplayMasterVariants = parseHlsMasterVariants(text);
      applyAvplayMasterInfo();
    }, function () {
      // Master manifest probe is purely advisory for overlay resolution/fps.
    });
  }

  function getStreamInfo() {
    return {
      width: currentStreamInfo.width,
      height: currentStreamInfo.height,
      fps: currentStreamInfo.fps
    };
  }

  function resetStreamInfo() {
    if (currentStreamInfo.width || currentStreamInfo.height || currentStreamInfo.fps) {
      currentStreamInfo = { width: 0, height: 0, fps: 0 };
      hooks.onStreamInfoChanged(getStreamInfo());
    } else {
      currentStreamInfo = { width: 0, height: 0, fps: 0 };
    }
  }

  function updateStreamInfo(width, height, fps) {
    var nextWidth = (typeof width === "number" && width > 0) ? Math.round(width) : currentStreamInfo.width;
    var nextHeight = (typeof height === "number" && height > 0) ? Math.round(height) : currentStreamInfo.height;
    var parsedFps = parseFrameRateValue(fps);
    var nextFps = parsedFps > 0 ? parsedFps : currentStreamInfo.fps;

    if (nextWidth === currentStreamInfo.width &&
        nextHeight === currentStreamInfo.height &&
        nextFps === currentStreamInfo.fps) {
      return;
    }

    currentStreamInfo = {
      width: nextWidth,
      height: nextHeight,
      fps: nextFps
    };
    hooks.onStreamInfoChanged(getStreamInfo());
  }

  function updateHtml5StreamDimensions() {
    var w = html5Video.videoWidth || 0;
    var h = html5Video.videoHeight || 0;
    if (w > 0 && h > 0) {
      updateStreamInfo(w, h, 0);
    }
  }

  function nudgeHtml5BufferGap() {
    var buffered;
    var t;
    var i;
    var start;

    try {
      buffered = html5Video.buffered;
      t = html5Video.currentTime || 0;
      if (!buffered || !buffered.length) {
        return false;
      }
      for (i = 0; i < buffered.length; i += 1) {
        start = buffered.start(i);
        if (start > t && (start - t) <= 5.0) {
          html5Video.currentTime = start + 0.1;
          try {
            html5Video.play();
          } catch (playErr) {
            // Play promise rejections are harmless during gap jumps.
          }
          log("Jumped MSE buffer gap to " + (start + 0.1).toFixed(1) + "s");
          return true;
        }
      }
    } catch (error) {
      // Ignore buffered-range inspection errors on older engines.
    }
    return false;
  }

  function schedulePlaybackRecovery(reason, requestId, resumeAtTime) {
    var delays = [1500, 3000, 5000, 8000, 10000];
    var delayMs;
    var ctx = activeRecoveryContext;

    if (requestId !== playbackRequestId || userPaused || !ctx) {
      return;
    }
    if (recoveryTimer) {
      return;
    }
    if (recoveryAttempts >= delays.length) {
      log("Stream recovery limit reached (" + reason + ")");
      setPlaybackUi(false);
      return;
    }

    delayMs = delays[recoveryAttempts];
    recoveryAttempts += 1;
    pendingResumeTime = (typeof resumeAtTime === "number" && isFinite(resumeAtTime) && resumeAtTime > 5)
      ? Math.max(0, resumeAtTime - 2)
      : 0;
    log("Recovering stream (" + reason + "), attempt " + recoveryAttempts);

    recoveryTimer = window.setTimeout(function () {
      recoveryTimer = null;
      if (requestId !== playbackRequestId || userPaused || !activeRecoveryContext) {
        return;
      }
      if (activeRecoveryContext.kind === "channel") {
        startChannelPlayback(activeRecoveryContext.channelKey, true);
      } else if (activeRecoveryContext.kind === "cast") {
        startCastPlayback(activeRecoveryContext.item, true);
      }
    }, delayMs);
  }

  function startPlaybackWatchdog(kind, requestId) {
    clearPlaybackWatchdog();
    watchdogState = {
      kind: kind,
      requestId: requestId,
      hasStarted: false,
      startupTicks: 0,
      lastTime: -1,
      stallTicks: 0,
      healthyTicks: 0,
      bufferingSince: 0
    };

    playbackWatchdogTimer = window.setInterval(function () {
      var st = watchdogState;
      var t;
      var dur;
      var isVod;
      var avState;
      var now;

      if (!st || st.requestId !== playbackRequestId) {
        clearPlaybackWatchdog();
        return;
      }
      if (userPaused) {
        st.stallTicks = 0;
        st.bufferingSince = 0;
        return;
      }

      if (st.kind === "html5") {
        if (html5Video.ended) {
          clearPlaybackWatchdog();
          return;
        }
        if (html5Video.paused && html5Video.readyState >= 2) {
          try {
            html5Video.play();
          } catch (playErr) {
            // Ignore autoplay promise rejection during stall nudge.
          }
        }
        updateHtml5StreamDimensions();
        t = html5Video.currentTime || 0;
        dur = html5Video.duration;
        isVod = isFinite(dur) && dur > 60;

        if (t > 0.1 || html5Video.readyState >= 3) {
          st.hasStarted = true;
        }

        if (st.lastTime >= 0 && Math.abs(t - st.lastTime) >= 0.05) {
          st.hasStarted = true;
          st.lastTime = t;
          st.stallTicks = 0;
          st.healthyTicks += 1;
          if (st.healthyTicks >= 15) {
            recoveryAttempts = 0;
          }
          return;
        }

        if (!st.hasStarted) {
          st.lastTime = t;
          st.startupTicks += 1;
          if (st.startupTicks >= 6) {
            clearPlaybackWatchdog();
            schedulePlaybackRecovery("startup timed out", st.requestId, 0);
          }
          return;
        }

        if (st.lastTime < 0) {
          st.lastTime = t;
          return;
        }

        st.stallTicks += 1;
        st.healthyTicks = 0;

        if (st.stallTicks === 2) {
          log("Playback stalled (6s), nudging");
          if (!nudgeHtml5BufferGap()) {
            if (hlsPlayer) {
              try {
                hlsPlayer.startLoad();
              } catch (hlsErr) {}
            } else if (dashPlayer && t > 0) {
              try {
                html5Video.currentTime = t + 0.25;
              } catch (dashErr) {}
            }
            try {
              html5Video.play();
            } catch (err2) {}
          }
          return;
        }

        if (st.stallTicks === 3 && hlsPlayer) {
          log("Playback still stalled (9s), recovering HLS media");
          try {
            hlsPlayer.recoverMediaError();
            html5Video.play();
          } catch (err3) {}
          return;
        }

        if (st.stallTicks >= 4) {
          clearPlaybackWatchdog();
          schedulePlaybackRecovery("video stalled", st.requestId, isVod ? t : 0);
        }
        return;
      }

      if (st.kind === "avplay") {
        if (!avplayStarted) {
          return;
        }
        avState = getAvplayState();
        if (avState === "PAUSED") {
          st.stallTicks = 0;
          st.bufferingSince = 0;
          return;
        }
        now = Date.now();
        if (st.bufferingSince && (now - st.bufferingSince) >= 15000) {
          clearPlaybackWatchdog();
          schedulePlaybackRecovery("AVPlay buffering stuck", st.requestId, 0);
          return;
        }
        try {
          t = webapis.avplay.getCurrentTime();
        } catch (timeErr) {
          return;
        }
        if (typeof t === "number" && t > 0) {
          if (st.lastTime >= 0 && Math.abs(t - st.lastTime) >= 50) {
            st.lastTime = t;
            st.stallTicks = 0;
            st.healthyTicks += 1;
            if (st.healthyTicks >= 15) {
              recoveryAttempts = 0;
            }
            return;
          }
          if (st.lastTime < 0) {
            st.lastTime = t;
            return;
          }
          st.stallTicks += 1;
          st.healthyTicks = 0;
          if (st.stallTicks >= 5) {
            clearPlaybackWatchdog();
            schedulePlaybackRecovery("AVPlay stalled", st.requestId, 0);
          }
        }
      }
    }, 3000);
  }

  function logHtml5VideoInfo(reason) {
    var width = html5Video.videoWidth || 0;
    var height = html5Video.videoHeight || 0;

    if (width && height) {
      log("HTML5 video " + reason + ": " + width + "x" + height);
    }
  }

  function getAvplayState() {
    if (!hasAvplay()) {
      return "";
    }

    try {
      return webapis.avplay.getState();
    } catch (error) {
      return "";
    }
  }

  function isActiveAvplayState(state) {
    return !!(state && state !== "NONE" && state !== "IDLE");
  }

  function closeAvplay() {
    var state = getAvplayState();

    clearAvplayStartWatchdog();
    clearAvplayInfoTimers();

    if (!hasAvplay()) {
      return;
    }

    try {
      if (isActiveAvplayState(state)) {
        logCurrentAvplayStreamInfo("before stop", true);
        webapis.avplay.stop();
      }
    } catch (error) {
      // Some firmware throws when stop is called before prepare.
    }

    try {
      webapis.avplay.close();
    } catch (error) {
      // Close is best-effort during error cleanup.
    }

    avplayStarted = false;
    avplayLastInfoSignature = "";
    avplayLastBitrate = "";
    avplayMasterVariants = [];
    avplayMatchedVariant = false;
  }

  function stopPlayback() {
    var hadManagedHtml5 = !!(hlsPlayer || dashPlayer);
    var hadAvplay = isActiveAvplayState(getAvplayState());

    playbackRequestId += 1;
    userPaused = false;
    activeRecoveryContext = null;
    currentCastItem = null;
    clearPlaybackWatchdog();
    resetRecoveryState();
    resetStreamInfo();
    if (youtubeResolverCleanup) {
      youtubeResolverCleanup();
    }
    setPlaybackUi(false);
    destroyHlsPlayer();
    destroyDashPlayer();
    closeAvplay();
    closeExternalFramePlayer();
    if (!hadManagedHtml5 && !hadAvplay) {
      logHtml5VideoInfo("before stop");
    }
    html5Video.oncanplay = null;
    html5Video.onloadedmetadata = null;
    html5Video.onresize = null;
    html5Video.onplaying = null;
    html5Video.onwaiting = null;
    html5Video.onerror = null;
    html5Video.pause();
    html5Video.removeAttribute("src");
    html5Video.load();
    html5Video.style.display = "none";
    log("Stopped");
  }

  function togglePause() {
    if (externalFrameActive) {
      try {
        externalFramePlayer.focus();
      } catch (error) {
        // Focus is only a convenience for TV remotes.
      }
      return;
    }

    if (hasAvplay() && !hlsPlayer && !dashPlayer) {
      try {
        var state = webapis.avplay.getState();
        if (state === "PLAYING") {
          userPaused = true;
          webapis.avplay.pause();
          log("Paused");
          return;
        }
        if (state === "PAUSED") {
          userPaused = false;
          webapis.avplay.play();
          log("Resumed");
          return;
        }
      } catch (error) {
        log("Pause failed: " + error.message);
      }
    }

    if (html5Video.style.display === "block" || hlsPlayer || dashPlayer) {
      if (html5Video.paused) {
        userPaused = false;
        html5Video.play();
        log("Resumed");
      } else {
        userPaused = true;
        html5Video.pause();
        log("Paused");
      }
    }
  }

  function setAvplayListeners(requestId) {
    function isStale() {
      return requestId !== playbackRequestId;
    }

    webapis.avplay.setListener({
      onbufferingstart: function () {
        if (isStale()) {
          return;
        }
        if (watchdogState && watchdogState.kind === "avplay") {
          watchdogState.bufferingSince = Date.now();
        }
        log("Buffering started");
      },
      onbufferingprogress: function (percent) {
        if (isStale()) {
          return;
        }
      },
      onbufferingcomplete: function () {
        if (isStale()) {
          return;
        }
        if (watchdogState && watchdogState.kind === "avplay") {
          watchdogState.bufferingSince = 0;
        }
        setPlaybackUi(true);
        log("Buffering complete");
        scheduleAvplayInfoProbe("after buffering", 1500);
        scheduleAvplayInfoProbe("settled", 10000);
      },
      oncurrentplaytime: function () {},
      onevent: function (eventType, eventData) {
        var bitrateMatch;

        if (isStale()) {
          return;
        }
        log("Event: " + eventType + " " + (eventData || ""));
        if (eventType === "PLAYER_MSG_BITRATE_CHANGE") {
          bitrateMatch = /BITRATE[:=]([0-9]+)/i.exec(eventData || "");
          if (bitrateMatch && bitrateMatch[1]) {
            avplayLastBitrate = bitrateMatch[1];
            applyAvplayMasterInfo(avplayLastBitrate);
          }
          startAvplayPlayback("bitrate", requestId);
        }
      },
      onstreamcompleted: function () {
        if (isStale()) {
          return;
        }
        clearPlaybackWatchdog();
        setPlaybackUi(false);
        log("Stream completed");
      },
      onerror: function (eventType) {
        if (isStale()) {
          return;
        }
        log("AVPlay error: " + eventType);
        clearPlaybackWatchdog();
        if (avplayStarted && activeRecoveryContext) {
          schedulePlaybackRecovery("AVPlay " + eventType, requestId, 0);
          return;
        }
        setPlaybackUi(false);
      },
      ondrmevent: function (drmEvent, drmData) {
        if (isStale()) {
          return;
        }
        log("DRM event: " + drmEvent + " " + (drmData || ""));
      }
    });
  }

  function applyAvplayDisplay() {
    try {
      webapis.avplay.setDisplayRect(0, 0, 1920, 1080);
    } catch (error) {
      log("Display rect failed: " + error.message);
    }

    try {
      webapis.avplay.setDisplayMethod("PLAYER_DISPLAY_MODE_FULL_SCREEN");
    } catch (error) {
      // Some TV firmwares do not expose setDisplayMethod for web apps.
    }
  }

  function applyAvplayAdaptivePreference(channel) {
    var adaptiveInfo = (channel && channel.avplayAdaptiveInfo) || "STARTBITRATE=HIGHEST";

    try {
      webapis.avplay.setStreamingProperty("ADAPTIVE_INFO", adaptiveInfo);
      if (channel && channel.avplayAdaptiveInfo) {
        log("AVPlay adaptive info: " + adaptiveInfo);
      } else {
        log("AVPlay adaptive start: highest");
      }
    } catch (error) {
      log("Adaptive quality hint failed: " + error.message);
    }
  }

  function scheduleAvplayInfoProbe(reason, delay) {
    avplayInfoLogTimers.push(window.setTimeout(function () {
      logCurrentAvplayStreamInfo(reason);
    }, delay));
  }

  function matchExtraInfoValue(text, key) {
    var match = new RegExp("\"?" + key + "\"?\\s*[:=]\\s*\"?([0-9]+(?:\\.[0-9]+)?(?:\\s*\\/\\s*[0-9]+)?)", "i").exec(text || "");
    return match ? match[1] : "";
  }

  function matchExtraInfoNumber(text, key) {
    var match = new RegExp("\"?" + key + "\"?\\s*[:=]\\s*\"?([0-9]+)", "i").exec(text || "");
    return match ? match[1] : "";
  }

  function usableInfoNumber(value) {
    return value && value !== "0" ? value : "";
  }

  function logCurrentAvplayStreamInfo(reason, force) {
    var streams;
    var video;
    var extra;
    var width;
    var height;
    var fpsRaw;
    var fpsNum;
    var bitrate;
    var bitrateLabel;
    var signature;
    var i;
    var type;

    if (!hasAvplay()) {
      return;
    }

    try {
      streams = webapis.avplay.getCurrentStreamInfo();
      for (i = 0; streams && i < streams.length; i += 1) {
        type = String(streams[i].type || streams[i].streamType || streams[i].tracktype || streams[i].trackType || "").toUpperCase();
        extra = streams[i].extra_info || streams[i].extraInfo || "";
        if (type === "VIDEO" || String(extra).indexOf("Width") > -1 || String(extra).indexOf("width") > -1) {
          video = streams[i];
          break;
        }
      }

      if (!video) {
        return;
      }

      extra = String(video.extra_info || video.extraInfo || "");
      width = usableInfoNumber(matchExtraInfoNumber(extra, "Width") || matchExtraInfoNumber(extra, "width"));
      height = usableInfoNumber(matchExtraInfoNumber(extra, "Height") || matchExtraInfoNumber(extra, "height"));
      fpsRaw = matchExtraInfoValue(extra, "Fps") || matchExtraInfoValue(extra, "fps") ||
        matchExtraInfoValue(extra, "Frame_rate") || matchExtraInfoValue(extra, "frame_rate") ||
        matchExtraInfoValue(extra, "framerate") || matchExtraInfoValue(extra, "FrameRate");
      fpsNum = parseFrameRateValue(fpsRaw);
      bitrate = usableInfoNumber(matchExtraInfoNumber(extra, "Bit_rate") || matchExtraInfoNumber(extra, "bit_rate") || matchExtraInfoNumber(extra, "bitrate"));
      bitrateLabel = bitrate ? "stream-info bitrate " : "event bitrate ";
      bitrate = bitrate || avplayLastBitrate;
      if (avplayMasterVariants.length > 1) {
        if (applyAvplayMasterInfo(bitrate)) {
          if (fpsNum > 0 && !currentStreamInfo.fps) {
            updateStreamInfo(0, 0, fpsNum);
          }
        } else if (!avplayMatchedVariant && width && height) {
          updateStreamInfo(parseInt(width, 10), parseInt(height, 10), fpsNum);
        }
      } else if (width && height) {
        updateStreamInfo(parseInt(width, 10), parseInt(height, 10), fpsNum);
      } else if (fpsNum > 0) {
        updateStreamInfo(0, 0, fpsNum);
      }
      if (width || height || bitrate) {
        signature = [width, height, fpsNum || "", bitrate].join("|");
        if (!force && signature === avplayLastInfoSignature) {
          return;
        }
        avplayLastInfoSignature = signature;
        log(
          "AVPlay info " + reason + ": " +
            (width && height ? width + "x" + height : "resolution ?") +
            (fpsNum ? " " + fpsNum + "fps" : "") +
            (bitrate ? ", " + bitrateLabel + bitrate : "")
        );
        avplayInfoLogged = true;
      }
    } catch (error) {
      if (!avplayInfoLogged) {
        avplayInfoLogged = true;
        log("AVPlay stream info unavailable");
      }
    }
  }

  function startAvplayPlayback(reason, requestId) {
    var state;

    if (!hasAvplay() || avplayStarted || (typeof requestId === "number" && requestId !== playbackRequestId)) {
      return false;
    }

    try {
      state = webapis.avplay.getState();
      if (state === "PLAYING") {
        avplayStarted = true;
        clearAvplayStartWatchdog();
        setPlaybackUi(true);
        log("AVPlay already playing");
        scheduleAvplayInfoProbe("after start", 5000);
        scheduleAvplayInfoProbe("settled", 15000);
        return true;
      }

      if (state !== "READY" && state !== "PAUSED") {
        return false;
      }

      applyAvplayDisplay();
      webapis.avplay.play();
      avplayStarted = true;
      clearAvplayStartWatchdog();
      setPlaybackUi(true);
      log("AVPlay started: " + reason);
      startPlaybackWatchdog("avplay", typeof requestId === "number" ? requestId : playbackRequestId);
      scheduleAvplayInfoProbe("early", 1200);
      scheduleAvplayInfoProbe("after start", 5000);
      scheduleAvplayInfoProbe("settled", 15000);
      return true;
    } catch (error) {
      log("Start failed: " + error.message);
      return false;
    }
  }

  function scheduleAvplayStartWatchdog(requestId) {
    var attempts = 0;

    function tick() {
      var state = "";

      if (avplayStarted || requestId !== playbackRequestId) {
        avplayStartTimer = null;
        return;
      }

      if (startAvplayPlayback("watchdog", requestId)) {
        avplayStartTimer = null;
        return;
      }

      attempts += 1;
      try {
        state = webapis.avplay.getState();
      } catch (error) {
        state = "unknown";
      }

      if (state === "PLAYING") {
        avplayStarted = true;
        setPlaybackUi(true);
        avplayStartTimer = null;
        scheduleAvplayInfoProbe("after start", 5000);
        scheduleAvplayInfoProbe("settled", 15000);
        return;
      }

      if (attempts === 2 || attempts === 5 || attempts === 9) {
        log("Waiting for AVPlay: " + state);
      }

      if (attempts < 12) {
        avplayStartTimer = window.setTimeout(tick, 1000);
      } else {
        avplayStartTimer = null;
        log("AVPlay did not reach READY/PLAYING");
        if (activeRecoveryContext && (activeRecoveryContext.kind === "cast" || recoveryAttempts > 0)) {
          schedulePlaybackRecovery("AVPlay start timeout", requestId, 0);
        }
      }
    }

    clearAvplayStartWatchdog();

    avplayStartTimer = window.setTimeout(tick, 1000);
  }

  function playWithAvplay(url, label, channel) {
    var requestId = playbackRequestId;

    closeAvplay();
    destroyHlsPlayer();
    destroyDashPlayer();
    closeExternalFramePlayer();
    html5Video.oncanplay = null;
    html5Video.onplaying = null;
    html5Video.onwaiting = null;
    html5Video.onerror = null;
    html5Video.pause();
    html5Video.removeAttribute("src");
    html5Video.load();
    html5Video.style.display = "none";
    log("AVPlay open");
    avplayInfoLogged = false;
    avplayLastInfoSignature = "";
    avplayLastBitrate = "";
    avplayMasterVariants = [];
    avplayMatchedVariant = false;
    loadAvplayMasterManifest(url, requestId);

    try {
      webapis.avplay.open(url);
      if (channel && channel.customHeaders) {
        try {
          webapis.avplay.setStreamingProperty("CUSTOM_HEADER", channel.customHeaders);
        } catch (headerError) {
          log("Custom header hint skipped: " + headerError.message);
        }
      }
      applyAvplayAdaptivePreference(channel);
      setAvplayListeners(requestId);
      applyAvplayDisplay();
      webapis.avplay.prepareAsync(
        function () {
          if (requestId !== playbackRequestId) {
            return;
          }
          startAvplayPlayback("prepared", requestId);
        },
        function (error) {
          if (requestId !== playbackRequestId) {
            return;
          }
          setPlaybackUi(false);
          log("Prepare failed: " + JSON.stringify(error));
        }
      );
      scheduleAvplayStartWatchdog(requestId);
    } catch (error) {
      if (requestId !== playbackRequestId) {
        return;
      }
      setPlaybackUi(false);
      log("Open failed: " + error.message);
    }
  }

  function playWithHtml5(url, label) {
    var requestId = playbackRequestId;
    var resumeAt = pendingResumeTime;

    pendingResumeTime = 0;
    clearPlaybackWatchdog();
    destroyHlsPlayer();
    destroyDashPlayer();
    closeExternalFramePlayer();
    setPlaybackUi(true);
    html5Video.style.display = "block";
    html5Video.onloadedmetadata = function () {
      if (requestId !== playbackRequestId) {
        return;
      }
      updateHtml5StreamDimensions();
      if (resumeAt > 0 && isFinite(html5Video.duration) && html5Video.duration > resumeAt + 5) {
        try {
          html5Video.currentTime = resumeAt;
        } catch (seekErr) {}
      }
    };
    html5Video.onresize = function () {
      if (requestId === playbackRequestId) {
        updateHtml5StreamDimensions();
      }
    };
    html5Video.onerror = function () {
      var error = html5Video.error;
      if (requestId !== playbackRequestId) {
        return;
      }
      log("HTML5 media error: " + (error ? error.code : "unknown"));
      schedulePlaybackRecovery("HTML5 media error", requestId, html5Video.currentTime || 0);
    };
    html5Video.src = url;
    startPlaybackWatchdog("html5", requestId);
    html5Video.play()
      .then(function () {
        if (requestId !== playbackRequestId) {
          return;
        }
        log("HTML5 video started");
      })
      .catch(function (error) {
        if (requestId !== playbackRequestId) {
          return;
        }
        setPlaybackUi(false);
        log("HTML5 failed: " + error.message);
      });
  }

  function playWithExternalFrame(url, label) {
    var frame;

    closeAvplay();
    destroyHlsPlayer();
    destroyDashPlayer();
    html5Video.pause();
    html5Video.removeAttribute("src");
    html5Video.load();
    html5Video.style.display = "none";

    frame = ensureExternalFramePlayer();
    if (!frame) {
      setPlaybackUi(false);
      log("Browser player unavailable");
      return;
    }

    externalFrameActive = true;
    frame.onload = function () {
      if (!externalFrameActive) {
        return;
      }
      log("Browser player page loaded");
      try {
        frame.focus();
      } catch (error) {
        // Focus is only a convenience for TV remotes.
      }
    };
    frame.onerror = function () {
      if (!externalFrameActive) {
        return;
      }
      log("Browser player page failed");
    };
    setPlaybackUi(true);
    log("Browser player open");
    frame.style.display = "block";
    frame.src = url;
    try {
      frame.focus();
    } catch (error) {
      // Focus is only a convenience for TV remotes.
    }
  }

  function playWithHlsJs(url, label, isCast) {
    var requestId = playbackRequestId;
    var resumeAt = pendingResumeTime;
    var Events;
    var player;
    var hlsNetworkErrors = 0;
    var hlsMediaErrors = 0;
    var mediaLog = {
      canplay: false,
      playing: false,
      level: false,
      fragment: false,
      parsed: false,
      codecs: false,
      appending: false,
      buffer: false,
      audio: false
    };

    pendingResumeTime = 0;

    function logHlsOnce(key, message) {
      if (mediaLog[key]) {
        return;
      }
      mediaLog[key] = true;
      log(message);
    }

    clearPlaybackWatchdog();
    closeAvplay();
    destroyHlsPlayer();
    destroyDashPlayer();
    closeExternalFramePlayer();
    html5Video.oncanplay = null;
    html5Video.onloadedmetadata = null;
    html5Video.onresize = null;
    html5Video.onplaying = null;
    html5Video.onwaiting = null;
    html5Video.onerror = null;
    html5Video.pause();
    html5Video.removeAttribute("src");
    html5Video.load();
    html5Video.autoplay = true;
    html5Video.style.display = "block";
    setPlaybackUi(true);

    if (!window.Hls || !window.Hls.isSupported || !window.Hls.isSupported()) {
      log("HLS.js unavailable, trying browser video");
      playWithHtml5(url, label);
      return;
    }

    html5Video.oncanplay = function () {
      updateHtml5StreamDimensions();
      if (!mediaLog.canplay) {
        mediaLog.canplay = true;
        log("HTML5 can play");
      }
    };
    html5Video.onloadedmetadata = function () {
      updateHtml5StreamDimensions();
    };
    html5Video.onresize = function () {
      updateHtml5StreamDimensions();
    };
    html5Video.onplaying = function () {
      updateHtml5StreamDimensions();
      if (!mediaLog.playing) {
        mediaLog.playing = true;
        log("HTML5 playing");
      }
    };
    html5Video.onwaiting = function () {
      log("HTML5 waiting");
    };
    html5Video.onerror = function () {
      var error = html5Video.error;
      log("HTML5 media error: " + (error ? error.code : "unknown"));
    };

    Events = window.Hls.Events;
    log("HLS.js open");
    player = new window.Hls({
      enableWorker: false,
      enableSoftwareAES: true,
      startLevel: -1,
      capLevelToPlayerSize: true,
      lowLatencyMode: false,
      renderTextTracksNatively: false,
      enableCEA708Captions: false,
      liveSyncDurationCount: 3,
      liveMaxLatencyDurationCount: 10,
      maxBufferLength: 30,
      maxMaxBufferLength: 60,
      maxBufferHole: 0.8,
      nudgeOffset: 0.25,
      nudgeMaxRetry: 8,
      manifestLoadingTimeOut: 15000,
      manifestLoadingMaxRetry: 6,
      manifestLoadingRetryDelay: 1000,
      levelLoadingTimeOut: 15000,
      levelLoadingMaxRetry: 6,
      levelLoadingRetryDelay: 1000,
      fragLoadingTimeOut: 20000,
      fragLoadingMaxRetry: 8,
      fragLoadingRetryDelay: 1000
    });
    hlsPlayer = player;
    startPlaybackWatchdog("html5", requestId);

    player.on(Events.MEDIA_ATTACHED, function () {
      if (hlsPlayer !== player) {
        return;
      }
      log("HLS.js media attached");
      player.loadSource(url);
      player.startLoad(resumeAt > 0 ? resumeAt : -1);
    });

    player.on(Events.MANIFEST_LOADED, function () {
      if (hlsPlayer === player) {
        log("HLS.js manifest loaded");
      }
    });

    player.on(Events.MANIFEST_PARSED, function (event, data) {
      var levels = data && data.levels ? data.levels : [];
      var levelCount = levels.length || "?";
      var audioTracks = data && data.audioTracks ? data.audioTracks.length : "?";
      var bestLevel = levels.length ? levels.length - 1 : -1;
      var best = bestLevel > -1 ? levels[bestLevel] : null;
      if (hlsPlayer !== player) {
        return;
      }
      log("HLS.js manifest parsed: " + levelCount + " levels, audio=" + audioTracks);
      try {
        if (bestLevel > -1) {
          if (isCast) {
            player.startLevel = bestLevel;
            player.nextLoadLevel = bestLevel;
            log("HLS.js ABR start level: " + bestLevel + " " + (best && best.height ? best.height + "p" : ""));
          } else {
            player.currentLevel = bestLevel;
            player.nextLevel = bestLevel;
            log("HLS.js level forced: " + bestLevel + " " + (best && best.height ? best.height + "p" : ""));
          }
        }
      } catch (error) {
        log("HLS.js level set failed: " + error.message);
      }
      if (resumeAt > 0) {
        try {
          html5Video.currentTime = resumeAt;
        } catch (seekErr) {}
      }
      html5Video.play()
        .then(function () {
          if (hlsPlayer !== player) {
            return;
          }
          log("HLS.js video started");
        })
        .catch(function (error) {
          if (hlsPlayer !== player) {
            return;
          }
          log("HLS.js play failed: " + error.message);
        });
    });

    player.on(Events.AUDIO_TRACKS_UPDATED, function (event, data) {
      if (hlsPlayer !== player) {
        return;
      }
      logHlsOnce("audio", "HLS.js audio tracks: " + (data && data.audioTracks ? data.audioTracks.length : "?"));
      try {
        player.audioTrack = 0;
      } catch (error) {
        log("HLS.js audio set failed: " + error.message);
      }
    });

    player.on(Events.AUDIO_TRACK_LOADED, function () {
      if (hlsPlayer === player) {
        log("HLS.js audio loaded");
      }
    });

    player.on(Events.LEVEL_LOADED, function (event, data) {
      var levelIndex = data && typeof data.level === "number" ? data.level : -1;
      var levelInfo = levelIndex > -1 && player.levels ? player.levels[levelIndex] : null;
      var levelLabel = levelIndex > -1 ? String(levelIndex) : "?";
      var levelFps = levelInfo && ((levelInfo.attrs && levelInfo.attrs["FRAME-RATE"]) || levelInfo.frameRate || 0);

      if (hlsPlayer === player) {
        if (levelInfo && (levelInfo.width || levelInfo.height || levelFps)) {
          updateStreamInfo(levelInfo.width || 0, levelInfo.height || 0, levelFps);
        }
        logHlsOnce("level", "HLS.js level loaded: " + levelLabel + (levelInfo && levelInfo.height ? " " + levelInfo.height + "p" : ""));
      }
    });

    if (Events.LEVEL_SWITCHED) {
      player.on(Events.LEVEL_SWITCHED, function (event, data) {
        var idx = data && typeof data.level === "number" ? data.level : -1;
        var info = idx > -1 && player.levels ? player.levels[idx] : null;
        var fps = info && ((info.attrs && info.attrs["FRAME-RATE"]) || info.frameRate || 0);
        if (hlsPlayer === player && info) {
          updateStreamInfo(info.width || 0, info.height || 0, fps);
        }
      });
    }

    player.on(Events.FRAG_LOADED, function () {
      if (hlsPlayer === player) {
        logHlsOnce("fragment", "HLS.js fragment loaded");
      }
    });

    player.on(Events.FRAG_PARSED, function () {
      if (hlsPlayer === player) {
        logHlsOnce("parsed", "HLS.js fragment parsed");
      }
    });

    player.on(Events.BUFFER_CODECS, function () {
      if (hlsPlayer === player) {
        logHlsOnce("codecs", "HLS.js buffer codecs");
      }
    });

    player.on(Events.BUFFER_APPENDING, function () {
      if (hlsPlayer === player) {
        logHlsOnce("appending", "HLS.js buffer appending");
      }
    });

    player.on(Events.BUFFER_APPENDED, function () {
      if (hlsPlayer === player) {
        hlsNetworkErrors = 0;
        hlsMediaErrors = 0;
        logHlsOnce("buffer", "HLS.js buffer appended");
      }
    });

    player.on(Events.ERROR, function (event, data) {
      var type = data && data.type ? data.type : "hls";
      var details = data && data.details ? data.details : "error";
      var isVod;
      var currentPos;

      if (hlsPlayer !== player) {
        return;
      }
      log("HLS.js " + type + ": " + details + (data && data.fatal ? " fatal" : ""));
      if (!data || !data.fatal) {
        return;
      }

      if (data.type === window.Hls.ErrorTypes.NETWORK_ERROR && hlsNetworkErrors < 3) {
        hlsNetworkErrors += 1;
        log("HLS.js retrying network (" + hlsNetworkErrors + "/3)");
        if (hlsNetworkRetryTimer) {
          window.clearTimeout(hlsNetworkRetryTimer);
        }
        hlsNetworkRetryTimer = window.setTimeout(function () {
          hlsNetworkRetryTimer = null;
          if (hlsPlayer !== player || requestId !== playbackRequestId) {
            return;
          }
          try {
            player.startLoad();
          } catch (error) {
            log("HLS.js startLoad failed: " + error.message);
          }
        }, 1000 * hlsNetworkErrors);
        return;
      }

      if (data.type === window.Hls.ErrorTypes.MEDIA_ERROR && hlsMediaErrors < 2) {
        hlsMediaErrors += 1;
        try {
          if (hlsMediaErrors === 2 && player.swapAudioCodec) {
            log("HLS.js swapping audio codec and recovering");
            player.swapAudioCodec();
          } else {
            log("HLS.js recovering media error");
          }
          player.recoverMediaError();
          return;
        } catch (error) {
          log("HLS.js recovery failed: " + error.message);
        }
      }

      currentPos = html5Video.currentTime || 0;
      isVod = isFinite(html5Video.duration) && html5Video.duration > 60;
      clearPlaybackWatchdog();
      destroyHlsPlayer();
      if (activeRecoveryContext) {
        schedulePlaybackRecovery("HLS.js " + details, requestId, isVod ? currentPos : 0);
        return;
      }
      setPlaybackUi(false);
    });

    player.attachMedia(html5Video);
  }

  function playWithDashJs(url, label) {
    var requestId = playbackRequestId;
    var player;
    var events = {
      ERROR: "error",
      PLAYBACK_STARTED: "playbackStarted",
      PLAYBACK_WAITING: "playbackWaiting",
      STREAM_INITIALIZED: "streamInitialized",
      MANIFEST_LOADED: "manifestLoaded",
      QUALITY_CHANGE_RENDERED: "qualityChangeRendered"
    };
    var lastQualityIndex = -1;
    var dashFpsInfo = { byHeight: {}, fallback: 0 };
    var mediaLog = {
      playing: false,
      manifest: false,
      initialized: false,
      waiting: false
    };

    function logDashOnce(key, message) {
      if (mediaLog[key]) {
        return;
      }
      mediaLog[key] = true;
      log(message);
    }

    function describeDashQuality(info) {
      var parts = [];

      if (!info) {
        return "";
      }
      if (info.height) {
        parts.push(info.height + "p");
      }
      if (info.bitrate) {
        parts.push(Math.round(info.bitrate / 1000) + " kbps");
      }
      return parts.length ? " " + parts.join(" ") : "";
    }

    function bindDashEvent(eventName, handler) {
      try {
        player.on(eventName, handler);
      } catch (error) {
        // Older dash.js/Tizen combinations can omit some event names.
      }
    }

    clearPlaybackWatchdog();
    closeAvplay();
    destroyHlsPlayer();
    destroyDashPlayer();
    closeExternalFramePlayer();
    html5Video.oncanplay = null;
    html5Video.onloadedmetadata = null;
    html5Video.onresize = null;
    html5Video.onplaying = null;
    html5Video.onwaiting = null;
    html5Video.onerror = null;
    html5Video.pause();
    html5Video.removeAttribute("src");
    html5Video.load();
    html5Video.autoplay = true;
    html5Video.style.display = "block";
    setPlaybackUi(true);

    if (!window.dashjs || !window.dashjs.MediaPlayer) {
      setPlaybackUi(false);
      log("DASH.js unavailable");
      return;
    }

    try {
      player = window.dashjs.MediaPlayer().create();
      dashPlayer = player;
    } catch (error) {
      setPlaybackUi(false);
      log("DASH.js create failed: " + error.message);
      return;
    }

    try {
      player.updateSettings({
        streaming: {
          abr: {
            autoSwitchBitrate: {
              audio: true,
              video: true
            },
            initialBitrate: {
              video: 10000
            }
          },
          buffer: {
            stableBufferTime: 16,
            bufferTimeAtTopQuality: 24
          },
          retryAttempts: {
            MPD: 4,
            MediaSegment: 6,
            InitializationSegment: 4
          },
          retryIntervals: {
            MPD: 1000,
            MediaSegment: 1000,
            InitializationSegment: 1000
          }
        },
        debug: {
          logLevel: 0
        }
      });
    } catch (error) {
      log("DASH.js settings skipped: " + error.message);
    }

    html5Video.onplaying = function () {
      if (dashPlayer === player) {
        updateHtml5StreamDimensions();
        logDashOnce("playing", "DASH.js HTML5 playing");
      }
    };
    html5Video.onloadedmetadata = function () {
      if (dashPlayer === player) {
        updateHtml5StreamDimensions();
      }
    };
    html5Video.onresize = function () {
      if (dashPlayer === player) {
        updateHtml5StreamDimensions();
      }
    };
    html5Video.onwaiting = function () {
      if (dashPlayer === player) {
        logDashOnce("waiting", "DASH.js HTML5 waiting");
      }
    };
    html5Video.onerror = function () {
      var error = html5Video.error;
      if (dashPlayer === player) {
        log("DASH.js media error: " + (error ? error.code : "unknown"));
      }
    };

    bindDashEvent(events.MANIFEST_LOADED, function (event) {
      if (dashPlayer === player) {
        dashFpsInfo = extractDashVideoFps(event && event.data);
        if (dashFpsInfo.fallback) {
          updateStreamInfo(0, 0, dashFpsInfo.fallback);
        }
        logDashOnce("manifest", "DASH.js manifest loaded");
      }
    });

    bindDashEvent(events.STREAM_INITIALIZED, function () {
      var levels = [];
      var best = null;

      if (dashPlayer !== player) {
        return;
      }
      try {
        levels = player.getBitrateInfoListFor("video") || [];
        best = levels.length ? levels[levels.length - 1] : null;
      } catch (error) {
        log("DASH.js quality list failed: " + error.message);
      }
      logDashOnce("initialized", "DASH.js stream initialized: " + levels.length + " video levels" + describeDashQuality(best));
    });

    bindDashEvent(events.QUALITY_CHANGE_RENDERED, function (event) {
      var qualityIndex = event && typeof event.newQuality === "number" ? event.newQuality : -1;
      var info = null;

      if (dashPlayer !== player || (event && event.mediaType && event.mediaType !== "video")) {
        return;
      }
      if (qualityIndex === lastQualityIndex) {
        return;
      }
      lastQualityIndex = qualityIndex;
      try {
        info = qualityIndex > -1 ? player.getBitrateInfoListFor("video")[qualityIndex] : null;
      } catch (error) {
        info = null;
      }
      if (info && (info.width || info.height)) {
        var repFps = info.frameRate || (info.height && dashFpsInfo.byHeight[String(info.height)]) || dashFpsInfo.fallback || 0;
        updateStreamInfo(info.width || 0, info.height || 0, repFps);
      }
      log("DASH.js quality: " + (qualityIndex > -1 ? qualityIndex : "?") + describeDashQuality(info));
    });

    bindDashEvent(events.PLAYBACK_STARTED, function () {
      if (dashPlayer === player) {
        logDashOnce("playing", "DASH.js playback started");
      }
    });

    bindDashEvent(events.ERROR, function (event) {
      var message = event && event.error ? event.error : "error";

      if (dashPlayer !== player) {
        return;
      }
      log("DASH.js error: " + message);
      clearPlaybackWatchdog();
      schedulePlaybackRecovery("DASH.js " + message, requestId, 0);
    });

    try {
      log("DASH.js open");
      player.initialize(html5Video, url, true);
      startPlaybackWatchdog("html5", requestId);
    } catch (error) {
      setPlaybackUi(false);
      log("DASH.js initialize failed: " + error.message);
      destroyDashPlayer();
    }
  }


  function absoluteStreamUrl(url) {
    if (url.indexOf("//") === 0) {
      return "https:" + url;
    }

    return url;
  }

  function selectPreferredSource(sources, preferHls) {
    var fallback = "";
    var hls = "";
    var dash = "";
    var i;
    var source;

    for (i = 0; i < sources.length; i += 1) {
      source = sources[i];
      if (!source || !source.src) {
        continue;
      }

      fallback = fallback || source.src;

      if ((source.type || "").indexOf("dash") > -1 || source.src.indexOf(".mpd") > -1) {
        dash = dash || source.src;
      } else if ((source.type || "").indexOf("mpegurl") > -1 || source.src.indexOf(".m3u8") > -1) {
        hls = hls || source.src;
      }
    }

    if (preferHls) {
      return hls || dash || fallback;
    }

    return dash || hls || fallback;
  }


  function playbackErrorMessage(message) {
    if (!message) {
      return "Stream unavailable";
    }

    if (message.indexOf("User has not purchased") > -1) {
      return "Not included in this JOJ account";
    }

    return message;
  }


  function ensureTivioAuth(onSuccess, onError) {
    var now = Date.now();
    var credentials = getLoginCredentials();
    var verifyPasswordUrl = "https://www.googleapis.com/identitytoolkit/v3/relyingparty/verifyPassword?key=" + encodeURIComponent(tivioApiKey);
    var verifyCustomTokenUrl = "https://www.googleapis.com/identitytoolkit/v3/relyingparty/verifyCustomToken?key=" + encodeURIComponent(tivioApiKey);
    var customTokenUrl = "https://europe-west3-tivio-production.cloudfunctions.net/getCustomToken";

    if (tivioAuth.idToken && now < tivioAuth.expiresAt) {
      onSuccess(tivioAuth.idToken);
      return;
    }

    if (!credentials.email || !credentials.password) {
      onError(new Error("Missing JOJ login"));
      return;
    }
    log("Signing in to JOJ");

    postJson(
      verifyPasswordUrl,
      {
        email: credentials.email,
        password: credentials.password,
        returnSecureToken: true,
        tenantId: tivioTenantId
      },
      null,
      function (passwordAuth) {
        if (!passwordAuth.idToken) {
          onError(new Error("JOJ sign-in failed"));
          return;
        }

        postJson(
          customTokenUrl,
          {
            data: {
              idToken: passwordAuth.idToken,
              tenantId: tivioTenantId
            }
          },
          null,
          function (customAuth) {
            var customToken = customAuth.result && customAuth.result.customToken;

            if (!customToken) {
              onError(new Error("Tivio token missing"));
              return;
            }

            postJson(
              verifyCustomTokenUrl,
              {
                token: customToken,
                returnSecureToken: true,
                tenantId: tivioTenantId
              },
              null,
              function (finalAuth) {
                var expiresIn = parseInt(finalAuth.expiresIn || "3600", 10);

                if (!finalAuth.idToken) {
                  onError(new Error("Tivio auth failed"));
                  return;
                }

                tivioAuth.idToken = finalAuth.idToken;
                tivioAuth.expiresAt = Date.now() + Math.max(expiresIn - 60, 60) * 1000;
                log("JOJ sign-in ready");
                onSuccess(tivioAuth.idToken);
              },
              onError
            );
          },
          onError
        );
      },
      onError
    );
  }

  function resolveJojSource(channelKey, onSuccess, onError) {
    var channel = channels[channelKey];
    var capabilities;

    if (!channel) {
      onError(new Error("Unknown channel"));
      return;
    }

    capabilities = channel.preferTivioHls ? tivioHlsFirstCapabilities : tivioCapabilities;

    ensureTivioAuth(function (idToken) {
      log("Resolving " + channel.name + " stream");
      if (channel.preferTivioHls) {
        log(channel.name + " source preference: HLS first");
      }

      postJson(
        "https://europe-west3-tivio-production.cloudfunctions.net/getSourceUrl",
        {
          data: {
            id: channel.livestreamId,
            documentType: "tvChannel",
            sourceHistory: [],
            capabilities: capabilities
          }
        },
        {
          Authorization: "Bearer " + idToken
        },
        function (sourceResponse) {
          var result = sourceResponse.result || {};
          var sourceError = errorMessage(sourceResponse);

          if (sourceError) {
            onError(new Error(playbackErrorMessage(sourceError)));
            return;
          }

          if (!result.url) {
            onError(new Error("No stream URL returned"));
            return;
          }

          onSuccess(result.url, channel);
        },
        onError
      );
    }, onError);
  }

  function handleStvrResponse(channel, response, onSuccess, onError) {
    var clip = response.clip || {};
    var streamUrl = selectPreferredSource(clip.sources || [], channel.preferHls);

    if (clip.internet && clip.internet !== "Y") {
      onError(new Error("Not available online right now"));
      return;
    }

    if (!streamUrl) {
      onError(new Error("No stream URL returned"));
      return;
    }

    onSuccess(absoluteStreamUrl(streamUrl), channel);
  }

  function resolveStvrDirectSource(channel, onSuccess, onError) {
    var url = "https://www.stvr.sk/json/live5f.json?c=" + encodeURIComponent(channel.stvrChannelId) + "&_=" + Date.now();

    getJson(url, function (response) {
      handleStvrResponse(channel, response, onSuccess, onError);
    }, onError);
  }

  function buildStvrBridgeScript(channel, requestId) {
    var channelId = JSON.stringify(channel.stvrChannelId);
    var id = JSON.stringify(requestId);
    var preferHls = channel.preferHls ? "true" : "false";

    return [
      "(function(){",
      "function send(payload){payload.type='telka:stvr-source';payload.requestId=" + id + ";parent.postMessage(payload,'*');}",
      "function pick(sources){var fallback='',hls='',dash='',i,source,src,type;for(i=0;i<sources.length;i+=1){source=sources[i]||{};src=source.src||'';type=source.type||'';if(!src){continue;}fallback=fallback||src;if(type.indexOf('dash')>-1||src.indexOf('.mpd')>-1){dash=dash||src;}else if(type.indexOf('mpegurl')>-1||src.indexOf('.m3u8')>-1){hls=hls||src;}}return " + preferHls + "?(hls||dash||fallback):(dash||hls||fallback);}",
      "try{var xhr=new XMLHttpRequest();xhr.open('GET','/json/live5f.json?c='+encodeURIComponent(" + channelId + ")+'&_='+Date.now(),true);xhr.timeout=10000;xhr.onreadystatechange=function(){if(xhr.readyState!==4){return;}if(xhr.status<200||xhr.status>=300){send({ok:false,error:'HTTP '+xhr.status});return;}try{var response=JSON.parse(xhr.responseText||'{}');var clip=response.clip||{};var url=pick(clip.sources||[]);if(clip.internet&&clip.internet!=='Y'){send({ok:false,error:'Not available online right now'});return;}if(!url){send({ok:false,error:'No stream URL returned'});return;}send({ok:true,url:url});}catch(error){send({ok:false,error:error.message||'Invalid server response'});}};xhr.onerror=function(){send({ok:false,error:'Network error'});};xhr.ontimeout=function(){send({ok:false,error:'Request timed out'});};xhr.send();}catch(error){send({ok:false,error:error.message||'Bridge failed'});}",
      "}())"
    ].join("");
  }

  function resolveStvrBridgeSource(channel, onSuccess, onError) {
    var requestId = "stvr-" + Date.now() + "-" + Math.floor(Math.random() * 100000);
    var frame = document.createElement("iframe");
    var finished = false;
    var injected = false;
    var timer;

    function cleanup() {
      window.removeEventListener("message", onMessage, false);
      window.clearTimeout(timer);
      if (frame.parentNode) {
        frame.parentNode.removeChild(frame);
      }
    }

    function finish(error, url) {
      if (finished) {
        return;
      }

      finished = true;
      cleanup();
      if (error) {
        onError(error);
        return;
      }

      onSuccess(absoluteStreamUrl(url), channel);
    }

    function onMessage(event) {
      var data = event.data || {};

      if (!data || data.type !== "telka:stvr-source" || data.requestId !== requestId) {
        return;
      }

      if (data.ok && data.url) {
        finish(null, data.url);
        return;
      }

      finish(new Error(data.error || "STVR bridge failed"));
    }

    function inject() {
      var script;

      if (finished || injected) {
        return;
      }

      injected = true;
      script = buildStvrBridgeScript(channel, requestId);

      try {
        frame.src = "javascript:" + encodeURIComponent(script);
        log("STVR bridge resolver started");
      } catch (error) {
        finish(new Error("STVR bridge blocked"));
      }
    }

    frame.setAttribute("aria-hidden", "true");
    frame.style.position = "absolute";
    frame.style.left = "-10px";
    frame.style.top = "-10px";
    frame.style.width = "1px";
    frame.style.height = "1px";
    frame.style.opacity = "0";
    frame.style.pointerEvents = "none";
    frame.onload = function () {
      window.setTimeout(inject, 500);
    };

    window.addEventListener("message", onMessage, false);
    timer = window.setTimeout(function () {
      finish(new Error("STVR resolver timed out"));
    }, requestTimeoutMs);

    document.body.appendChild(frame);
    frame.src = channel.embedUrl;
  }

  function resolveStvrSource(channel, onSuccess, onError) {
    log("Resolving " + channel.name + " stream");

    resolveStvrDirectSource(channel, onSuccess, function (error) {
      log("STVR direct resolver failed: " + error.message);
      resolveStvrBridgeSource(channel, onSuccess, onError);
    });
  }

  function resolveTa3Source(channel, onSuccess, onError) {
    log("Resolving " + channel.name + " stream");

    getText(channel.ta3SourceUrl + "?_=" + Date.now(), function (sourceJs) {
      var match = /"src"\s*:\s*"([^"]+)"/.exec(sourceJs);

      if (!match || !match[1]) {
        onError(new Error("No stream URL returned"));
        return;
      }

      onSuccess(absoluteStreamUrl(match[1]), channel);
    }, onError);
  }

  function resolveMarkizaSource(channel, onSuccess, onError) {
    var url = "https://media.cms.markiza.sk/embed/" +
      encodeURIComponent(channel.markizaEmbedSlug) + "?_=" + Date.now();
    log("Resolving " + channel.name + " stream");

    getText(url, function (html) {
      var text = String(html || "");
      var match = /"src"\s*:\s*"([^"]+\.m3u8[^"]*)"/.exec(text) ||
        /https?:\\?\/\\?\/[^"'<>\s]+\.m3u8[^"'<>\s]*/.exec(text);
      var streamUrl = match && (match[1] || match[0]) || "";

      streamUrl = streamUrl.replace(/\\\//g, "/");
      if (!streamUrl) {
        onError(new Error("No stream URL returned"));
        return;
      }

      onSuccess(absoluteStreamUrl(streamUrl), channel);
    }, onError);
  }

  function resolveCtSource(channel, onSuccess, onError) {
    var sessionId = "telka-" + Date.now() + "-" + Math.floor(Math.random() * 100000);
    var streamType = channel.ctStreamType || "dash";
    var params = [
      "canPlayDrm=false",
      "streamType=" + encodeURIComponent(streamType),
      "quality=" + encodeURIComponent(channel.ctQuality || "web"),
      "maxQualityCount=5",
      "sessionId=" + encodeURIComponent(sessionId),
      "origin=ct24"
    ].join("&");
    var url = "https://api.ceskatelevize.cz/video/v1/playlist-live/v1/stream-data/channel/" +
      encodeURIComponent(channel.ctEncoder) + "?" + params;
    log("Resolving " + channel.name + " " + streamType.toUpperCase() + " stream");

    getJson(url, function (response) {
      var streamUrls = response.streamUrls || {};

      if (streamUrls.isBlocked) {
        onError(new Error(channel.name + " is not available online right now"));
        return;
      }

      if (!streamUrls.main) {
        onError(new Error("No stream URL returned"));
        return;
      }

      onSuccess(absoluteStreamUrl(streamUrls.main), channel);
    }, onError);
  }

  function resolvePrimaSource(channel, onSuccess, onError) {
    log("Resolving " + channel.name + " stream");

    postJson(
      "https://gateway-api.prod.iprima.cz/json-rpc/",
      {
        id: "prima-player-1",
        jsonrpc: "2.0",
        method: "playout.video.playout",
        params: {
          id: channel.primaPlayId,
          source: "play",
          deviceType: "WEB"
        }
      },
      null,
      function (response) {
        var data = response.result && response.result.data;
        var streamUrl;

        if (response.error) {
          onError(new Error(response.error.message || "Prima source error"));
          return;
        }

        if (!data) {
          onError(new Error("No stream URL returned"));
          return;
        }

        streamUrl = selectPreferredSource(data.sources || [], true);
        if (!streamUrl) {
          onError(new Error("No stream URL returned"));
          return;
        }

        onSuccess(absoluteStreamUrl(streamUrl), channel);
      },
      onError
    );
  }

  function firstStringValue(value) {
    var keys;
    var i;
    var found;

    if (typeof value === "string") {
      return value;
    }

    if (!value || typeof value !== "object") {
      return "";
    }

    keys = Object.keys(value);
    for (i = 0; i < keys.length; i += 1) {
      found = firstStringValue(value[keys[i]]);
      if (found) {
        return found;
      }
    }

    return "";
  }

  function findAbcHlsUrl(video) {
    var streams = video && video.streams || {};
    var m3u8 = streams.m3u8 || {};
    var dmp = streams.dmp || {};
    var streamUrl = "";

    streamUrl = m3u8["16x9"] || firstStringValue(m3u8);
    if (streamUrl && streamUrl.indexOf(".m3u8") > -1) {
      return streamUrl;
    }

    streamUrl = dmp.m3u8 || dmp.playbackUrl || "";
    if (streamUrl && streamUrl.indexOf(".m3u8") > -1) {
      return streamUrl;
    }

    return "";
  }

  function resolveAbcNewsSource(channel, onSuccess, onError) {
    var url = "https://abcnews.com/proxy/distro/getVideo?id=" +
      encodeURIComponent(channel.abcVideoId);
    log("Resolving " + channel.name + " live metadata");

    getJson(url, function (response) {
      var streamUrl = findAbcHlsUrl(response);

      if (!streamUrl && channel.streamUrl) {
        log(channel.name + " metadata missing HLS; using fallback");
        onSuccess(channel.streamUrl, channel);
        return;
      }

      if (!streamUrl) {
        onError(new Error("No stream URL returned"));
        return;
      }

      onSuccess(absoluteStreamUrl(streamUrl), channel);
    }, function (error) {
      if (channel.streamUrl) {
        log(channel.name + " metadata failed: " + error.message + "; using fallback");
        onSuccess(channel.streamUrl, channel);
        return;
      }

      onError(error);
    });
  }

  function finishYoutubeLiveResolution(channel, streamUrl, status, onSuccess, onError) {
    var details = "";

    if (streamUrl) {
      if (status && status.variantResolution) {
        var resParts = String(status.variantResolution).split("x");
        if (resParts.length === 2) {
          updateStreamInfo(parseInt(resParts[0], 10), parseInt(resParts[1], 10), status.variantFrameRate || 0);
        }
        details = ": " + status.variantResolution;
        if (status.variantFrameRate) {
          details += " " + status.variantFrameRate + "fps";
        }
        if (status.variantBandwidth) {
          details += " " + Math.round(status.variantBandwidth / 1000) + " kbps";
        }
      }
      if (status && status.videoId && channel.youtubeLivePageUrl) {
        details += (details ? " " : ": ") + "video " + status.videoId;
      }
      log(channel.name + " YouTube HLS ready" + details);
      onSuccess(streamUrl, channel);
      return;
    }

    onError(new Error(
      status && status.reason ? status.reason : "No YouTube HLS URL returned"
    ));
  }

  function removeYoutubeResolverFrame(frame) {
    if (frame && frame.parentNode) {
      frame.parentNode.removeChild(frame);
    }
    if (!frame || youtubeResolverFrame === frame) {
      youtubeResolverFrame = null;
    }
  }

  function youtubeLiveResolverFrameScript() {
    var config = window.__TELKA_YOUTUBE_LIVE_CONFIG__ || {};
    var timeoutMs = config.timeoutMs || 15000;
    var fallbackVideoId = config.fallbackVideoId || "";
    var liveCandidateLimit = config.liveCandidateLimit || 1;

    function reply(data) {
      data.type = "telka-youtube-live";
      data.requestId = config.requestId;
      parent.postMessage(JSON.stringify(data), "*");
    }

    function requestJson(url, payload, onSuccess, onError) {
      var xhr = new XMLHttpRequest();

      xhr.open("POST", url, true);
      xhr.timeout = timeoutMs;
      xhr.setRequestHeader("Content-Type", "text/plain;charset=UTF-8");

      xhr.onreadystatechange = function () {
        var body;

        if (xhr.readyState !== 4) {
          return;
        }

        if (xhr.status < 200 || xhr.status >= 300) {
          onError(new Error("HTTP " + xhr.status));
          return;
        }

        try {
          body = xhr.responseText ? JSON.parse(xhr.responseText) : {};
        } catch (error) {
          onError(new Error("Invalid YouTube response"));
          return;
        }

        onSuccess(body, xhr.responseText || "");
      };

      xhr.onerror = function () {
        onError(new Error("Network error"));
      };

      xhr.ontimeout = function () {
        onError(new Error("Request timed out"));
      };

      xhr.send(JSON.stringify(payload));
    }

    function attr(text, key) {
      var match = new RegExp(key + "=([^,]+)").exec(text || "");
      return match && match[1] ? match[1].replace(/^"|"$/g, "") : "";
    }

    function absoluteUrl(base, url) {
      var slash;

      if (/^https?:\/\//.test(url)) {
        return url;
      }
      if (url.indexOf("//") === 0) {
        return "https:" + url;
      }

      slash = base.lastIndexOf("/");
      return slash > -1 ? base.slice(0, slash + 1) + url : url;
    }

    function pickTopVariant(master, baseUrl) {
      var lines = master.split(/\r?\n/);
      var best = null;
      var i;
      var line;
      var next;
      var bandwidth;

      for (i = 0; i < lines.length; i += 1) {
        line = lines[i];
        if (line.indexOf("#EXT-X-STREAM-INF:") !== 0) {
          continue;
        }

        next = lines[i + 1] || "";
        while (next && next.indexOf("#") === 0 && i + 1 < lines.length) {
          i += 1;
          next = lines[i + 1] || "";
        }

        bandwidth = parseInt(attr(line, "BANDWIDTH"), 10) || 0;
        if (next && (!best || bandwidth > best.bandwidth)) {
          best = {
            url: absoluteUrl(baseUrl, next),
            bandwidth: bandwidth,
            resolution: attr(line, "RESOLUTION"),
            frameRate: attr(line, "FRAME-RATE")
          };
        }
      }

      return best;
    }

    function replyWithMaster(streamUrl, status, videoId, candidateCount) {
      reply({
        ok: true,
        streamUrl: streamUrl || "",
        status: status && status.status || "",
        reason: status && status.reason || "",
        videoId: videoId || "",
        candidateCount: candidateCount || 0
      });
    }

    function replyWithTopVariant(streamUrl, status, videoId, candidateCount) {
      var mxhr = new XMLHttpRequest();

      mxhr.open("GET", streamUrl, true);
      mxhr.timeout = timeoutMs;
      mxhr.onreadystatechange = function () {
        var top;

        if (mxhr.readyState !== 4) {
          return;
        }

        if (mxhr.status < 200 || mxhr.status >= 300) {
          replyWithMaster(streamUrl, status, videoId, candidateCount);
          return;
        }

        top = pickTopVariant(mxhr.responseText || "", streamUrl);
        if (!top || !top.url) {
          replyWithMaster(streamUrl, status, videoId, candidateCount);
          return;
        }

        reply({
          ok: true,
          streamUrl: top.url,
          status: status && status.status || "",
          reason: status && status.reason || "",
          videoId: videoId || "",
          candidateCount: candidateCount || 0,
          variantResolution: top.resolution || "",
          variantFrameRate: top.frameRate || "",
          variantBandwidth: top.bandwidth || 0
        });
      };
      mxhr.onerror = function () {
        replyWithMaster(streamUrl, status, videoId, candidateCount);
      };
      mxhr.ontimeout = function () {
        replyWithMaster(streamUrl, status, videoId, candidateCount);
      };
      mxhr.send();
    }

    function addUnique(ids, videoId) {
      if (videoId && ids.indexOf(videoId) === -1) {
        ids.push(videoId);
      }
    }

    function extractWatchVideoId(url) {
      var match = /(?:[?&]v=|youtu\.be\/|\/embed\/|\/live\/)([A-Za-z0-9_-]{6,})/.exec(url || "");
      return match ? match[1] : "";
    }

    function fallbackIds() {
      var ids = [];
      addUnique(ids, extractWatchVideoId(config.livePageUrl));
      addUnique(ids, fallbackVideoId);
      return ids;
    }

    function collectVideoIds(text) {
      var ids = [];
      var regex = /"videoId"\s*:\s*"([A-Za-z0-9_-]{6,})"/g;
      var match;

      while (ids.length < liveCandidateLimit && (match = regex.exec(text || ""))) {
        addUnique(ids, match[1]);
      }

      if (!ids.length) {
        return fallbackIds();
      }

      addUnique(ids, fallbackVideoId);
      return ids;
    }

    function resolveLiveVideoIds(done) {
      var resolvePayload;

      if (!config.livePageUrl) {
        done(fallbackIds());
        return;
      }

      resolvePayload = {
        context: config.webContext,
        url: config.livePageUrl
      };

      requestJson(config.resolveUrlApiUrl, resolvePayload, function (body) {
        var endpoint = body && body.endpoint || {};
        var watchId = endpoint.watchEndpoint && endpoint.watchEndpoint.videoId;
        var browse = endpoint.browseEndpoint;
        var browsePayload;
        var ids;

        if (watchId) {
          ids = [];
          addUnique(ids, watchId);
          addUnique(ids, fallbackVideoId);
          done(ids);
          return;
        }

        if (!browse || !browse.browseId) {
          done(fallbackIds());
          return;
        }

        browsePayload = {
          context: config.webContext,
          browseId: browse.browseId
        };
        if (browse.params) {
          browsePayload.params = browse.params;
        }

        requestJson(config.browseApiUrl, browsePayload, function (browseBody, browseText) {
          done(collectVideoIds(browseText));
        }, function () {
          done(fallbackIds());
        });
      }, function () {
        done(fallbackIds());
      });
    }

    function clonePlayerPayload(videoId) {
      var cloned;

      try {
        cloned = JSON.parse(JSON.stringify(config.playerPayload || {}));
      } catch (error) {
        cloned = {};
      }

      cloned.videoId = videoId;
      return cloned;
    }

    function noHlsReason(candidateCount, archivedCount, lastReason) {
      if (candidateCount > 1 && archivedCount >= candidateCount) {
        return "No current YouTube live stream found; channel page lists archived events";
      }
      if (candidateCount > 1) {
        return "No YouTube HLS URL returned from " + candidateCount + " channel candidates";
      }
      if (lastReason) {
        return lastReason;
      }
      return "No YouTube HLS URL returned";
    }

    function tryVideoIds(ids, index, archivedCount, lastReason) {
      var videoId;

      if (!ids.length) {
        ids = fallbackIds();
      }

      if (index >= ids.length) {
        reply({
          ok: true,
          streamUrl: "",
          status: "",
          reason: noHlsReason(ids.length, archivedCount, lastReason),
          videoId: ids[ids.length - 1] || "",
          candidateCount: ids.length
        });
        return;
      }

      videoId = ids[index];
      requestJson(config.playerApiUrl, clonePlayerPayload(videoId), function (body) {
        var status = body && body.playabilityStatus || {};
        var videoDetails = body && body.videoDetails || {};
        var streamUrl = body && body.streamingData && body.streamingData.hlsManifestUrl;
        var isArchivedEvent = !streamUrl && !videoDetails.isLive &&
          !!videoDetails.lengthSeconds;

        if (streamUrl && config.selectTopVariant) {
          replyWithTopVariant(streamUrl, status, videoId, ids.length);
          return;
        }
        if (streamUrl) {
          replyWithMaster(streamUrl, status, videoId, ids.length);
          return;
        }

        tryVideoIds(
          ids,
          index + 1,
          archivedCount + (isArchivedEvent ? 1 : 0),
          status.reason || ""
        );
      }, function (error) {
        if (index + 1 < ids.length) {
          tryVideoIds(ids, index + 1, archivedCount, error.message);
          return;
        }

        reply({
          ok: false,
          error: error.message || "YouTube metadata failed"
        });
      });
    }

    resolveLiveVideoIds(function (ids) {
      tryVideoIds(ids, 0, 0, "");
    });
  }

  function resolveYoutubeLiveInOpaqueFrame(url, payload, options, onSuccess, onError) {
    var frame = document.createElement("iframe");
    var requestId = "youtube-live-" + (new Date().getTime()) + "-" +
      (++youtubeResolverRequestId);
    var timeoutId;
    var finished = false;
    var html;

    function cleanup() {
      window.removeEventListener("message", onMessage);
      if (timeoutId) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
      removeYoutubeResolverFrame(frame);
      if (youtubeResolverCleanup === cleanup) {
        youtubeResolverCleanup = null;
      }
    }

    function finish(callback) {
      if (finished) {
        return;
      }
      finished = true;
      cleanup();
      callback();
    }

    function onMessage(event) {
      var data = event.data;

      if (typeof data === "string") {
        try {
          data = JSON.parse(data);
        } catch (error) {
          return;
        }
      }

      if (!data ||
          data.type !== "telka-youtube-live" ||
          data.requestId !== requestId) {
        return;
      }

      if (data.ok) {
        finish(function () {
          onSuccess(data.streamUrl || "", {
            status: data.status || "",
            reason: data.reason || "",
            videoId: data.videoId || "",
            candidateCount: data.candidateCount || 0,
            variantResolution: data.variantResolution || "",
            variantFrameRate: data.variantFrameRate || "",
            variantBandwidth: data.variantBandwidth || 0
          });
        });
        return;
      }

      finish(function () {
        onError(new Error(data.error || "YouTube resolver frame failed"));
      });
    }

    if (youtubeResolverCleanup) {
      youtubeResolverCleanup();
    } else {
      removeYoutubeResolverFrame(youtubeResolverFrame);
    }

    youtubeResolverFrame = frame;
    youtubeResolverCleanup = cleanup;
    window.addEventListener("message", onMessage);

    timeoutId = setTimeout(function () {
      finish(function () {
        onError(new Error("YouTube resolver frame timed out"));
      });
    }, requestTimeoutMs);

    frame.setAttribute("sandbox", "allow-scripts");
    frame.setAttribute("aria-hidden", "true");
    frame.style.position = "absolute";
    frame.style.left = "-9999px";
    frame.style.top = "0";
    frame.style.width = "1px";
    frame.style.height = "1px";
    frame.style.border = "0";

    html = "<!doctype html><meta charset=\"utf-8\"><script>" +
      "window.__TELKA_YOUTUBE_LIVE_CONFIG__=" + JSON.stringify({
        requestId: requestId,
        playerApiUrl: url,
        resolveUrlApiUrl: options && options.resolveUrlApiUrl || "",
        browseApiUrl: options && options.browseApiUrl || "",
        playerPayload: payload,
        webContext: options && options.webContext || null,
        selectTopVariant: !!(options && options.selectTopVariant),
        livePageUrl: options && options.livePageUrl || "",
        fallbackVideoId: payload && payload.videoId || "",
        liveCandidateLimit: options && options.liveCandidateLimit || 1,
        timeoutMs: requestTimeoutMs
      }) + ";(" + youtubeLiveResolverFrameScript.toString() + "());<\/script>";

    document.body.appendChild(frame);
    frame.src = "data:text/html;charset=utf-8," + encodeURIComponent(html);
  }

  function resolveYoutubeLiveDirect(channel, url, payload, onSuccess, onError) {
    postJsonAsText(url, payload, function (response) {
      var status = response && response.playabilityStatus;
      var streamUrl = response &&
        response.streamingData &&
        response.streamingData.hlsManifestUrl;

      finishYoutubeLiveResolution(channel, streamUrl, status, onSuccess, onError);
    }, onError);
  }

  function resolveYoutubeLiveSource(channel, onSuccess, onError) {
    var apiKey = "AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8";
    var url = "https://www.youtube.com/youtubei/v1/player?key=" +
      encodeURIComponent(apiKey);
    var resolveUrl = "https://www.youtube.com/youtubei/v1/navigation/resolve_url?key=" +
      encodeURIComponent(apiKey);
    var browseUrl = "https://www.youtube.com/youtubei/v1/browse?key=" +
      encodeURIComponent(apiKey);
    var webContext = {
      client: {
        clientName: "WEB",
        clientVersion: "2.20240524.00.00",
        hl: "en",
        gl: "US"
      }
    };
    var payload = {
      videoId: channel.youtubeVideoId,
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
    log("Resolving " + channel.name + " YouTube live metadata");

    resolveYoutubeLiveInOpaqueFrame(url, payload, {
      selectTopVariant: !!channel.youtubeSelectTopVariant,
      livePageUrl: channel.youtubeLivePageUrl || "",
      liveCandidateLimit: channel.youtubeLiveCandidateLimit || 1,
      resolveUrlApiUrl: resolveUrl,
      browseApiUrl: browseUrl,
      webContext: webContext
    }, function (streamUrl, status) {
      finishYoutubeLiveResolution(channel, streamUrl, status, onSuccess, onError);
    }, function (frameError) {
      log(
        channel.name + " hidden YouTube resolver failed: " +
          frameError.message + "; trying direct metadata request"
      );
      resolveYoutubeLiveDirect(channel, url, payload, onSuccess, function (directError) {
        onError(new Error(
          "YouTube metadata failed: " + frameError.message +
            "; direct request failed: " + directError.message
        ));
      });
    });
  }

  function nbcAssetUrl(asset) {
    var url = asset && asset.publicUrl;

    if (!url) {
      return "";
    }

    if (asset.assetType === "liveHls" || url.indexOf(".m3u8") > -1) {
      return url;
    }

    return "";
  }

  function findNbcHlsUrl(video) {
    var assets = video && video.videoAssets || [];
    var playlistVideos = video &&
      video.associatedVideoPlaylist &&
      video.associatedVideoPlaylist.videos || [];
    var i;
    var url;

    for (i = 0; i < assets.length; i += 1) {
      url = nbcAssetUrl(assets[i]);
      if (url) {
        return url;
      }
    }

    for (i = 0; i < playlistVideos.length; i += 1) {
      url = findNbcHlsUrl(playlistVideos[i]);
      if (url) {
        return url;
      }
    }

    return "";
  }

  function resolveNbcSource(channel, onSuccess, onError) {
    var url = "https://www.nbcnews.com/bentoapi/video/mmvo" +
      encodeURIComponent(channel.nbcVideoId);
    log("Resolving " + channel.name + " stream");

    getJson(url, function (response) {
      var video = response && response.data && response.data.video;
      var streamUrl = findNbcHlsUrl(video);

      if (!streamUrl) {
        onError(new Error("No stream URL returned"));
        return;
      }

      onSuccess(absoluteStreamUrl(streamUrl), channel);
    }, onError);
  }

  function resolveChannelSource(channelKey, onSuccess, onError) {
    var channel = channels[channelKey];

    if (!channel) {
      onError(new Error("Unknown channel"));
      return;
    }

    if (channel.livestreamId) {
      resolveJojSource(channelKey, onSuccess, onError);
    } else if (channel.stvrChannelId) {
      resolveStvrSource(channel, onSuccess, onError);
    } else if (channel.ta3SourceUrl) {
      resolveTa3Source(channel, onSuccess, onError);
    } else if (channel.markizaEmbedSlug) {
      resolveMarkizaSource(channel, onSuccess, onError);
    } else if (channel.ctEncoder) {
      resolveCtSource(channel, onSuccess, onError);
    } else if (channel.primaPlayId) {
      resolvePrimaSource(channel, onSuccess, onError);
    } else if (channel.youtubeVideoId) {
      resolveYoutubeLiveSource(channel, onSuccess, onError);
    } else if (channel.abcVideoId) {
      resolveAbcNewsSource(channel, onSuccess, onError);
    } else if (channel.nbcVideoId) {
      resolveNbcSource(channel, onSuccess, onError);
    } else if (channel.streamUrl) {
      onSuccess(channel.streamUrl, channel);
    } else {
      onError(new Error("No stream configured"));
    }
  }

  function startChannelPlayback(channelKey, isRecovery) {
    var channel = channels[channelKey];
    var channelIndex = channelOrder.indexOf(channelKey);
    var keepPlayerVisible = isRecovery || isPlaybackFullscreen();
    var requestId;

    if (!channel) {
      log("Unknown channel");
      return;
    }

    currentCastItem = null;
    userPaused = false;
    if (channelIndex > -1) {
      currentChannelIndex = channelIndex;
    }
    setActiveChannel(channelKey);

    if (isRecovery) {
      clearPlaybackWatchdog();
      clearRecoveryTimer();
      playbackRequestId += 1;
      requestId = playbackRequestId;
      activeRecoveryContext = { kind: "channel", channelKey: channelKey };
      log("Reconnecting " + channel.name);
    } else if (keepPlayerVisible) {
      clearPlaybackWatchdog();
      resetRecoveryState();
      resetStreamInfo();
      playbackRequestId += 1;
      requestId = playbackRequestId;
      activeRecoveryContext = { kind: "channel", channelKey: channelKey };
      log("Switching to " + channel.name);
      showChannelOverlay(channelKey);
    } else {
      stopPlayback();
      requestId = playbackRequestId;
      activeRecoveryContext = { kind: "channel", channelKey: channelKey };
      hooks.setPendingOverlayChannelKey(channelKey);
    }

    if (channel.frameUrl) {
      playWithExternalFrame(channel.frameUrl, channel.name + " live");
      return;
    }

    resolveChannelSource(channelKey, function (url) {
      if (requestId !== playbackRequestId) {
        return;
      }
      log(channel.name + " stream ready");
      if (channel.preferDashJs) {
        playWithDashJs(url, channel.name + " live");
      } else if (channel.preferHlsJs) {
        playWithHlsJs(url, channel.name + " live", false);
      } else if (hasAvplay()) {
        playWithAvplay(url, channel.name + " live", channel);
      } else {
        log("AVPlay unavailable, using browser video fallback");
        playWithHtml5(url, channel.name + " live");
      }
    }, function (error) {
      if (requestId !== playbackRequestId) {
        return;
      }
      log(channel.name + " failed: " + error.message);
      if (isRecovery) {
        schedulePlaybackRecovery("resolve failed", requestId, 0);
      }
    });
  }

  function playChannel(channelKey) {
    startChannelPlayback(channelKey, false);
  }

  function startCastPlayback(item, isRecovery) {
    var requestId;
    var engine;
    var title;
    var castChannel;

    if (!item || !item.url) {
      log("Cast failed: missing URL");
      return;
    }

    title = item.title || "Cast Stream";
    engine = String(item.engine || "auto").toLowerCase();
    if (isRecovery) {
      clearPlaybackWatchdog();
      clearRecoveryTimer();
      playbackRequestId += 1;
      requestId = playbackRequestId;
      userPaused = false;
      currentChannelKey = "";
      currentCastItem = item;
      activeRecoveryContext = { kind: "cast", item: item };
      log("Reconnecting cast: " + title);
    } else {
      stopPlayback();
      currentChannelKey = "";
      currentCastItem = item;
      activeRecoveryContext = { kind: "cast", item: item };
      setActiveChannel("");
      requestId = playbackRequestId;
      log("Cast: " + title);
      hooks.showCastOverlay(item);
    }

    if (item.youtubeVideoId || item.youtubeLivePageUrl) {
      castChannel = {
        name: title,
        youtubeVideoId: item.youtubeVideoId || "",
        youtubeLivePageUrl: item.youtubeLivePageUrl || "",
        youtubeLiveCandidateLimit: 4
      };
      resolveYoutubeLiveSource(castChannel, function (streamUrl) {
        if (requestId !== playbackRequestId) {
          return;
        }
        if (hasAvplay()) {
          playWithAvplay(streamUrl, title, castChannel);
        } else {
          playWithHtml5(streamUrl, title);
        }
      }, function (error) {
        if (requestId !== playbackRequestId) {
          return;
        }
        log("Cast YouTube failed: " + error.message);
        if (isRecovery) {
          schedulePlaybackRecovery("cast resolve failed", requestId, 0);
        }
      });
      return;
    }

    castChannel = {
      name: title,
      customHeaders: item.customHeaders || ""
    };

    if (engine === "dash" || (engine === "auto" && item.url.indexOf(".mpd") > -1)) {
      playWithDashJs(item.url, title);
    } else if (engine === "hls") {
      playWithHlsJs(item.url, title, true);
    } else if (hasAvplay()) {
      playWithAvplay(item.url, title, castChannel);
    } else if (item.url.indexOf(".m3u8") > -1) {
      playWithHlsJs(item.url, title, true);
    } else {
      playWithHtml5(item.url, title);
    }
  }

  function playDirectStream(item) {
    startCastPlayback(item, false);
  }

  function playAdjacentChannel(delta) {
    if (!channelOrder.length) {
      return;
    }

    currentChannelIndex = (currentChannelIndex + delta + channelOrder.length) % channelOrder.length;
    playChannel(channelOrder[currentChannelIndex]);
  }


  Telka.player = {
    init: function (options) {
      hooks = options || hooks;
    },
    hasAvplay: hasAvplay,
    playChannel: playChannel,
    playDirectStream: playDirectStream,
    playAdjacentChannel: playAdjacentChannel,
    stopPlayback: stopPlayback,
    togglePause: togglePause,
    getCurrentChannelIndex: function () {
      return currentChannelIndex;
    },
    getCurrentChannelKey: function () {
      return currentChannelKey;
    },
    getCurrentCastItem: function () {
      return currentCastItem;
    },
    getStreamInfo: getStreamInfo
  };
}());
