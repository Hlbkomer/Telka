(function () {
  "use strict";

  var Telka = window.Telka = window.Telka || {};
  var channels = Telka.channels;
  var channelOrder = Telka.channelOrder;
  var escapeHtml = Telka.util.escapeHtml;
  var uiForChannel = Telka.util.uiForChannel;
  var logoPathForChannel = Telka.util.logoPathForChannel;
  var guide = Telka.guide;
  var player = Telka.player;

  var appShell = document.querySelector(".app-shell");
  var eventLog = document.getElementById("event-log");
  var channelGrid = document.getElementById("channel-grid");
  var channelCount = document.getElementById("channel-count");
  var channelOverlay = document.getElementById("channel-overlay");
  var overlayClock = document.getElementById("overlay-clock");
  var overlayIcon = document.getElementById("overlay-icon");
  var overlayStream = document.getElementById("overlay-stream");
  var overlayMeta = document.getElementById("overlay-meta");
  var overlayChannel = document.getElementById("overlay-channel");
  var overlayProgram = document.getElementById("overlay-program");
  var overlayTime = document.getElementById("overlay-time");
  var overlayProgress = document.getElementById("overlay-progress");
  var overlayProgressFill = document.getElementById("overlay-progress-fill");
  var overlayDesc = document.getElementById("overlay-desc");
  var overlayNext = document.getElementById("overlay-next");

  var focusables = [];
  var focusIndex = 0;
  var maxLogLines = 14;
  var channelOverlayTimer = null;
  var overlayChannelKey = "";
  var pendingOverlayChannelKey = "";
  var initialAutoPlayTimer = null;
  var lastCastId = 0;
  var castPollTimer = null;
  var castBootPolled = false;

  function log(message) {
    if (!eventLog) {
      return;
    }
    var stamp = new Date().toLocaleTimeString();
    var lines = (eventLog.textContent || "").split("\n").filter(Boolean);
    lines.push(stamp + "  " + message);
    while (lines.length > maxLogLines) {
      lines.shift();
    }
    eventLog.textContent = lines.join("\n");
    eventLog.scrollTop = eventLog.scrollHeight;
  }

  function channelMarkHtml(channelKey, ui, label) {
    return [
      "<span class=\"channel-mark has-logo\">",
      "<img class=\"channel-logo\" src=\"", escapeHtml(logoPathForChannel(channelKey)),
      "\" alt=\"\" onerror=\"this.parentNode.className='channel-mark'\">",
      "<span class=\"channel-fallback\">", escapeHtml(ui.mark || label || "TV"), "</span>",
      "</span>"
    ].join("");
  }

  function formatRemainingDuration(totalMinutes) {
    var hours;
    var mins;

    if (totalMinutes < 60) {
      return totalMinutes + " min";
    }

    hours = Math.floor(totalMinutes / 60);
    mins = totalMinutes % 60;
    return hours + " h " + (mins < 10 ? "0" + mins : String(mins)) + " min";
  }

  function formatStreamBadge(info) {
    var parts = [];

    if (!info) {
      return "";
    }
    if (info.width && info.height) {
      parts.push(info.width + "\u00d7" + info.height);
    }
    if (info.fps) {
      parts.push(info.fps + " fps");
    }
    return parts.join(" \u00b7 ");
  }

  function updateOverlayStreamBadge(info) {
    var label;

    if (!overlayStream) {
      return;
    }
    label = formatStreamBadge(info || (player.getStreamInfo ? player.getStreamInfo() : null));
    if (label) {
      overlayStream.textContent = label;
      overlayStream.hidden = false;
    } else {
      overlayStream.textContent = "";
      overlayStream.hidden = true;
    }
  }

  function updateChannelOverlay(channelKey) {
    var ui = uiForChannel(channelKey);
    var channel = channels[channelKey];
    var info = guide.programmeInfo(channelKey) || {};
    var time = guide.programmeTime(channelKey);
    var progress = guide.programmeProgress(channelKey);
    var timeLabel;
    var nextLabel;

    if (!channel) {
      return;
    }

    if (channelOverlay) {
      channelOverlay.style.setProperty("--card-accent", ui.color);
    }
    if (overlayIcon) {
      overlayIcon.className = "channel-mark overlay-mark has-logo";
      overlayIcon.innerHTML = [
        "<img class=\"channel-logo\" src=\"", escapeHtml(logoPathForChannel(channelKey)),
        "\" alt=\"\" onerror=\"this.parentNode.className='channel-mark overlay-mark'\">",
        "<span class=\"channel-fallback\">", escapeHtml(ui.mark), "</span>"
      ].join("");
      overlayIcon.style.setProperty("--card-accent", ui.color);
    }
    updateOverlayStreamBadge();
    if (overlayMeta) {
      if (info.meta) {
        overlayMeta.textContent = info.meta;
        overlayMeta.hidden = false;
      } else {
        overlayMeta.textContent = "";
        overlayMeta.hidden = true;
      }
    }
    if (overlayChannel) {
      overlayChannel.textContent = channel.name;
    }
    if (overlayProgram) {
      overlayProgram.textContent = guide.programmeText(channelKey);
    }
    if (overlayTime) {
      timeLabel = escapeHtml(time || "LIVE");
      if (progress && progress.remainingMin > 0) {
        timeLabel +=
          "<span class=\"overlay-remaining\">" +
          "<svg class=\"overlay-remaining-icon\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.1\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\">" +
          "<path d=\"M6 3h12M6 21h12M7 3v4.2a5 5 0 0 0 2.2 4.1L10.3 12l-1.1.7A5 5 0 0 0 7 16.8V21M17 3v4.2a5 5 0 0 1-2.2 4.1L13.7 12l1.1.7a5 5 0 0 1 2.2 4.1V21\"/>" +
          "</svg>" + escapeHtml(formatRemainingDuration(progress.remainingMin)) + "</span>";
      }
      overlayTime.innerHTML = timeLabel;
    }
    if (overlayProgress && overlayProgressFill) {
      if (progress) {
        overlayProgressFill.style.width = progress.percent.toFixed(1) + "%";
        overlayProgress.hidden = false;
      } else {
        overlayProgressFill.style.width = "0%";
        overlayProgress.hidden = true;
      }
    }
    if (overlayDesc) {
      if (info.description) {
        overlayDesc.textContent = info.description;
        overlayDesc.hidden = false;
      } else {
        overlayDesc.textContent = "";
        overlayDesc.hidden = true;
      }
    }
    if (overlayNext) {
      if (info.nextTitle) {
        nextLabel = info.nextTime ? (" " + escapeHtml(info.nextTime)) : "";
        overlayNext.innerHTML =
          "<span class=\"overlay-next-badge\">" +
          "<svg class=\"overlay-next-icon\" viewBox=\"0 0 24 24\" fill=\"currentColor\" aria-hidden=\"true\">" +
          "<path d=\"M5 5.5v13l9.5-6.5L5 5.5zm11.5 0h2.5v13h-2.5v-13z\"/>" +
          "</svg>" + nextLabel + "</span>" +
          "<span class=\"overlay-next-title\">" + escapeHtml(info.nextTitle) + "</span>";
        overlayNext.hidden = false;
      } else {
        overlayNext.textContent = "";
        overlayNext.hidden = true;
      }
    }
  }

  function hideChannelOverlay() {
    if (channelOverlayTimer) {
      window.clearTimeout(channelOverlayTimer);
      channelOverlayTimer = null;
    }
    if (channelOverlay) {
      channelOverlay.classList.remove("is-visible");
      channelOverlay.classList.remove("is-expanded");
      channelOverlay.setAttribute("aria-hidden", "true");
    }
    if (overlayClock) {
      overlayClock.classList.remove("is-visible");
      overlayClock.setAttribute("aria-hidden", "true");
    }
    overlayChannelKey = "";
  }

  function showChannelOverlay(channelKey, timeoutMs, expanded) {
    var durationMs = typeof timeoutMs === "number" ? timeoutMs : 6000;

    if (!channelOverlay || !channels[channelKey]) {
      return;
    }

    overlayChannelKey = channelKey;
    updateChannelOverlay(channelKey);
    channelOverlay.classList.toggle("is-expanded", !!expanded);
    channelOverlay.classList.add("is-visible");
    channelOverlay.setAttribute("aria-hidden", "false");
    if (overlayClock) {
      overlayClock.textContent = guide.formatCurrentTime(new Date());
      overlayClock.classList.add("is-visible");
      overlayClock.setAttribute("aria-hidden", "false");
    }

    if (channelOverlayTimer) {
      window.clearTimeout(channelOverlayTimer);
    }
    channelOverlayTimer = window.setTimeout(hideChannelOverlay, durationMs);
  }

  function showCastOverlay(item) {
    var subtitle;

    if (!channelOverlay || !item) {
      return;
    }

    overlayChannelKey = "";
    if (channelOverlay) {
      channelOverlay.style.setProperty("--card-accent", "#1fb7a6");
    }
    if (overlayIcon) {
      overlayIcon.className = "channel-mark overlay-mark";
      overlayIcon.innerHTML = "<span class=\"channel-fallback\">CAST</span>";
      overlayIcon.style.setProperty("--card-accent", "#1fb7a6");
    }
    updateOverlayStreamBadge();
    if (overlayMeta) {
      overlayMeta.textContent = "";
      overlayMeta.hidden = true;
    }
    if (overlayChannel) {
      overlayChannel.textContent = item.title || "Cast Stream";
    }
    subtitle = item.relay ? "Mac Cast (Relayed)" : "Mac Cast";
    if (item.engine && item.engine !== "auto") {
      subtitle += " \u00b7 " + String(item.engine).toUpperCase();
    }
    if (overlayProgram) {
      overlayProgram.textContent = subtitle;
    }
    if (overlayTime) {
      overlayTime.textContent = "LIVE";
    }
    if (overlayProgress) {
      overlayProgress.hidden = true;
    }
    if (overlayDesc) {
      overlayDesc.textContent = "";
      overlayDesc.hidden = true;
    }
    if (overlayNext) {
      overlayNext.textContent = "";
      overlayNext.hidden = true;
    }

    channelOverlay.classList.remove("is-expanded");
    channelOverlay.classList.add("is-visible");
    channelOverlay.setAttribute("aria-hidden", "false");
    if (overlayClock) {
      overlayClock.textContent = guide.formatCurrentTime(new Date());
      overlayClock.classList.add("is-visible");
      overlayClock.setAttribute("aria-hidden", "false");
    }

    if (channelOverlayTimer) {
      window.clearTimeout(channelOverlayTimer);
    }
    channelOverlayTimer = window.setTimeout(hideChannelOverlay, 5200);
  }

  function applyCardProgress(card, channelKey, nowMs) {
    var bar = card && card.querySelector(".channel-progress");
    var fill = bar && bar.querySelector(".channel-progress-fill");
    var progress;

    if (!bar || !fill) {
      return;
    }

    progress = guide.programmeProgress(channelKey, nowMs);
    if (progress) {
      fill.style.width = progress.percent.toFixed(1) + "%";
      bar.hidden = false;
    } else {
      fill.style.width = "0%";
      bar.hidden = true;
    }
  }

  function refreshAllProgressBars() {
    var nowMs = Date.now();
    if (channelGrid) {
      channelOrder.forEach(function (channelKey) {
        var card = channelGrid.querySelector("[data-channel-key='" + channelKey + "']");
        if (card) {
          applyCardProgress(card, channelKey, nowMs);
        }
      });
    }
    if (overlayChannelKey) {
      updateChannelOverlay(overlayChannelKey);
    }
  }

  function updateChannelCard(channelKey) {
    var card = channelGrid && channelGrid.querySelector("[data-channel-key='" + channelKey + "']");
    var programNode;
    var timeNode;

    if (!card) {
      if (overlayChannelKey === channelKey) {
        updateChannelOverlay(channelKey);
      }
      return;
    }

    programNode = card.querySelector(".channel-program");
    timeNode = card.querySelector(".channel-time");
    if (programNode) {
      programNode.textContent = guide.programmeText(channelKey);
    }
    if (timeNode) {
      timeNode.textContent = guide.programmeTime(channelKey);
    }
    applyCardProgress(card, channelKey);
    if (overlayChannelKey === channelKey) {
      updateChannelOverlay(channelKey);
    }
  }

  function refreshProgrammeCards() {
    channelOrder.forEach(updateChannelCard);
  }

  function setActiveChannel(channelKey) {
    if (channelGrid) {
      Array.prototype.forEach.call(channelGrid.querySelectorAll(".channel-card"), function (card) {
        card.classList.toggle("is-active", card.getAttribute("data-channel-key") === channelKey);
      });
    }
  }

  function renderChannelGrid() {
    if (!channelGrid) {
      return;
    }

    channelGrid.innerHTML = channelOrder.map(function (channelKey) {
      var channel = channels[channelKey];
      var ui = uiForChannel(channelKey);
      var program = guide.programmeText(channelKey);
      var time = guide.programmeTime(channelKey);

      return [
        "<button class=\"channel-card focusable\" data-channel-key=\"", escapeHtml(channelKey),
        "\" data-action=\"play-channel:", escapeHtml(channelKey),
        "\" style=\"--card-accent:", escapeHtml(ui.color), "\">",
        "<span class=\"channel-head\">",
        channelMarkHtml(channelKey, ui, channel.name),
        "<span class=\"channel-copy\">",
        "<span class=\"channel-topline\"><span class=\"channel-name\">", escapeHtml(channel.name),
        "</span><span class=\"quality-pill\">", escapeHtml(ui.quality), "</span></span>",
        "<span class=\"channel-time\">", escapeHtml(time), "</span>",
        "</span></span>",
        "<span class=\"channel-program\">", escapeHtml(program), "</span>",
        "<span class=\"channel-progress\" hidden><span class=\"channel-progress-fill\"></span></span>",
        "</button>"
      ].join("");
    }).join("");

    if (channelCount) {
      channelCount.textContent = channelOrder.length + " channels";
    }
  }

  function setPlaybackUi(isPlaying) {
    var wasPlaying;
    var activeIndex;

    if (!appShell) {
      return;
    }

    wasPlaying = appShell.classList.contains("is-playing");

    if (isPlaying) {
      appShell.classList.add("is-playing");
      if (pendingOverlayChannelKey) {
        showChannelOverlay(pendingOverlayChannelKey);
        pendingOverlayChannelKey = "";
      }
    } else {
      appShell.classList.remove("is-playing");
      pendingOverlayChannelKey = "";
      hideChannelOverlay();
      if (wasPlaying) {
        activeIndex = player.getCurrentChannelIndex();
        if (activeIndex >= 0 && activeIndex < focusables.length) {
          focusAt(activeIndex);
        }
        guide.refreshProgrammeGuideIfStale();
      }
    }
  }

  function isPlaybackFullscreen() {
    return !!(appShell && appShell.classList.contains("is-playing"));
  }

  function registerTvKeys() {
    if (!window.tizen || !tizen.tvinputdevice) {
      return;
    }

    var keys = [
      "MediaPlayPause",
      "MediaPlay",
      "MediaPause",
      "MediaStop",
      "MediaFastForward",
      "MediaRewind",
      "ChannelUp",
      "ChannelDown",
      "ColorF0Red",
      "ColorF1Green",
      "ColorF2Yellow",
      "ColorF3Blue"
    ];

    if (tizen.tvinputdevice.registerKeyBatch) {
      try {
        tizen.tvinputdevice.registerKeyBatch(keys);
        return;
      } catch (error) {
        log("Batch key registration skipped");
      }
    }

    keys.forEach(function (key) {
      try {
        tizen.tvinputdevice.registerKey(key);
      } catch (error) {
        log("Key registration skipped: " + key);
      }
    });
  }

  function isChannelUpKey(event) {
    return event.keyCode === 427 || event.keyCode === 33 || event.key === "ChannelUp" || event.key === "XF86RaiseChannel" || event.key === "PageUp";
  }

  function isChannelDownKey(event) {
    return event.keyCode === 428 || event.keyCode === 34 || event.key === "ChannelDown" || event.key === "XF86LowerChannel" || event.key === "PageDown";
  }

  function runAction(action) {
    if (action.indexOf("play-channel:") === 0) {
      player.playChannel(action.split(":")[1]);
    } else if (action === "pause") {
      player.togglePause();
    } else if (action === "stop") {
      player.stopPlayback();
    }
  }

  function refreshFocusables() {
    focusables = Array.prototype.slice.call(document.querySelectorAll(".focusable"));
  }

  function focusAt(index) {
    if (!focusables.length) {
      return;
    }
    focusIndex = (index + focusables.length) % focusables.length;
    focusables.forEach(function (node) {
      node.classList.remove("is-focused");
    });
    focusables[focusIndex].classList.add("is-focused");
    focusables[focusIndex].focus();
    if (focusables[focusIndex].scrollIntoView) {
      focusables[focusIndex].scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }

  function getGridColumnCount() {
    var firstTop;
    var index;
    var columns = 0;

    if (!focusables.length) {
      return 1;
    }
    firstTop = focusables[0].offsetTop;
    for (index = 0; index < focusables.length; index += 1) {
      if (Math.abs(focusables[index].offsetTop - firstTop) > 8) {
        break;
      }
      columns += 1;
    }
    return Math.max(columns, 1);
  }

  function moveGridFocus(deltaColumn, deltaRow) {
    var columns;
    var row;
    var column;
    var nextRow;
    var nextColumn;
    var nextIndex;

    if (!focusables.length) {
      return;
    }
    columns = getGridColumnCount();
    row = Math.floor(focusIndex / columns);
    column = focusIndex % columns;
    nextRow = row + deltaRow;
    nextColumn = column + deltaColumn;

    if (nextRow < 0 || nextColumn < 0 || nextColumn >= columns) {
      return;
    }

    nextIndex = nextRow * columns + nextColumn;
    if (nextIndex < 0 || nextIndex >= focusables.length) {
      return;
    }
    focusAt(nextIndex);
  }

  function handleKeydown(event) {
    var key = event.keyCode;
    var active = document.activeElement;

    if (key === 10009) {
      event.preventDefault();
      player.stopPlayback();
      return;
    }

    if (key === 403) {
      event.preventDefault();
      player.playChannel("joj");
      return;
    }

    if (key === 404) {
      event.preventDefault();
      player.playChannel("joj24");
      return;
    }

    if (key === 405) {
      event.preventDefault();
      player.playChannel("jojkrimi");
      return;
    }

    if (key === 406) {
      event.preventDefault();
      setPlaybackUi(false);
      focusAt(0);
      return;
    }

    if (isChannelUpKey(event) || isChannelDownKey(event)) {
      event.preventDefault();
      player.playAdjacentChannel(isChannelUpKey(event) ? -1 : 1);
      return;
    }

    if (isPlaybackFullscreen() && (key === 38 || key === 40)) {
      event.preventDefault();
      player.playAdjacentChannel(key === 38 ? -1 : 1);
      return;
    }

    if (isPlaybackFullscreen() && key === 13) {
      var castItem = player.getCurrentCastItem();
      var currentKey = player.getCurrentChannelKey();
      event.preventDefault();
      if (channelOverlay && channelOverlay.classList.contains("is-visible")) {
        hideChannelOverlay();
      } else if (castItem) {
        showCastOverlay(castItem);
      } else if (currentKey) {
        showChannelOverlay(currentKey, 20000, true);
        guide.refreshProgrammeGuideIfStale();
      }
      return;
    }

    if (key === 415 || key === 19 || key === 10252) {
      event.preventDefault();
      player.togglePause();
      return;
    }

    if (key === 413) {
      event.preventDefault();
      player.stopPlayback();
      return;
    }

    if (key === 37) {
      event.preventDefault();
      moveGridFocus(-1, 0);
    } else if (key === 39) {
      event.preventDefault();
      moveGridFocus(1, 0);
    } else if (key === 38) {
      event.preventDefault();
      moveGridFocus(0, -1);
    } else if (key === 40) {
      event.preventDefault();
      moveGridFocus(0, 1);
    } else if (key === 13) {
      var action = active && active.getAttribute("data-action");
      if (action) {
        event.preventDefault();
        runAction(action);
      }
    }
  }

  function bindActions() {
    document.addEventListener("click", function (event) {
      var target = event.target.closest("[data-action]");
      if (!target) {
        return;
      }
      runAction(target.getAttribute("data-action"));
    });

    document.addEventListener("keydown", handleKeydown);
  }

  function clearLegacyStorage() {
    try {
      localStorage.removeItem("joj-tizen-player.loginEmail");
      localStorage.removeItem("joj-tizen-player.loginPassword");
      localStorage.removeItem("joj-tizen-player.directUrl");
    } catch (error) {
      // Ignore storage access errors in restricted environments.
    }
  }

  function handleCastCommand(cmd) {
    if (!cmd || !cmd.action) {
      return;
    }

    if (initialAutoPlayTimer) {
      window.clearTimeout(initialAutoPlayTimer);
      initialAutoPlayTimer = null;
    }

    if (cmd.action === "stop") {
      log("Cast: Stop");
      player.stopPlayback();
      return;
    }

    if (cmd.action === "play" && cmd.url) {
      player.playDirectStream(cmd);
    }
  }

  function pollCastServer() {
    var baseUrl = Telka.castServerUrl;
    var xhr;
    var url;
    var settled = false;

    if (!baseUrl) {
      return;
    }

    url = baseUrl + "/api/tv/poll?since=" + encodeURIComponent(String(lastCastId)) +
      (castBootPolled ? "" : "&boot=1") +
      "&playing=" + (player.getCurrentCastItem() ? "1" : "0") +
      "&_=" + Date.now();
    xhr = new XMLHttpRequest();
    xhr.open("GET", url, true);
    xhr.timeout = 2000;

    function scheduleNext(connected) {
      if (settled) {
        return;
      }
      settled = true;
      castBootPolled = true;
      if (castPollTimer) {
        window.clearTimeout(castPollTimer);
      }
      castPollTimer = window.setTimeout(pollCastServer, connected ? 1500 : 4000);
    }

    xhr.onreadystatechange = function () {
      var body;

      if (xhr.readyState !== 4 || settled) {
        return;
      }

      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          body = JSON.parse(xhr.responseText || "{}");
        } catch (error) {
          scheduleNext(false);
          return;
        }
        if (body && typeof body.id === "number" && body.id > lastCastId) {
          lastCastId = body.id;
        }
        if (body && body.command) {
          handleCastCommand(body.command);
        }
        scheduleNext(true);
        return;
      }

      scheduleNext(false);
    };

    xhr.onerror = function () {
      scheduleNext(false);
    };

    xhr.ontimeout = function () {
      scheduleNext(false);
    };

    try {
      xhr.send();
    } catch (error) {
      scheduleNext(false);
    }
  }

  function init() {
    clearLegacyStorage();
    guide.init({
      log: log,
      onChannelUpdated: updateChannelCard,
      onAllUpdated: refreshProgrammeCards,
      onMinuteTick: refreshAllProgressBars
    });
    player.init({
      log: log,
      setPlaybackUi: setPlaybackUi,
      isPlaybackFullscreen: isPlaybackFullscreen,
      setActiveChannel: setActiveChannel,
      showChannelOverlay: showChannelOverlay,
      showCastOverlay: showCastOverlay,
      setPendingOverlayChannelKey: function (key) {
        pendingOverlayChannelKey = key;
      },
      onStreamInfoChanged: function (info) {
        if (channelOverlay && channelOverlay.classList.contains("is-visible")) {
          updateOverlayStreamBadge(info);
        }
      }
    });

    registerTvKeys();
    renderChannelGrid();
    bindActions();
    refreshFocusables();
    focusAt(0);
    guide.startSidebarInfo();
    pollCastServer();
    window.setTimeout(guide.loadProgrammeGuide, 700);
    log(player.hasAvplay() ? "Samsung AVPlay available" : "Preview mode: AVPlay unavailable");
    initialAutoPlayTimer = window.setTimeout(function () {
      initialAutoPlayTimer = null;
      player.playChannel("joj");
    }, 550);
  }

  init();
}());
