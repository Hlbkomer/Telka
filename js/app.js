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
  var overlayChannel = document.getElementById("overlay-channel");
  var overlayProgram = document.getElementById("overlay-program");
  var overlayTime = document.getElementById("overlay-time");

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

  function updateChannelOverlay(channelKey) {
    var ui = uiForChannel(channelKey);
    var channel = channels[channelKey];
    var time = guide.programmeTime(channelKey);

    if (!channel) {
      return;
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
    if (overlayChannel) {
      overlayChannel.textContent = channel.name;
    }
    if (overlayProgram) {
      overlayProgram.textContent = guide.programmeText(channelKey);
    }
    if (overlayTime) {
      overlayTime.textContent = time || "Live now";
    }
  }

  function hideChannelOverlay() {
    if (channelOverlayTimer) {
      window.clearTimeout(channelOverlayTimer);
      channelOverlayTimer = null;
    }
    if (channelOverlay) {
      channelOverlay.classList.remove("is-visible");
      channelOverlay.setAttribute("aria-hidden", "true");
    }
    if (overlayClock) {
      overlayClock.classList.remove("is-visible");
      overlayClock.setAttribute("aria-hidden", "true");
    }
    overlayChannelKey = "";
  }

  function showChannelOverlay(channelKey) {
    if (!channelOverlay || !channels[channelKey]) {
      return;
    }

    overlayChannelKey = channelKey;
    updateChannelOverlay(channelKey);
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

  function showCastOverlay(item) {
    var subtitle;

    if (!channelOverlay || !item) {
      return;
    }

    overlayChannelKey = "";
    if (overlayIcon) {
      overlayIcon.className = "channel-mark overlay-mark";
      overlayIcon.innerHTML = "<span class=\"channel-fallback\">CAST</span>";
      overlayIcon.style.setProperty("--card-accent", "#1fb7a6");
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
      overlayTime.textContent = "Live stream";
    }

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
      if (castItem) {
        showCastOverlay(castItem);
      } else if (currentKey) {
        showChannelOverlay(currentKey);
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
      (castBootPolled ? "" : "&boot=1") + "&_=" + Date.now();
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
      onAllUpdated: refreshProgrammeCards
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
