(function () {
  "use strict";

  var Telka = window.Telka = window.Telka || {};
  var channels = Telka.channels;
  var uiByChannel = Telka.uiByChannel;
  var localGuideSources = Telka.localGuideSources;
  var stvrGuideChannels = Telka.stvrGuideChannels;
  var markizaGuideChannels = Telka.markizaGuideChannels;
  var continuousProgrammeByChannel = Telka.continuousProgrammeByChannel;
  var worldWeatherCities = Telka.worldWeatherCities;
  var epgGuideUrl = Telka.epgGuideUrl;
  var weatherUrl = Telka.weatherUrl;
  var requestTimeoutMs = Telka.requestTimeoutMs;
  var escapeHtml = Telka.util.escapeHtml;
  var xmlDecode = Telka.util.xmlDecode;
  var uiForChannel = Telka.util.uiForChannel;
  var getText = Telka.net.getText;
  var getJson = Telka.net.getJson;

  var guideState = document.getElementById("guide-state");
  var sidebarTime = document.getElementById("sidebar-time");
  var sidebarDate = document.getElementById("sidebar-date");
  var overlayClock = document.getElementById("overlay-clock");
  var weatherIcon = document.getElementById("weather-icon");
  var weatherTemp = document.getElementById("weather-temp");
  var weatherSummary = document.getElementById("weather-summary");
  var weatherFeelsLike = document.getElementById("weather-feels-like");
  var weatherRange = document.getElementById("weather-range");
  var weatherHumidity = document.getElementById("weather-humidity");
  var weatherWind = document.getElementById("weather-wind");
  var worldWeatherList = document.getElementById("world-weather-list");

  var sidebarTimeZone = "Europe/Bratislava";
  var weatherRetryDelayMs = 2500;
  var weatherRetryCount = 2;
  var guideRefreshMaxAgeMs = 5 * 60 * 1000;
  var programmeGuideLastRefreshAt = 0;
  var programmeGuideLoading = false;
  var programmeByChannel = {};
  var hooks = {
    log: function () {},
    onChannelUpdated: function () {},
    onAllUpdated: function () {},
    onMinuteTick: function () {}
  };

  function log(message) {
    hooks.log(message);
  }

  function programmeFallback() {
    return "LIVE";
  }

  function programmeText(channelKey) {
    return (programmeByChannel[channelKey] && programmeByChannel[channelKey].title) || programmeFallback(channelKey);
  }

  function programmeTime(channelKey) {
    return (programmeByChannel[channelKey] && programmeByChannel[channelKey].time) || "";
  }

  function programmeInfo(channelKey) {
    return programmeByChannel[channelKey] || null;
  }

  function programmeProgress(channelKey, nowMs) {
    var entry = programmeByChannel[channelKey];
    var now = typeof nowMs === "number" ? nowMs : Date.now();
    var duration;
    var elapsed;
    var percent;
    var remainingMin;

    if (!entry || !entry.start || !entry.stop || entry.stop <= entry.start) {
      return null;
    }

    if (now < entry.start || now > entry.stop) {
      return null;
    }

    duration = entry.stop - entry.start;
    elapsed = now - entry.start;
    percent = Math.max(0, Math.min(100, (elapsed / duration) * 100));
    remainingMin = Math.max(0, Math.ceil((entry.stop - now) / 60000));

    return {
      percent: percent,
      remainingMin: remainingMin
    };
  }

  function formatSidebarTime(date) {
    try {
      return date.toLocaleTimeString("en-GB", {
        timeZone: sidebarTimeZone,
        hour: "2-digit",
        minute: "2-digit",
        hour12: false
      });
    } catch (error) {
      return padGuideNumber(date.getHours()) + ":" + padGuideNumber(date.getMinutes());
    }
  }

  function formatSidebarDate(date) {
    try {
      return date.toLocaleDateString("en-GB", {
        timeZone: sidebarTimeZone,
        weekday: "short",
        month: "short",
        day: "numeric"
      });
    } catch (error) {
      return date.toDateString();
    }
  }

  function updateSidebarTime(now) {
    var formatted;
    now = now || new Date();
    formatted = formatSidebarTime(now);
    if (sidebarTime) {
      sidebarTime.textContent = formatted;
    }
    if (overlayClock) {
      overlayClock.textContent = formatted;
    }
    if (sidebarDate) {
      sidebarDate.textContent = formatSidebarDate(now);
    }
  }

  function weatherCodeText(code) {
    if (code === 0) {
      return "Clear";
    }
    if (code === 1) {
      return "Mainly clear";
    }
    if (code === 2) {
      return "Partly cloudy";
    }
    if (code === 3) {
      return "Overcast";
    }
    if (code === 45 || code === 48) {
      return "Fog";
    }
    if (code >= 51 && code <= 55) {
      return "Drizzle";
    }
    if (code === 56 || code === 57) {
      return "Freezing drizzle";
    }
    if (code === 66 || code === 67) {
      return "Freezing rain";
    }
    if ((code >= 61 && code <= 65) || (code >= 80 && code <= 82)) {
      return "Rain";
    }
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
      return "Snow";
    }
    if (code >= 95 && code <= 99) {
      return "Storm";
    }
    return "Weather";
  }

  function weatherSvgWrap(body) {
    return "<svg viewBox=\"0 0 32 32\" fill=\"none\" aria-hidden=\"true\">" + body + "</svg>";
  }

  function weatherIconSvg(code, isDay) {
    var night = isDay === 0;
    var sunPeek =
      "<circle cx=\"21.5\" cy=\"11\" r=\"4.5\" fill=\"#fbbf24\"/>" +
      "<circle cx=\"21.5\" cy=\"11\" r=\"3.1\" fill=\"#fde047\"/>" +
      "<g stroke=\"#fbbf24\" stroke-width=\"1.8\" stroke-linecap=\"round\">" +
      "<line x1=\"21.5\" y1=\"3.2\" x2=\"21.5\" y2=\"4.9\"/>" +
      "<line x1=\"29.2\" y1=\"11\" x2=\"27.5\" y2=\"11\"/>" +
      "<line x1=\"27\" y1=\"5.5\" x2=\"25.8\" y2=\"6.7\"/>" +
      "<line x1=\"16\" y1=\"5.5\" x2=\"17.2\" y2=\"6.7\"/>" +
      "<line x1=\"27\" y1=\"16.5\" x2=\"25.8\" y2=\"15.3\"/>" +
      "</g>";
    var moonPeek =
      "<path d=\"M28.6 12.2A5.8 5.8 0 0 1 21 4.6a6 6 0 1 0 7.6 7.6z\" fill=\"#fde68a\"/>" +
      "<path d=\"M27.4 4.2l.45 1.1 1.1.45-1.1.45-.45 1.1-.45-1.1-1.1-.45 1.1-.45z\" fill=\"#fef3c7\"/>";
    var cloudMain =
      "<path d=\"M9.2 24h13.8a4.7 4.7 0 0 0 .6-9.3A6.6 6.6 0 0 0 11 12.4a5.2 5.2 0 0 0-1.8 11.6z\" fill=\"#eef3f8\"/>" +
      "<path d=\"M9.2 24h13.8a4.7 4.7 0 0 0 4.3-2.9c-1.4.8-3 1.1-4.8 1.1H9.4a4.8 4.8 0 0 1-4.2-2.5A5.2 5.2 0 0 0 9.2 24z\" fill=\"#c8d3e0\"/>";
    var cloudHigh =
      "<path d=\"M9 20h14a4.5 4.5 0 0 0 .6-8.9A6.3 6.3 0 0 0 11.3 8.9 5 5 0 0 0 9 20z\" fill=\"#e8eff6\"/>" +
      "<path d=\"M9 20h14a4.5 4.5 0 0 0 4.1-2.7c-1.3.7-2.9 1-4.5 1H9.2a4.6 4.6 0 0 1-4-2.3A5 5 0 0 0 9 20z\" fill=\"#bfccdb\"/>";
    var cloudStorm =
      "<path d=\"M9 19.6h14a4.5 4.5 0 0 0 .6-8.9A6.3 6.3 0 0 0 11.3 8.5 5 5 0 0 0 9 19.6z\" fill=\"#9fb0c4\"/>" +
      "<path d=\"M9 19.6h14a4.5 4.5 0 0 0 4.1-2.7c-1.3.7-2.9 1-4.5 1H9.2a4.6 4.6 0 0 1-4-2.3A5 5 0 0 0 9 19.6z\" fill=\"#75879c\"/>";

    if (code === 0) {
      if (night) {
        return weatherSvgWrap(
          "<path d=\"M24.2 19.5A9.2 9.2 0 1 1 12.5 7.8a7.4 7.4 0 0 0 11.7 11.7z\" fill=\"#fde68a\"/>" +
          "<path d=\"M16.5 24.4a9.2 9.2 0 0 0 7.7-4.9 7.5 7.5 0 0 1-3.9 1.1 7.6 7.6 0 0 1-6.9-4.4 9.2 9.2 0 0 0 3.1 8.2z\" fill=\"#f59e0b\" opacity=\"0.35\"/>" +
          "<path d=\"M23.5 6.2l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z\" fill=\"#fef3c7\"/>" +
          "<circle cx=\"26.8\" cy=\"12.8\" r=\"1\" fill=\"#fde68a\" opacity=\"0.85\"/>"
        );
      }
      return weatherSvgWrap(
        "<circle cx=\"16\" cy=\"16\" r=\"6.4\" fill=\"#f59e0b\"/>" +
        "<circle cx=\"16\" cy=\"16\" r=\"5.2\" fill=\"#fbbf24\"/>" +
        "<circle cx=\"14.6\" cy=\"14.6\" r=\"2.4\" fill=\"#fef08a\" opacity=\"0.65\"/>" +
        "<g stroke=\"#fbbf24\" stroke-width=\"2.2\" stroke-linecap=\"round\">" +
        "<line x1=\"16\" y1=\"3.2\" x2=\"16\" y2=\"6.2\"/>" +
        "<line x1=\"16\" y1=\"25.8\" x2=\"16\" y2=\"28.8\"/>" +
        "<line x1=\"3.2\" y1=\"16\" x2=\"6.2\" y2=\"16\"/>" +
        "<line x1=\"25.8\" y1=\"16\" x2=\"28.8\" y2=\"16\"/>" +
        "<line x1=\"7\" y1=\"7\" x2=\"9.1\" y2=\"9.1\"/>" +
        "<line x1=\"22.9\" y1=\"22.9\" x2=\"25\" y2=\"25\"/>" +
        "<line x1=\"25\" y1=\"7\" x2=\"22.9\" y2=\"9.1\"/>" +
        "<line x1=\"9.1\" y1=\"22.9\" x2=\"7\" y2=\"25\"/>" +
        "</g>"
      );
    }

    if (code === 1 || code === 2) {
      return weatherSvgWrap((night ? moonPeek : sunPeek) + cloudMain);
    }

    if (code === 3) {
      return weatherSvgWrap(
        "<path d=\"M12.5 17.5h13a4.1 4.1 0 0 0 .5-8.1 5.6 5.6 0 0 0-10.7-1.9 4.5 4.5 0 0 0-2.8 10z\" fill=\"#7d90a8\"/>" +
        cloudMain
      );
    }

    if (code === 45 || code === 48) {
      return weatherSvgWrap(
        "<path d=\"M9.4 18h13.2a4.2 4.2 0 0 0 .5-8.4 5.9 5.9 0 0 0-11.2-2A4.7 4.7 0 0 0 9.4 18z\" fill=\"#dce5ef\"/>" +
        "<line x1=\"6\" y1=\"21.6\" x2=\"24.5\" y2=\"21.6\" stroke=\"#cbd5e1\" stroke-width=\"2.2\" stroke-linecap=\"round\"/>" +
        "<line x1=\"8.5\" y1=\"25.2\" x2=\"26\" y2=\"25.2\" stroke=\"#94a3b8\" stroke-width=\"2.2\" stroke-linecap=\"round\"/>" +
        "<line x1=\"6.5\" y1=\"28.6\" x2=\"21\" y2=\"28.6\" stroke=\"#64748b\" stroke-width=\"2.2\" stroke-linecap=\"round\"/>"
      );
    }

    if (code >= 51 && code <= 55) {
      return weatherSvgWrap(
        cloudHigh +
        "<g stroke=\"#7dd3fc\" stroke-width=\"2.1\" stroke-linecap=\"round\">" +
        "<line x1=\"11.2\" y1=\"23.2\" x2=\"10.4\" y2=\"25.4\"/>" +
        "<line x1=\"16.4\" y1=\"24.2\" x2=\"15.6\" y2=\"26.4\"/>" +
        "<line x1=\"21.6\" y1=\"23.2\" x2=\"20.8\" y2=\"25.4\"/>" +
        "</g>"
      );
    }

    if (code === 56 || code === 57 || code === 66 || code === 67) {
      return weatherSvgWrap(
        cloudHigh +
        "<g stroke=\"#38bdf8\" stroke-width=\"2.1\" stroke-linecap=\"round\">" +
        "<line x1=\"11.4\" y1=\"22.8\" x2=\"10\" y2=\"26.6\"/>" +
        "<line x1=\"21.4\" y1=\"22.8\" x2=\"20\" y2=\"26.6\"/>" +
        "</g>" +
        "<path d=\"M16 22.8l1.8 2.2-1.8 2.2-1.8-2.2z\" fill=\"#e0f2fe\"/>" +
        "<circle cx=\"15.2\" cy=\"29\" r=\"1.2\" fill=\"#67e8f9\"/>"
      );
    }

    if (code >= 80 && code <= 82) {
      return weatherSvgWrap(
        (night ? moonPeek : sunPeek) +
        cloudHigh +
        "<g stroke=\"#38bdf8\" stroke-width=\"2.2\" stroke-linecap=\"round\">" +
        "<line x1=\"11.4\" y1=\"22.8\" x2=\"10\" y2=\"26.8\"/>" +
        "<line x1=\"16.4\" y1=\"23.6\" x2=\"15\" y2=\"27.6\"/>" +
        "<line x1=\"21.4\" y1=\"22.8\" x2=\"20\" y2=\"26.8\"/>" +
        "</g>"
      );
    }

    if (code >= 61 && code <= 65) {
      return weatherSvgWrap(
        cloudHigh +
        "<g stroke=\"#38bdf8\" stroke-width=\"2.2\" stroke-linecap=\"round\">" +
        "<line x1=\"10.2\" y1=\"22.6\" x2=\"8.6\" y2=\"27.2\"/>" +
        "<line x1=\"14.6\" y1=\"23.8\" x2=\"13\" y2=\"28.4\"/>" +
        "<line x1=\"19\" y1=\"22.6\" x2=\"17.4\" y2=\"27.2\"/>" +
        "<line x1=\"23.4\" y1=\"23.8\" x2=\"21.8\" y2=\"28.4\"/>" +
        "</g>"
      );
    }

    if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
      return weatherSvgWrap(
        cloudHigh +
        "<g fill=\"#e0f2fe\">" +
        "<circle cx=\"11\" cy=\"23.6\" r=\"1.5\"/>" +
        "<circle cx=\"16.2\" cy=\"25.6\" r=\"1.6\"/>" +
        "<circle cx=\"21.4\" cy=\"23.6\" r=\"1.5\"/>" +
        "<circle cx=\"13.4\" cy=\"28.2\" r=\"1.3\" fill=\"#7dd3fc\"/>" +
        "<circle cx=\"19\" cy=\"28.2\" r=\"1.3\" fill=\"#7dd3fc\"/>" +
        "</g>"
      );
    }

    if (code === 96 || code === 99) {
      return weatherSvgWrap(
        cloudStorm +
        "<polygon points=\"17.2,19 12.6,25.2 16,25.2 14.4,30.2 20.6,23.2 17,23.2\" fill=\"#facc15\"/>" +
        "<circle cx=\"10\" cy=\"24.2\" r=\"1.5\" fill=\"#e0f2fe\"/>" +
        "<circle cx=\"22.8\" cy=\"24.4\" r=\"1.5\" fill=\"#e0f2fe\"/>" +
        "<circle cx=\"21.2\" cy=\"28.2\" r=\"1.3\" fill=\"#bae6fd\"/>"
      );
    }

    if (code >= 95 && code <= 99) {
      return weatherSvgWrap(
        cloudStorm +
        "<polygon points=\"17.2,18.8 12.4,25.2 15.8,25.2 14.2,30.4 20.8,23 17.2,23\" fill=\"#facc15\"/>" +
        "<g stroke=\"#38bdf8\" stroke-width=\"2\" stroke-linecap=\"round\">" +
        "<line x1=\"10.4\" y1=\"22.6\" x2=\"9.2\" y2=\"26.2\"/>" +
        "<line x1=\"22.6\" y1=\"22.6\" x2=\"21.4\" y2=\"26.2\"/>" +
        "</g>"
      );
    }

    return weatherSvgWrap("<circle cx=\"16\" cy=\"16\" r=\"4\" fill=\"#94a3b8\"/>");
  }

  function formatTemp(value) {
    return typeof value === "number" ? Math.round(value) + "\u00b0C" : "--";
  }

  function formatWeatherRange(daily) {
    var min;
    var max;

    if (!daily || !daily.temperature_2m_min || !daily.temperature_2m_max) {
      return "--";
    }

    min = daily.temperature_2m_min[0];
    max = daily.temperature_2m_max[0];
    if (typeof min !== "number" || typeof max !== "number") {
      return "--";
    }

    return Math.round(min) + " - " + Math.round(max) + "\u00b0C";
  }

  function formatTimeInZone(date, timeZone) {
    try {
      return date.toLocaleTimeString("en-GB", {
        timeZone: timeZone,
        hour: "2-digit",
        minute: "2-digit",
        hour12: false
      });
    } catch (error) {
      return formatSidebarTime(date);
    }
  }

  function formatWorldTime(city, date) {
    if (!city || !city.timeZone) {
      return "--:--";
    }

    return formatTimeInZone(date || new Date(), city.timeZone);
  }

  function setWeatherUnavailable() {
    if (weatherIcon) {
      weatherIcon.innerHTML = weatherIconSvg(null, 1);
    }
    if (weatherTemp) {
      weatherTemp.textContent = "--\u00b0C";
    }
    if (weatherSummary) {
      weatherSummary.textContent = "Unavailable";
    }
    if (weatherFeelsLike) {
      weatherFeelsLike.textContent = "Feels like: --";
    }
    if (weatherRange) {
      weatherRange.textContent = "--";
    }
    if (weatherHumidity) {
      weatherHumidity.textContent = "--";
    }
    if (weatherWind) {
      weatherWind.textContent = "--";
    }
  }

  function updateWeatherPanel(response) {
    var weather = response && response.current;
    var daily = response && response.daily;
    var temp;
    var feelsLike;
    var humidity;
    var wind;
    var code;
    var isDay;

    if (!weather) {
      setWeatherUnavailable();
      return;
    }

    temp = typeof weather.temperature_2m === "number" ? weather.temperature_2m : null;
    feelsLike = typeof weather.apparent_temperature === "number" ? weather.apparent_temperature : null;
    humidity = typeof weather.relative_humidity_2m === "number" ? weather.relative_humidity_2m : null;
    wind = typeof weather.wind_speed_10m === "number" ? weather.wind_speed_10m : null;
    code = typeof weather.weather_code === "number" ? weather.weather_code : null;
    isDay = typeof weather.is_day === "number" ? weather.is_day : 1;

    if (weatherIcon) {
      weatherIcon.innerHTML = weatherIconSvg(code, isDay);
    }
    if (weatherTemp) {
      weatherTemp.textContent = formatTemp(temp);
    }
    if (weatherSummary) {
      weatherSummary.textContent = weatherCodeText(code);
    }
    if (weatherFeelsLike) {
      weatherFeelsLike.textContent = "Feels like: " + formatTemp(feelsLike);
    }
    if (weatherRange) {
      weatherRange.textContent = formatWeatherRange(daily);
    }
    if (weatherHumidity) {
      weatherHumidity.textContent = humidity === null ? "--" : Math.round(humidity) + "%";
    }
    if (weatherWind) {
      weatherWind.textContent = wind === null ? "--" : Math.round(wind) + " km/h";
    }
  }

  function loadWeatherInfo(attempt) {
    attempt = attempt || 0;
    getJson(weatherUrl, function (response) {
      updateWeatherPanel(response);
    }, function () {
      if (attempt < weatherRetryCount) {
        window.setTimeout(function () {
          loadWeatherInfo(attempt + 1);
        }, weatherRetryDelayMs * (attempt + 1));
        return;
      }
      setWeatherUnavailable();
    });
  }

  function worldWeatherBatchUrl() {
    var latitudes = worldWeatherCities.map(function (city) {
      return city.latitude;
    }).join(",");
    var longitudes = worldWeatherCities.map(function (city) {
      return city.longitude;
    }).join(",");

    return "https://api.open-meteo.com/v1/forecast?latitude=" +
      encodeURIComponent(latitudes) +
      "&longitude=" + encodeURIComponent(longitudes) +
      "&current=temperature_2m,weather_code,is_day&timezone=auto";
  }

  function renderWorldWeather() {
    if (!worldWeatherList) {
      return;
    }

    if (weatherIcon && !weatherIcon.innerHTML) {
      weatherIcon.innerHTML = weatherIconSvg(null, 1);
    }

    worldWeatherList.innerHTML = worldWeatherCities.map(function (city) {
      var spaceIdx = city.label.indexOf(" ");
      var flag = spaceIdx > 0 ? city.label.slice(0, spaceIdx) : "";
      var name = spaceIdx > 0 ? city.label.slice(spaceIdx + 1) : city.label;

      return [
        "<div class=\"world-weather-row\" data-world-weather=\"", escapeHtml(city.key), "\">",
        flag ? ("<span class=\"world-flag\" aria-hidden=\"true\">" + escapeHtml(flag) + "</span>") : "",
        "<span class=\"world-city-col\">",
        "<span class=\"world-city\">", escapeHtml(name), "</span>",
        "<span class=\"world-time\">--:--</span>",
        "</span>",
        "<span class=\"world-reading\"><span class=\"world-weather-icon\">",
        weatherIconSvg(null, 1), "</span>",
        "<span class=\"world-weather-temp\">--</span></span>",
        "</div>"
      ].join("");
    }).join("");
    updateWorldWeatherClocks(new Date());
  }

  function updateWorldWeatherClocks(now) {
    now = now || new Date();
    if (!worldWeatherList) {
      return;
    }

    worldWeatherCities.forEach(function (city) {
      var row = worldWeatherList.querySelector("[data-world-weather='" + city.key + "']");
      var timeNode = row && row.querySelector(".world-time");

      if (timeNode) {
        timeNode.textContent = formatWorldTime(city, now);
      }
    });
  }

  function updateWorldWeatherRow(city, response) {
    var row = worldWeatherList && worldWeatherList.querySelector("[data-world-weather='" + city.key + "']");
    var current = response && response.current;
    var tempNode;
    var iconNode;
    var code;
    var isDay;

    if (!row) {
      return;
    }

    tempNode = row.querySelector(".world-weather-temp");
    iconNode = row.querySelector(".world-weather-icon");
    code = current && typeof current.weather_code === "number" ? current.weather_code : null;
    isDay = current && typeof current.is_day === "number" ? current.is_day : 1;
    if (iconNode) {
      iconNode.innerHTML = weatherIconSvg(code, isDay);
    }
    if (tempNode) {
      tempNode.textContent = current ? formatTemp(current.temperature_2m) : "--";
    }
  }

  function updateAllClocks(now) {
    now = now || new Date();
    updateSidebarTime(now);
    updateWorldWeatherClocks(now);
    if (hooks.onMinuteTick) {
      hooks.onMinuteTick();
    }
  }

  function scheduleClockTick() {
    var now = new Date();
    var delay = 60000 - (now.getSeconds() * 1000 + now.getMilliseconds()) + 80;

    window.setTimeout(function () {
      updateAllClocks(new Date());
      scheduleClockTick();
    }, delay);
  }

  function loadWorldWeather(attempt) {
    attempt = attempt || 0;
    getJson(worldWeatherBatchUrl(), function (response) {
      var items = Array.isArray(response) ? response : [response];
      worldWeatherCities.forEach(function (city, index) {
        updateWorldWeatherRow(city, items[index] || null);
      });
    }, function () {
      if (attempt < weatherRetryCount) {
        window.setTimeout(function () {
          loadWorldWeather(attempt + 1);
        }, weatherRetryDelayMs * (attempt + 1));
        return;
      }

      worldWeatherCities.forEach(function (city) {
        updateWorldWeatherRow(city, null);
      });
    });
  }

  function startSidebarInfo() {
    renderWorldWeather();
    updateAllClocks(new Date());
    scheduleClockTick();
    loadWeatherInfo(0);
    loadWorldWeather(0);
    window.setInterval(function () {
      loadWeatherInfo(0);
    }, 20 * 60 * 1000);
    window.setInterval(function () {
      loadWorldWeather(0);
    }, 30 * 60 * 1000);
  }


  function xmlAttr(attrs, name) {
    var match = new RegExp(name + "=\"([^\"]*)\"").exec(attrs || "");
    return match ? match[1] : "";
  }

  function parseXmlTvTime(value) {
    var match = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(?:\s*([+-])(\d{2})(\d{2}))?/.exec(value || "");
    var time;
    var offset = 0;

    if (!match) {
      return 0;
    }

    time = Date.UTC(
      parseInt(match[1], 10),
      parseInt(match[2], 10) - 1,
      parseInt(match[3], 10),
      parseInt(match[4], 10),
      parseInt(match[5], 10),
      parseInt(match[6], 10)
    );

    if (match[7]) {
      offset = (parseInt(match[8], 10) * 60 + parseInt(match[9], 10)) * 60000;
      time += match[7] === "+" ? -offset : offset;
    }

    return time;
  }

  function formatGuideClock(timestamp) {
    if (!timestamp) {
      return "";
    }

    return new Date(timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }

  function formatGuideTime(start, stop) {
    if (!start || !stop) {
      return "";
    }

    return formatGuideClock(start) + " - " + formatGuideClock(stop);
  }

  function stripGuideHtml(value) {
    return xmlDecode(String(value || "").replace(/<[^>]+>/g, ""))
      .replace(/&nbsp;/gi, " ")
      .replace(/\u00ad/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function decodeGuideScriptString(value) {
    return xmlDecode(String(value || ""))
      .replace(/\\u([0-9a-f]{4})/gi, function (match, code) {
        return String.fromCharCode(parseInt(code, 16));
      })
      .replace(/\\"/g, "\"")
      .replace(/\\'/g, "'")
      .replace(/\\n/g, " ")
      .replace(/\\r/g, " ")
      .replace(/\\t/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function parseGuideMinute(value) {
    var match = /^\s*(\d{1,2})(?::(\d{2}))?\s*$/.exec(value || "");
    var hour;
    var minute;

    if (!match) {
      return null;
    }

    hour = parseInt(match[1], 10);
    minute = match[2] ? parseInt(match[2], 10) : 0;
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
      return null;
    }

    return hour * 60 + minute;
  }

  function padGuideNumber(value) {
    return value < 10 ? "0" + value : String(value);
  }

  function formatGuideMinute(value) {
    var minute = value % 1440;

    if (minute < 0) {
      minute += 1440;
    }

    return padGuideNumber(Math.floor(minute / 60)) + ":" + padGuideNumber(minute % 60);
  }

  function formatGuideMinuteRange(start, stop) {
    if (start === null || stop === null) {
      return "";
    }

    return formatGuideMinute(start) + " - " + formatGuideMinute(stop);
  }

  function localMinuteToTimestamp(now, minuteOffset) {
    var dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
    return dayStart + minuteOffset * 60000;
  }

  function programmeFromDailyEntries(entries) {
    var normalized = [];
    var now = new Date();
    var nowMinute = now.getHours() * 60 + now.getMinutes();
    var activeIndex = -1;
    var active;
    var next;
    var activeMinute;
    var nextMinute;
    var start = 0;
    var stop = 0;
    var i;
    var minute;
    var title;

    for (i = 0; i < entries.length; i += 1) {
      minute = typeof entries[i].minute === "number" ? entries[i].minute : parseGuideMinute(entries[i].time);
      title = stripGuideHtml(entries[i].title);
      if (minute === null || !title) {
        continue;
      }
      normalized.push({
        minute: minute,
        title: title
      });
    }

    if (!normalized.length) {
      return null;
    }

    normalized.sort(function (left, right) {
      return left.minute - right.minute;
    });

    for (i = 0; i < normalized.length; i += 1) {
      if (normalized[i].minute <= nowMinute) {
        activeIndex = i;
      }
    }
    if (activeIndex < 0) {
      activeIndex = normalized.length - 1;
    }

    active = normalized[activeIndex];
    next = normalized[(activeIndex + 1) % normalized.length];

    if (normalized.length > 1) {
      activeMinute = active.minute;
      nextMinute = next.minute;
      if (activeMinute > nowMinute) {
        activeMinute -= 1440;
      }
      if (nextMinute <= activeMinute) {
        nextMinute += 1440;
      }
      start = localMinuteToTimestamp(now, activeMinute);
      stop = localMinuteToTimestamp(now, nextMinute);
    }

    return {
      title: active.title,
      time: normalized.length > 1 ? formatGuideMinuteRange(active.minute, next.minute) : formatGuideMinute(active.minute),
      start: start,
      stop: stop,
      nextTitle: normalized.length > 1 ? next.title : "",
      nextTime: normalized.length > 1 ? formatGuideMinute(next.minute) : ""
    };
  }

  function parseTvBratislavaGuide(html) {
    var regex = /\{\s*time\s*:\s*(\d{1,2})\s*,\s*title\s*:\s*"((?:\\.|[^"])*)"\s*\}/g;
    var entries = [];
    var match;

    while ((match = regex.exec(html))) {
      entries.push({
        minute: parseInt(match[1], 10) * 60,
        title: decodeGuideScriptString(match[2])
      });
    }

    return programmeFromDailyEntries(entries);
  }


  function setProgrammeForChannel(channelKey, programme) {
    if (!programme || !programme.title) {
      return false;
    }

    programmeByChannel[channelKey] = {
      title: programme.title,
      time: programme.time || "",
      start: programme.start || 0,
      stop: programme.stop || 0,
      nextTitle: programme.nextTitle || "",
      nextTime: programme.nextTime || "",
      description: programme.description || "",
      meta: programme.meta || ""
    };
    hooks.onChannelUpdated(channelKey);
    return true;
  }

  function setContinuousProgrammeForChannel(channelKey) {
    if (programmeByChannel[channelKey] || !continuousProgrammeByChannel[channelKey]) {
      return false;
    }

    return setProgrammeForChannel(channelKey, {
      title: continuousProgrammeByChannel[channelKey],
      time: "00:00 - 24:00"
    });
  }

  function loadContinuousProgrammeGuides() {
    var count = 0;

    Object.keys(continuousProgrammeByChannel).forEach(function (channelKey) {
      if (setContinuousProgrammeForChannel(channelKey)) {
        count += 1;
      }
    });

    if (count) {
      log("Continuous guide cards ready: " + count);
    }
  }

  function parseXmlTvMeta(body) {
    var parts = [];
    var dateMatch = /<date>(\d{4})<\/date>/.exec(body);
    var catRegex = /<category(?:\s+[^>]*)?>([\s\S]*?)<\/category>/g;
    var cats = [];
    var catMatch;
    var cat;

    if (dateMatch && dateMatch[1]) {
      parts.push(dateMatch[1]);
    }

    while ((catMatch = catRegex.exec(body)) && cats.length < 2) {
      cat = stripGuideHtml(catMatch[1]);
      if (cat && cats.indexOf(cat) === -1) {
        cats.push(cat);
      }
    }

    if (cats.length) {
      parts.push(cats.join(", "));
    }

    return parts.join(" \u00b7 ");
  }

  function parseProgrammeGuide(xml) {
    var wanted = {};
    var nextByChannel = {};
    var programmeRegex = /<programme\s+([^>]*)>([\s\S]*?)<\/programme>/g;
    var now = Date.now();
    var match;

    Object.keys(uiByChannel).forEach(function (channelKey) {
      var epgId = uiByChannel[channelKey].epgId;
      if (!epgId) {
        return;
      }
      if (!wanted[epgId]) {
        wanted[epgId] = [];
      }
      wanted[epgId].push(channelKey);
    });

    while ((match = programmeRegex.exec(xml))) {
      var attrs = match[1];
      var body = match[2];
      var epgId = xmlDecode(xmlAttr(attrs, "channel"));
      var channelKeys = wanted[epgId];
      var start;
      var stop;
      var titleMatch;
      var subTitleMatch;
      var descMatch;
      var title;
      var desc;
      var meta;

      if (!channelKeys) {
        continue;
      }

      start = parseXmlTvTime(xmlAttr(attrs, "start"));
      stop = parseXmlTvTime(xmlAttr(attrs, "stop"));
      if (!start || !stop || stop <= now) {
        continue;
      }

      titleMatch = /<title(?:\s+[^>]*)?>([\s\S]*?)<\/title>/.exec(body);
      subTitleMatch = /<sub-title(?:\s+[^>]*)?>([\s\S]*?)<\/sub-title>/.exec(body);
      title = xmlDecode(titleMatch ? titleMatch[1] : "");
      if (subTitleMatch && subTitleMatch[1]) {
        title += ": " + xmlDecode(subTitleMatch[1]);
      }

      if (now >= start && now < stop) {
        descMatch = /<desc(?:\s+[^>]*)?>([\s\S]*?)<\/desc>/.exec(body);
        desc = descMatch ? stripGuideHtml(descMatch[1]) : "";
        meta = parseXmlTvMeta(body);

        channelKeys.forEach(function (channelKey) {
          programmeByChannel[channelKey] = {
            title: title || programmeFallback(channelKey),
            time: formatGuideTime(start, stop),
            start: start,
            stop: stop,
            nextTitle: "",
            nextTime: "",
            description: desc,
            meta: meta
          };
        });
      } else if (start >= now && title) {
        channelKeys.forEach(function (channelKey) {
          if (!nextByChannel[channelKey] || start < nextByChannel[channelKey].start) {
            nextByChannel[channelKey] = {
              start: start,
              title: title,
              time: formatGuideClock(start)
            };
          }
        });
      }
    }

    Object.keys(nextByChannel).forEach(function (channelKey) {
      if (programmeByChannel[channelKey]) {
        programmeByChannel[channelKey].nextTitle = nextByChannel[channelKey].title;
        programmeByChannel[channelKey].nextTime = nextByChannel[channelKey].time;
      }
    });
  }

  function parseAktualityGuide(html) {
    var dayStart = html.indexOf("class=\"tv-channel-day\"");
    var dayEnd = dayStart > -1 ? html.indexOf("class=\"tv-channel-day\"", dayStart + 22) : -1;
    var block = dayStart > -1 ? html.slice(dayStart, dayEnd > -1 ? dayEnd : html.length) : html;
    var regex = /<span class="time">(\d{2}:\d{2})<\/span><a[^>]+class="title"[^>]*>([\s\S]*?)<\/a>/g;
    var raw = [];
    var now = new Date();
    var nowMinute = now.getHours() * 60 + now.getMinutes();
    var firstMinute;
    var activeIndex = -1;
    var active;
    var next;
    var i;
    var match;

    while ((match = regex.exec(block))) {
      var minute = parseGuideMinute(match[1]);
      var title = stripGuideHtml(match[2]);
      if (minute !== null && title) {
        raw.push({ minute: minute, title: title });
      }
    }

    if (!raw.length) {
      return null;
    }

    firstMinute = raw[0].minute;
    if (nowMinute < firstMinute) {
      nowMinute += 1440;
    }

    for (i = 0; i < raw.length; i += 1) {
      raw[i].orderMinute = raw[i].minute < firstMinute ? raw[i].minute + 1440 : raw[i].minute;
      if (raw[i].orderMinute <= nowMinute) {
        activeIndex = i;
      }
    }

    if (activeIndex < 0) {
      activeIndex = 0;
    }

    active = raw[activeIndex];
    next = raw[(activeIndex + 1) % raw.length];

    var aktStart = 0;
    var aktStop = 0;
    if (raw.length > 1) {
      var dayAdjust = (now.getHours() * 60 + now.getMinutes()) < firstMinute ? -1440 : 0;
      var startMin = active.orderMinute + dayAdjust;
      var nextMin = next.orderMinute + dayAdjust;
      if (nextMin <= startMin) {
        nextMin += 1440;
      }
      aktStart = localMinuteToTimestamp(now, startMin);
      aktStop = localMinuteToTimestamp(now, nextMin);
    }

    return {
      title: active.title,
      time: raw.length > 1 ? formatGuideMinuteRange(active.minute, next.minute) : formatGuideMinute(active.minute),
      start: aktStart,
      stop: aktStop,
      nextTitle: raw.length > 1 ? next.title : "",
      nextTime: raw.length > 1 ? formatGuideMinute(next.minute) : ""
    };
  }

  function parseOrfGuide(html) {
    var regex = /data-start-time="([^"]+)"\s+data-end-time="([^"]+)"[\s\S]*?<div class="series-title"[^>]*>([\s\S]*?)<\/div>(?:\s*<div class="episode-title"[^>]*>([\s\S]*?)<\/div>)?/g;
    var now = Date.now();
    var current = null;
    var nextItem = null;
    var match;

    while ((match = regex.exec(html))) {
      var start = Date.parse(match[1] || "");
      var stop = Date.parse(match[2] || "");
      var series;
      var episode;
      var title;

      if (!start || !stop || stop <= now) {
        continue;
      }

      series = stripGuideHtml(match[3] || "");
      episode = stripGuideHtml(match[4] || "");
      title = series && episode && series !== episode ? (series + ": " + episode) : (series || episode);
      if (!title) {
        continue;
      }

      if (now >= start && now < stop) {
        current = {
          title: title,
          time: formatGuideTime(start, stop),
          start: start,
          stop: stop
        };
      } else if (start >= now && (!nextItem || start < nextItem.start)) {
        nextItem = {
          start: start,
          title: title,
          time: formatGuideClock(start)
        };
      }
    }

    if (!current) {
      return null;
    }

    if (nextItem) {
      current.nextTitle = nextItem.title;
      current.nextTime = nextItem.time;
    }

    return current;
  }

  function parseW24Guide(html) {
    var regex = /<h4 class="hide600">(\d{2}:\d{2})\s+Uhr\s*-\s*([\s\S]*?)<\/h4>/g;
    var entries = [];
    var match;

    while ((match = regex.exec(html))) {
      entries.push({
        time: match[1],
        title: stripGuideHtml(match[2])
      });
    }

    return programmeFromDailyEntries(entries);
  }

  function parseDokusatGuide(html) {
    var regex = /<time datetime="([^"]+)">\s*\d{2}:\d{2}\s*<\/time>\s*<span>([\s\S]*?)<\/span>/g;
    var items = [];
    var now = Date.now();
    var activeIndex = -1;
    var i;
    var match;

    while ((match = regex.exec(html))) {
      var rawIso = xmlDecode(match[1] || "").replace(/(\.\d{3})\d+/, "$1");
      var start = Date.parse(rawIso);
      var title = stripGuideHtml(match[2] || "");
      if (start && title) {
        items.push({ start: start, title: title });
      }
    }

    if (!items.length) {
      return null;
    }

    items.sort(function (a, b) {
      return a.start - b.start;
    });

    for (i = 0; i < items.length; i += 1) {
      if (items[i].start <= now) {
        activeIndex = i;
      }
    }

    if (activeIndex < 0) {
      return null;
    }

    var nextDoku = activeIndex + 1 < items.length ? items[activeIndex + 1] : null;

    return {
      title: items[activeIndex].title,
      time: nextDoku ? formatGuideTime(items[activeIndex].start, nextDoku.start) : "",
      start: nextDoku ? items[activeIndex].start : 0,
      stop: nextDoku ? nextDoku.start : 0,
      nextTitle: nextDoku ? nextDoku.title : "",
      nextTime: nextDoku ? formatGuideClock(nextDoku.start) : ""
    };
  }

  function parseOktoGuide(html) {
    var blockMatch = /current-episode[\s\S]{0,1200}?<h1[^>]*class="name"[^>]*>([\s\S]*?)<\/h1>[\s\S]{0,400}?<time[^>]*>([\s\S]*?)<\/time>(?:[\s\S]{0,400}?<p[^>]*class="description"[^>]*>([\s\S]*?)<\/p>)?/i.exec(html || "");
    var title;
    var timeText;
    var timeMatch;
    var desc;

    if (!blockMatch) {
      return null;
    }

    title = stripGuideHtml(blockMatch[1]);
    if (!title) {
      return null;
    }

    timeText = stripGuideHtml(blockMatch[2]);
    timeMatch = /(\d{2}:\d{2})/.exec(timeText);
    desc = blockMatch[3] ? stripGuideHtml(blockMatch[3]) : "";

    return {
      title: title,
      time: timeMatch ? timeMatch[1] : "",
      description: desc
    };
  }

  function parseFs1Guide(html) {
    var rowRegex = /<tr>\s*<td>\s*(\d{2})\.(\d{2})\.(\d{4})\s*<\/td>\s*<td>\s*(\d{2}):(\d{2})\s*<\/td>\s*<td>([\s\S]*?)<\/td>\s*<td>([\s\S]*?)<\/td>\s*<\/tr>/gi;
    var items = [];
    var now = Date.now();
    var activeIndex = -1;
    var i;
    var match;

    while ((match = rowRegex.exec(html || ""))) {
      var start = new Date(
        parseInt(match[3], 10),
        parseInt(match[2], 10) - 1,
        parseInt(match[1], 10),
        parseInt(match[4], 10),
        parseInt(match[5], 10),
        0,
        0
      ).getTime();
      var series = stripGuideHtml(match[6]);
      var episode = stripGuideHtml(match[7]);
      var title = series && episode && series !== episode ? (series + ": " + episode) : (series || episode);

      if (start && title) {
        items.push({ start: start, title: title });
      }
    }

    if (!items.length) {
      return null;
    }

    items.sort(function (a, b) {
      return a.start - b.start;
    });

    for (i = 0; i < items.length; i += 1) {
      if (items[i].start <= now) {
        activeIndex = i;
      }
    }

    if (activeIndex < 0) {
      return null;
    }

    var nextFs1 = activeIndex + 1 < items.length ? items[activeIndex + 1] : null;

    return {
      title: items[activeIndex].title,
      time: nextFs1 ? formatGuideTime(items[activeIndex].start, nextFs1.start) : "",
      start: nextFs1 ? items[activeIndex].start : 0,
      stop: nextFs1 ? nextFs1.start : 0,
      nextTitle: nextFs1 ? nextFs1.title : "",
      nextTime: nextFs1 ? formatGuideClock(nextFs1.start) : ""
    };
  }

  function parseLocalGuide(source, html) {
    if (source.parser === "aktuality") {
      return parseAktualityGuide(html);
    }
    if (source.parser === "orf") {
      return parseOrfGuide(html);
    }
    if (source.parser === "w24") {
      return parseW24Guide(html);
    }
    if (source.parser === "dokusat") {
      return parseDokusatGuide(html);
    }
    if (source.parser === "okto") {
      return parseOktoGuide(html);
    }
    if (source.parser === "fs1") {
      return parseFs1Guide(html);
    }
    if (source.parser === "tvbratislava") {
      return parseTvBratislavaGuide(html);
    }
    return null;
  }

  function ardProgrammeTitle(event) {
    var title = event && event.title || {};
    var shortTitle = stripGuideHtml(title.short || "");
    var longTitle = stripGuideHtml(title.long || "");
    var subTitle = stripGuideHtml(title.subTitle || "");

    if (longTitle) {
      return longTitle;
    }
    if (shortTitle && subTitle && shortTitle !== subTitle) {
      return shortTitle + ": " + subTitle;
    }
    return shortTitle || subTitle || "";
  }

  function parseArdGuide(response) {
    var events = response && response.events || [];
    var now = Date.now();
    var active = null;
    var nextEvent = null;
    var i;
    var event;
    var start;
    var stop;
    var nextStart;

    for (i = 0; i < events.length; i += 1) {
      event = events[i] || {};
      start = Date.parse(event.currentStartDate || event.startDate || "");
      stop = Date.parse(event.endDate || "");
      if (!active && (event.runningState === "now" || (start && stop && now >= start && now < stop))) {
        active = event;
      } else if (active && !nextEvent && (event.runningState === "next" || (start && start >= now))) {
        nextEvent = event;
      }
    }

    if (!active) {
      return null;
    }

    start = Date.parse(active.currentStartDate || active.startDate || "");
    stop = Date.parse(active.endDate || "");
    nextStart = nextEvent ? Date.parse(nextEvent.currentStartDate || nextEvent.startDate || "") : 0;

    return {
      title: ardProgrammeTitle(active),
      time: formatGuideTime(start, stop),
      start: start || 0,
      stop: stop || 0,
      nextTitle: nextEvent ? ardProgrammeTitle(nextEvent) : "",
      nextTime: nextStart ? formatGuideClock(nextStart) : "",
      description: stripGuideHtml(active.shortSynopsis || active.synopsis || "")
    };
  }

  function loadLocalProgrammeGuide(source) {
    var channel = channels[source.channelKey];

    getText(source.url, function (html) {
      var programme;

      try {
        programme = parseLocalGuide(source, html);
        if (setProgrammeForChannel(source.channelKey, programme)) {
          log("Local guide ready: " + channel.name);
        } else {
          log("Local guide empty: " + channel.name);
        }
      } catch (error) {
        log("Local guide parse failed: " + channel.name);
      }
    }, function (error) {
      log("Local guide unavailable: " + channel.name);
    });
  }

  function loadArdProgrammeGuide(channelKey) {
    var channel = channels[channelKey];
    var url;

    if (!channel || !channel.ardGuideId) {
      return;
    }

    url = "https://programm-api.ard.de/nownext/api/channel?channel=" +
      encodeURIComponent(channel.ardGuideId);

    getJson(url, function (response) {
      var programme;

      try {
        programme = parseArdGuide(response);
        if (setProgrammeForChannel(channelKey, programme)) {
          log("ARD guide ready: " + channel.name);
        } else {
          log("ARD guide empty: " + channel.name);
        }
      } catch (error) {
        log("ARD guide parse failed: " + channel.name);
      }
    }, function () {
      log("ARD guide unavailable: " + channel.name);
    });
  }

  function loadArdProgrammeGuides() {
    Object.keys(channels).forEach(function (channelKey) {
      if (channels[channelKey].ardGuideId) {
        loadArdProgrammeGuide(channelKey);
      }
    });
  }

  function parseStvrSnippetProgramme(snippet, channel) {
    var titleMatch = /<h5 class="title">([\s\S]*?)<\/h5>/.exec(snippet || "");
    var timeRegex = /<div>(\d{2}:\d{2})<\/div>/g;
    var times = [];
    var timeMatch;
    var title;

    if (!titleMatch) {
      return null;
    }

    title = stripGuideHtml(titleMatch[1]);
    if (!title) {
      return null;
    }

    while ((timeMatch = timeRegex.exec(snippet))) {
      times.push(timeMatch[1]);
    }

    var elapsedSec = channel && parseInt(channel.elapsed, 10);
    var durationSec = channel && parseInt(channel.duration, 10);
    var now = Date.now();
    var stvrStart = 0;
    var stvrStop = 0;

    if (durationSec > 0 && !isNaN(elapsedSec) && elapsedSec >= 0) {
      stvrStart = now - elapsedSec * 1000;
      stvrStop = stvrStart + durationSec * 1000;
    }

    return {
      title: title,
      time: times.length >= 2 ? times[0] + " - " + times[1] : "",
      start: stvrStart,
      stop: stvrStop
    };
  }

  function applyStvrProgrammeGuide(response) {
    var snippets = response && response.snippets || {};
    var stvrChannels = response && response.channels || {};
    var count = 0;

    Object.keys(stvrGuideChannels).forEach(function (stvrChannelId) {
      var channelKey = stvrGuideChannels[stvrChannelId];
      var snippet = snippets["snippet-broadcast-" + stvrChannelId + "-live"];
      var programme = parseStvrSnippetProgramme(snippet, stvrChannels[stvrChannelId]);

      if (setProgrammeForChannel(channelKey, programme)) {
        count += 1;
      }
    });

    if (count) {
      log("STVR guide ready: " + count);
      return true;
    }

    log("STVR guide empty");
    return false;
  }

  function buildStvrGuideBridgeScript(requestId) {
    var id = JSON.stringify(requestId);

    return [
      "(function(){",
      "function send(payload){payload.type='telka:stvr-guide';payload.requestId=" + id + ";parent.postMessage(payload,'*');}",
      "try{var xhr=new XMLHttpRequest();xhr.open('GET','/json/snippet/broadcast_live_all.json?channels=1,2,3,15&_='+Date.now(),true);xhr.timeout=10000;xhr.onreadystatechange=function(){if(xhr.readyState!==4){return;}if(xhr.status<200||xhr.status>=300){send({ok:false,error:'HTTP '+xhr.status});return;}try{send({ok:true,response:JSON.parse(xhr.responseText||'{}')});}catch(error){send({ok:false,error:error.message||'Invalid server response'});}};xhr.onerror=function(){send({ok:false,error:'Network error'});};xhr.ontimeout=function(){send({ok:false,error:'Request timed out'});};xhr.send();}catch(error){send({ok:false,error:error.message||'Bridge failed'});}",
      "}())"
    ].join("");
  }

  function loadStvrProgrammeGuidesBridge() {
    var requestId = "stvr-guide-" + Date.now() + "-" + Math.floor(Math.random() * 100000);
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

    function finish(error, response) {
      if (finished) {
        return;
      }

      finished = true;
      cleanup();
      if (error) {
        log("STVR guide bridge failed: " + error.message);
        return;
      }

      try {
        applyStvrProgrammeGuide(response);
      } catch (parseError) {
        log("STVR guide parse failed");
      }
    }

    function onMessage(event) {
      var data = event.data || {};

      if (!data || data.type !== "telka:stvr-guide" || data.requestId !== requestId) {
        return;
      }

      if (data.ok && data.response) {
        finish(null, data.response);
        return;
      }

      finish(new Error(data.error || "STVR guide bridge failed"));
    }

    function inject() {
      var script;

      if (finished || injected) {
        return;
      }

      injected = true;
      script = buildStvrGuideBridgeScript(requestId);

      try {
        frame.src = "javascript:" + encodeURIComponent(script);
      } catch (error) {
        finish(new Error("STVR guide bridge blocked"));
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
      finish(new Error("STVR guide bridge timed out"));
    }, requestTimeoutMs);

    document.body.appendChild(frame);
    frame.src = channels.stvr1.embedUrl;
  }

  function loadStvrProgrammeGuides() {
    var url = "https://www.stvr.sk/json/snippet/broadcast_live_all.json?channels=1,2,3,15&_=" + Date.now();

    getJson(url, function (response) {
      try {
        applyStvrProgrammeGuide(response);
      } catch (error) {
        log("STVR guide parse failed");
      }
    }, function (error) {
      log("STVR guide direct failed: " + error.message);
      loadStvrProgrammeGuidesBridge();
    });
  }

  function markizaEpgDayString(now) {
    var date = new Date(now.getTime());
    if (date.getHours() < 5) {
      date.setDate(date.getDate() - 1);
    }
    return date.getFullYear() + "-" +
      padGuideNumber(date.getMonth() + 1) + "-" +
      padGuideNumber(date.getDate());
  }

  function applyMarkizaProgrammeGuide(response) {
    var list = response && response.channels || [];
    var now = Date.now();
    var count = 0;
    var i;
    var s;
    var k;

    for (i = 0; i < list.length; i += 1) {
      var entry = list[i] || {};
      var channelKey = markizaGuideChannels[entry.id];
      var segments = entry.segments || [];
      var active = null;

      if (!channelKey) {
        continue;
      }

      var allItems = [];
      for (s = 0; s < segments.length; s += 1) {
        var items = segments[s] && segments[s].items || [];
        for (k = 0; k < items.length; k += 1) {
          allItems.push(items[k] || {});
        }
      }

      for (k = 0; k < allItems.length; k += 1) {
        var item = allItems[k];
        var start = Date.parse(item.start_at || "");
        var stop = Date.parse(item.end_at || "");
        if (start && stop && now >= start && now < stop) {
          var nextItem = k + 1 < allItems.length ? allItems[k + 1] : null;
          var nextStart = nextItem ? Date.parse(nextItem.start_at || "") : 0;
          var metaParts = [];
          if (item.season) {
            metaParts.push("S" + stripGuideHtml(item.season));
          }
          active = {
            title: stripGuideHtml(item.title || ""),
            time: formatGuideTime(start, stop),
            start: start,
            stop: stop,
            nextTitle: nextItem ? stripGuideHtml(nextItem.title || "") : "",
            nextTime: nextStart ? formatGuideClock(nextStart) : "",
            description: stripGuideHtml(item.description || item.short_description || ""),
            meta: metaParts.join(" \u00b7 ")
          };
          break;
        }
      }

      if (active && setProgrammeForChannel(channelKey, active)) {
        count += 1;
      }
    }

    if (count) {
      log("Markiza guide ready: " + count);
    }
  }

  function loadMarkizaProgrammeGuides() {
    var day = markizaEpgDayString(new Date());
    var url = "https://www.markiza.sk/api/v1/program/epg/648?day=" + encodeURIComponent(day);

    getJson(url, function (response) {
      try {
        applyMarkizaProgrammeGuide(response);
      } catch (error) {
        log("Markiza guide parse failed");
      }
    }, function (error) {
      log("Markiza guide unavailable: " + error.message);
    });
  }

  function loadLocalProgrammeGuides() {
    localGuideSources.forEach(loadLocalProgrammeGuide);
    loadArdProgrammeGuides();
    loadStvrProgrammeGuides();
    loadMarkizaProgrammeGuides();
  }


  function loadProgrammeGuide() {
    if (programmeGuideLoading) {
      return;
    }

    programmeGuideLoading = true;
    programmeGuideLastRefreshAt = Date.now();

    if (guideState) {
      guideState.textContent = "EPG ...";
    }

    loadContinuousProgrammeGuides();

    getText(epgGuideUrl, function (xml) {
      try {
        parseProgrammeGuide(xml);
        hooks.onAllUpdated();
        if (guideState) {
          guideState.textContent = "EPG \u2713";
        }
        log("Programme guide ready");
        loadLocalProgrammeGuides();
      } catch (error) {
        if (guideState) {
          guideState.textContent = "EPG !";
        }
        log("Programme guide parse failed");
        loadLocalProgrammeGuides();
      }
      programmeGuideLoading = false;
    }, function (error) {
      if (guideState) {
        guideState.textContent = "EPG !";
      }
      log("Programme guide unavailable: " + error.message);
      loadLocalProgrammeGuides();
      programmeGuideLoading = false;
    });
  }

  function refreshProgrammeGuideIfStale() {
    if (programmeGuideLoading) {
      return;
    }

    if (programmeGuideLastRefreshAt && Date.now() - programmeGuideLastRefreshAt < guideRefreshMaxAgeMs) {
      return;
    }

    log("Programme guide stale; refreshing");
    loadProgrammeGuide();
  }

  Telka.guide = {
    init: function (options) {
      hooks = options || hooks;
    },
    startSidebarInfo: startSidebarInfo,
    loadProgrammeGuide: loadProgrammeGuide,
    refreshProgrammeGuideIfStale: refreshProgrammeGuideIfStale,
    formatCurrentTime: formatSidebarTime,
    programmeFallback: programmeFallback,
    programmeText: programmeText,
    programmeTime: programmeTime,
    programmeInfo: programmeInfo,
    programmeProgress: programmeProgress
  };
}());
