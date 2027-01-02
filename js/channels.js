(function () {
  "use strict";

  var Telka = window.Telka = window.Telka || {};
  var requestTimeoutMs = 15000;
  var castServerUrl = (window.TELKA_LOCAL_CONFIG && window.TELKA_LOCAL_CONFIG.castServerUrl) || "";
  var epgGuideUrl = "https://iptv-epg.org/files/epg-cz.xml";
  var weatherUrl = "https://api.open-meteo.com/v1/forecast?latitude=48.1486&longitude=17.1077&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day&daily=temperature_2m_max,temperature_2m_min&timezone=Europe%2FBratislava";

  var worldWeatherCities = [
    { key: "barcelona", label: "🇪🇸 Barcelona", latitude: 41.3874, longitude: 2.1686, timeZone: "Europe/Madrid" },
    { key: "london", label: "🇬🇧 London", latitude: 51.5072, longitude: -0.1276, timeZone: "Europe/London" },
    { key: "los-angeles", label: "🇺🇸 Los Angeles", latitude: 34.0522, longitude: -118.2437, timeZone: "America/Los_Angeles" },
    { key: "moscow", label: "🇷🇺 Moscow", latitude: 55.7558, longitude: 37.6173, timeZone: "Europe/Moscow" },
    { key: "new-york", label: "🇺🇸 New York", latitude: 40.7128, longitude: -74.006, timeZone: "America/New_York" },
    { key: "rio-de-janeiro", label: "🇧🇷 Rio de Janeiro", latitude: -22.9068, longitude: -43.1729, timeZone: "America/Sao_Paulo" },
    { key: "rome", label: "🇮🇹 Rome", latitude: 41.9028, longitude: 12.4964, timeZone: "Europe/Rome" },
    { key: "sydney", label: "🇦🇺 Sydney", latitude: -33.8688, longitude: 151.2093, timeZone: "Australia/Sydney" },
    { key: "tokyo", label: "🇯🇵 Tokyo", latitude: 35.6762, longitude: 139.6503, timeZone: "Asia/Tokyo" },
    { key: "toronto", label: "🇨🇦 Toronto", latitude: 43.6532, longitude: -79.3832, timeZone: "America/Toronto" }
  ];

  var channels = {
    joj: {
      name: "JOJ",
      liveUrl: "https://www.joj.sk/live/1-joj",
      premium: false,
      livestreamId: "LYyAwEjjqmj8kMY23Lqw",
      preferDashJs: true
    },
    plus: {
      name: "PLUS",
      liveUrl: "https://www.joj.sk/live/2-plus",
      premium: false,
      livestreamId: "60K9GwR6CLApIHVyNYOj",
      preferDashJs: true
    },
    joj24: {
      name: "JOJ24",
      liveUrl: "https://www.joj.sk/live/16-joj24",
      premium: false,
      livestreamId: "7tl6We5FhLyCfZcmSG6F",
      preferDashJs: true
    },
    jojkrimi: {
      name: "JOJKRIMI",
      liveUrl: "https://www.joj.sk/live/3-jojkrimi",
      premium: false,
      livestreamId: "0D9v2CuujVAlLJJTyLWd",
      preferDashJs: true
    },
    markiza: {
      name: "MARK\u00cdZA",
      sourcePage: "https://www.markiza.sk/live/1-markiza",
      markizaEmbedSlug: "markiza-live",
      preferHlsJs: true
    },
    doma: {
      name: "DOMA",
      sourcePage: "https://www.markiza.sk/live/3-doma",
      markizaEmbedSlug: "doma-live",
      preferHlsJs: true
    },
    dajto: {
      name: "DAJTO",
      sourcePage: "https://www.markiza.sk/live/2-dajto",
      markizaEmbedSlug: "dajto-live",
      preferHlsJs: true
    },
    markizakrimi: {
      name: "MARK\u00cdZA KRIMI",
      sourcePage: "https://www.markiza.sk/live/22-krimi",
      markizaEmbedSlug: "krimi-live",
      preferHlsJs: true
    },
    markizaklasik: {
      name: "MARK\u00cdZA KLASIK",
      sourcePage: "https://www.markiza.sk/live/44-klasik",
      markizaEmbedSlug: "klasik-live",
      preferHlsJs: true
    },
    ta3: {
      name: "TA3",
      sourcePage: "https://www.ta3.com/live",
      ta3SourceUrl: "https://embed.livebox.cz/ta3_v2_test/live-source.js"
    },
    tvlux: {
      name: "TV LUX",
      sourcePage: "https://www.tvlux.sk/nazivo/",
      streamUrl: "https://stream.tvlux.sk/luxtv/luxtv-livestream/playlist.m3u8?DVR"
    },
    tvba: {
      name: "TV BA",
      sourcePage: "https://www.tvbratislava.sk/livestream/",
      streamUrl: "https://cdnsk003.panaccess.com/local/Bratislava/index.m3u8"
    },
    central: {
      name: "CENTRAL",
      sourcePage: "https://www.cetv.sk/live/",
      streamUrl: "https://arenasportslovakia.ddns.net/dashLive1/cetv2.mpd"
    },
    tv8: {
      name: "TV8",
      sourcePage: "https://www.tv8.sk/wp/?p=104",
      streamUrl: "https://5b17837053cfa.streamlock.net/tv8/mp4:tv8.stream_360p/playlist.m3u8"
    },
    tvruzinov: {
      name: "TV RU\u017dINOV",
      sourcePage: "https://www.tvruzinov.sk/",
      streamUrl: "http://lb.streaming.sk/tvruzinov/stream/playlist.m3u8"
    },
    tvpanorama: {
      name: "TV PANOR\u00c1MA",
      sourcePage: "https://www.tvpanorama.sk/",
      streamUrl: "https://public.live.rebit.tv/live/20750f0b-e12d-4915-a4c3-47c5db9ccbf6/main.m3u8"
    },
    tvdk: {
      name: "TV DOLN\u00dd KUB\u00cdN",
      sourcePage: "https://www.tvdk.sk/",
      streamUrl: "https://5ca49f2417d90.streamlock.net/live/dolnykubin1/playlist.m3u8"
    },
    ducktv: {
      name: "DUCKTV",
      sourcePage: "https://www.ducktv.tv/",
      streamUrl: "https://d6lk10bkdgfae.cloudfront.net/playlist.m3u8"
    },
    senzi: {
      name: "SENZI TV",
      sourcePage: "https://www.senzitv.sk/",
      streamUrl: "http://lb.streaming.sk/senzi/stream/playlist.m3u8"
    },
    mtr: {
      name: "MTR RU\u017dOMBEROK",
      sourcePage: "https://www.mtr.sk/",
      streamUrl: "https://cdnsk003.panaccess.com/local/Ruzomberok/index.m3u8"
    },
    lifetv: {
      name: "LIFE TV",
      sourcePage: "https://www.lifetv.sk/",
      streamUrl: "https://lifetv.mpks.sk/s.m3u8"
    },
    tvliptov: {
      name: "TV LIPTOV",
      sourcePage: "https://www.tvliptov.sk/",
      streamUrl: "http://95.105.255.137:1935/tvturiec/tvliptov.stream/playlist.m3u8"
    },
    stvr1: {
      name: "STVR 1",
      sourcePage: "https://www.stvr.sk/televizia/live-1",
      embedUrl: "https://www.stvr.sk/embed/live/1?embed_page_category=televizia%3Blive-1%3B&ima_enabled=0",
      stvrChannelId: "1",
      preferHls: true
    },
    stvr2: {
      name: "STVR 2",
      sourcePage: "https://www.stvr.sk/televizia/live-2",
      embedUrl: "https://www.stvr.sk/embed/live/2?embed_page_category=televizia%3Blive-2%3B&ima_enabled=0",
      stvrChannelId: "2",
      preferHls: true
    },
    stvrsport: {
      name: "STVR SPORT",
      sourcePage: "https://www.stvr.sk/televizia/sport",
      embedUrl: "https://www.stvr.sk/embed/live/15?embed_page_category=televizia%3Bsport%3B&ima_enabled=0",
      stvrChannelId: "15",
      preferHls: true
    },
    stvr24: {
      name: "STVR :24",
      sourcePage: "https://www.stvr.sk/televizia/live-24",
      embedUrl: "https://www.stvr.sk/embed/live/3?embed_page_category=televizia%3Blive-24%3B&ima_enabled=0",
      stvrChannelId: "3",
      preferHls: true
    },
    ct1: {
      name: "CT1",
      sourcePage: "https://www.ceskatelevize.cz/zive/ct1/",
      ctEncoder: "CH_1",
      ctStreamType: "hls",
      ctQuality: "1080p",
      preferHlsJs: true
    },
    ct2: {
      name: "CT2",
      sourcePage: "https://www.ceskatelevize.cz/zive/ct2/",
      ctEncoder: "CH_2",
      ctStreamType: "hls",
      ctQuality: "1080p",
      preferHlsJs: true
    },
    ct24: {
      name: "CT24",
      sourcePage: "https://www.ceskatelevize.cz/zive/ct24/",
      ctEncoder: "CH_24",
      ctStreamType: "hls",
      ctQuality: "1080p",
      preferHlsJs: true
    },
    cnnprima: {
      name: "CNN PRIMA",
      sourcePage: "https://cnn.iprima.cz/index.php/vysilani",
      primaPlayId: "p650443"
    },
    ctsport: {
      name: "CT SPORT",
      sourcePage: "https://www.ceskatelevize.cz/zive/sport/",
      ctEncoder: "CH_4",
      ctStreamType: "hls",
      ctQuality: "1080p",
      preferHlsJs: true
    },
    ctd: {
      name: "CT:D",
      sourcePage: "https://www.ceskatelevize.cz/zive/",
      ctEncoder: "CH_5",
      ctStreamType: "hls",
      ctQuality: "1080p",
      preferHlsJs: true
    },
    ctart: {
      name: "CT ART",
      sourcePage: "https://www.ceskatelevize.cz/zive/art/",
      ctEncoder: "CH_6",
      ctStreamType: "hls",
      ctQuality: "1080p",
      preferHlsJs: true
    },
    tvnoe: {
      name: "TV NOE",
      sourcePage: "https://www.tvnoe.cz/live",
      streamUrl: "https://n105.quickmedia.tv/noetv/live/playlist_dvr_timeshift-0-7200.m3u8"
    },
    tvnoeplus: {
      name: "TV NOE+",
      sourcePage: "https://www.tvnoe.cz/live",
      streamUrl: "https://n105.quickmedia.tv/noetvplus/live/noetvplus/Shz3_1_1/chunks_dvr_timeshift-0-7200.m3u8"
    },
    ocko: {
      name: "\u00d3\u010cKO",
      sourcePage: "https://ocko.tv/",
      streamUrl: "https://ocko-live-dash.ssl.cdn.cra.cz/cra_live2/ocko.stream.1.smil/playlist.m3u8"
    },
    ockostar: {
      name: "\u00d3\u010cKO STAR",
      sourcePage: "https://ocko.tv/",
      streamUrl: "https://ocko-live.ssl.cdn.cra.cz/channels/ocko_gold/playlist/cze/live_hq.m3u8"
    },
    ockoexpres: {
      name: "\u00d3\u010cKO EXPRES",
      sourcePage: "https://ocko.tv/",
      streamUrl: "https://ocko-live.ssl.cdn.cra.cz/channels/ocko_expres/playlist/cze/live_hq.m3u8"
    },
    vctv: {
      name: "V\u00ddCHODO\u010cESK\u00c1 TV",
      sourcePage: "https://vctv.cz/",
      streamUrl: "https://stream.polar.cz/vctv/vctvlive-1/playlist.m3u8"
    },
    retromusic: {
      name: "RETRO MUSIC TV",
      sourcePage: "https://www.retromusic.cz/",
      streamUrl: "https://stream.mediawork.cz/retrotv/retrotvHQ1/playlist.m3u8"
    },
    mnautv: {
      name: "M\u0147AU TV",
      sourcePage: "https://www.mnautv.cz/",
      streamUrl: "https://5ca49f2417d90.streamlock.net/mnau/livestream/playlist.m3u8"
    },
    yachtingtv: {
      name: "YACHTING TV",
      sourcePage: "https://www.yachtingtv.cz/",
      streamUrl: "https://streams2.sofast.tv/vglive-sk-461164/index.m3u8"
    },
    polartv: {
      name: "POLAR TV",
      sourcePage: "https://polar.cz/",
      streamUrl: "https://stream.polar.cz/polar/polarlive-1/playlist.m3u8"
    },
    tvbrno1: {
      name: "TV BRNO 1",
      sourcePage: "https://www.tvbrno1.cz/",
      streamUrl: "https://stream.polar.cz/tvbrno1/tvbrno1live-1/playlist.m3u8"
    },
    plzentv: {
      name: "PLZE\u0147 TV",
      sourcePage: "https://www.plzentv.cz/",
      streamUrl: "https://vysilani.zaktv.cz/broadcast/hls/ptv/index.m3u8"
    },
    jihoceskatv: {
      name: "JIHO\u010cESK\u00c1 TV",
      sourcePage: "https://www.jihoceskatelevize.cz/",
      streamUrl: "https://vysilani.zaktv.cz/broadcast/hls/jtv/index.m3u8"
    },
    abcnews: {
      name: "ABC NEWS",
      sourcePage: "https://www.youtube.com/@ABCNews/live",
      youtubeLivePageUrl: "https://www.youtube.com/@ABCNews/live",
      youtubeVideoId: "Cc3wriUG2w8",
      youtubeSelectTopVariant: true
    },
    abc7ny: {
      name: "ABC7 NEW YORK",
      sourcePage: "https://www.youtube.com/@ABC7NY/live",
      youtubeLivePageUrl: "https://www.youtube.com/@ABC7NY/live",
      youtubeVideoId: "VrhYz4CL70I"
    },
    abc7la: {
      name: "ABC7 LOS ANGELES",
      sourcePage: "https://www.youtube.com/@ABC7/live",
      youtubeLivePageUrl: "https://www.youtube.com/@ABC7/live",
      youtubeVideoId: "s3iVFJoxrYc"
    },
    abc10sd: {
      name: "ABC 10 SAN DIEGO",
      sourcePage: "https://www.10news.com/",
      streamUrl: "https://amg01438-amg01438c6-vizio-us-10897.playouts.now.amagi.tv/playlist.m3u8"
    },
    accuweather: {
      name: "ACCUWEATHER NOW",
      sourcePage: "https://www.accuweather.com/",
      streamUrl: "https://cdn-ue1-prod.tsv2.amagi.tv/linear/amg00684-accuweather-accuweather-plex/playlist.m3u8"
    },
    weathernation: {
      name: "WEATHERNATION",
      sourcePage: "https://www.weathernationtv.com/",
      streamUrl: "https://aka-live1050.delivery.roku.com/90ba101a-eef0-4c48-b464-b5ef935b5dcb/t2-origin/out/v1/live.m3u8"
    },
    cbsnews: {
      name: "CBS NEWS",
      sourcePage: "https://www.cbsnews.com/live/",
      streamUrl: "https://cbsn-us.cbsnstream.cbsnews.com/out/v1/55a8648e8f134e82a470f83d562deeca/master.m3u8"
    },
    nbcnews: {
      name: "NBC NEWS NOW",
      sourcePage: "https://www.nbcnews.com/watch",
      nbcVideoId: "248671301631"
    },
    nbcsports: {
      name: "NBC SPORTS NOW",
      sourcePage: "https://www.nbcsports.com/watch",
      nbcVideoId: "248672325694"
    },
    dateline: {
      name: "DATELINE 24/7",
      sourcePage: "https://www.nbcnews.com/dateline",
      nbcVideoId: "248670277649"
    },
    todayallday: {
      name: "TODAY ALL DAY",
      sourcePage: "https://www.today.com/allday",
      nbcVideoId: "248670277645"
    },
    redbulltv: {
      name: "RED BULL TV",
      sourcePage: "https://www.redbull.tv/en/epg",
      streamUrl: "https://freqsyndlin.redbull.com/1723/rbtv/hls/master/playlist.m3u8"
    },
    lovenature: {
      name: "LOVE NATURE 4K",
      sourcePage: "https://lovenature.com/",
      streamUrl: "https://pb-ehs1glsha1juy.akamaized.net/Love_Nature_4K.m3u8"
    },
    curiositynow: {
      name: "CURIOSITY NOW",
      sourcePage: "https://curiositystream.com/",
      streamUrl: "https://eafbca58.wurl.com/master/319dc4325e352117ff2ba16d22f2fb8968990c39/U2VsZWN0VFZfQ3VyaW9zaXR5Tk9XVVNfSExT/playlist.m3u8"
    },
    documentaryplus: {
      name: "DOCUMENTARY+",
      sourcePage: "https://www.docplus.com/",
      streamUrl: "https://ef79b15c8c7c46c7a9de9d33001dbd07.mediatailor.us-west-2.amazonaws.com/v1/master/ba62fe743df0fe93366eba3a257d792884136c7f/LINEAR-859-DOCUMENTARYPLUS-DOCUMENTARYPLUS/mt/documentaryplus/859/hls/master/playlist.m3u8"
    },
    naturetime: {
      name: "NATURETIME",
      sourcePage: "https://lovenature.com/",
      streamUrl: "https://amg00090-blueantllc-lovenature-au-samsungau-wggcn.amagi.tv/playlist/amg00090-blueantllc-lovenature-au-samsungau/playlist.m3u8"
    },
    waterbear: {
      name: "WATERBEAR",
      sourcePage: "https://www.waterbear.com/",
      streamUrl: "https://amg01415-waterbearnetwor-waterbear-samsunguk-1h0y8.amagi.tv/playlist/amg01415-waterbearnetwor-waterbear-samsunguk/playlist.m3u8"
    },
    bloombergoriginals: {
      name: "BLOOMBERG ORIGINALS",
      sourcePage: "https://www.bloomberg.com/originals",
      streamUrl: "https://e96a7526.wurl.com/master/f36d25e7e52f1ba8d7e56eb859c636563214f541/UmFrdXRlblRWLWV1X0Jsb29tYmVyZ09yaWdpbmFsc19ITFM/playlist.m3u8"
    },
    docubay: {
      name: "DOCUBAY TV",
      sourcePage: "https://www.docubay.com/",
      streamUrl: "https://cc-mgr91yrk4pehy.akamaized.net/v1/master/3722c60a815c199d9c0ef36c5b73da68a62b09d1/cc-mgr91yrk4pehy/playlist.m3u8"
    },
    terramater: {
      name: "TERRA MATER WILD",
      sourcePage: "https://www.terramater.at/",
      streamUrl: "https://53ff3982.wurl.com/master/f36d25e7e52f1ba8d7e56eb859c636563214f541/UmxheHhUVi1ldV9UZXJyYU1hdGVyV2lsZF9ITFM/playlist.m3u8"
    },
    autentichistory: {
      name: "AUTENTIC HISTORY",
      sourcePage: "https://www.autentic.com/",
      streamUrl: "https://9e754fa707344ccca6d84955c8fcaf36.mediatailor.us-east-1.amazonaws.com/v1/master/44f73ba4d03e9607dcd9bebdcb8494d86964f1d8/RlaxxTV-eu_AutenticHistory/playlist.m3u8"
    },
    adventureearth: {
      name: "ADVENTURE EARTH",
      sourcePage: "https://www.autentic.com/",
      streamUrl: "https://a57e9c69976649b582a8d7604c00e69a.mediatailor.us-east-1.amazonaws.com/v1/master/44f73ba4d03e9607dcd9bebdcb8494d86964f1d8/RlaxxTV-eu_AdventureEarth/playlist.m3u8"
    },
    vicetv: {
      name: "VICE TV",
      sourcePage: "https://www.vicetv.com/",
      streamUrl: "https://vicetv-vicefast1-firetv.amagi.tv/playlist.m3u8"
    },
    getfactual: {
      name: "GET.FACTUAL",
      sourcePage: "https://www.getfactual.tv/",
      streamUrl: "https://d1nhni5l2n8hjt.cloudfront.net/gf.m3u8"
    },
    courttv: {
      name: "COURT TV",
      sourcePage: "https://www.courttv.com/",
      streamUrl: "https://cdn-uw2-prod.tsv2.amagi.tv/linear/amg01438-ewscrippscompan-courttv-tablo/playlist.m3u8"
    },
    crime360: {
      name: "CRIME 360",
      sourcePage: "https://www.aetv.com/",
      streamUrl: "https://94a3e237.wurl.com/master/f36d25e7e52f1ba8d7e56eb859c636563214f541/UmFrdXRlblRWLWV1X0NyaW1lMzYwX0hMUw/playlist.m3u8"
    },
    lawcrime: {
      name: "LAW & CRIME",
      sourcePage: "https://lawandcrime.com/",
      streamUrl: "https://a-cdn.klowdtv.com/live3/law_720p/playlist.m3u8"
    },
    reuters: {
      name: "REUTERS TV",
      sourcePage: "https://www.reuters.com/",
      streamUrl: "https://amg00453-reuters-amg00453c1-rakuten-uk-2110.playouts.now.amagi.tv/playlist/amg00453-reuters-reuters-rakutenuk/playlist.m3u8"
    },
    cbcnews: {
      name: "CBC NEWS",
      sourcePage: "https://www.cbc.ca/news",
      streamUrl: "https://aka-live1050.delivery.roku.com/0c24a9ef-e9c3-485c-bf68-3f1ae5ef3e85/t2-origin/out/v1/live.m3u8"
    },
    scrippsnews: {
      name: "SCRIPPS NEWS",
      sourcePage: "https://www.scrippsnews.com/",
      streamUrl: "https://aka-live1050.delivery.roku.com/a48b72c9-5755-4ede-9dac-9e51e4ca5cc8/t2-origin/out/v1/live.m3u8"
    },
    abcnewsau: {
      name: "ABC NEWS AU",
      sourcePage: "https://www.abc.net.au/news",
      streamUrl: "https://abc-news-dmd-streams-1.akamaized.net/out/v1/701126012d044971b3fa89406a440133/index.m3u8"
    },
    euronewsde: {
      name: "EURONEWS DE",
      sourcePage: "https://de.euronews.com/live",
      streamUrl: "https://575b7833.wurl.com/master/f36d25e7e52f1ba8d7e56eb859c636563214f541/UmxheHhUVi1ldV9FdXJvbmV3c0RldXRzY2hfSExT/playlist.m3u8"
    },
    africanews: {
      name: "AFRICANEWS",
      sourcePage: "https://www.africanews.com/",
      streamUrl: "https://cdn-euronews.akamaized.net/live/eds/africanews-en/25049/index.m3u8"
    },
    arirang: {
      name: "ARIRANG TV",
      sourcePage: "https://www.arirang.com/",
      streamUrl: "https://amdlive-ch04-ctnd-com.akamaized.net/arirang_4ch/smil:arirang_4ch.smil/playlist.m3u8"
    },
    i24news: {
      name: "I24NEWS",
      sourcePage: "https://www.i24news.tv/en",
      streamUrl: "https://hlspackager.akamaized.net/live/DB/i24_ENGLISH/HLS/i24_ENGLISH.m3u8",
      preferHlsJs: true
    },
    wion: {
      name: "WION",
      sourcePage: "https://www.wionews.com/",
      streamUrl: "https://d7x8z4yuq42qn.cloudfront.net/index_7.m3u8"
    },
    skynews: {
      name: "SKY NEWS",
      sourcePage: "https://news.sky.com/watch-live",
      streamUrl: "https://linear901-oo-hls0-prd-gtm.delivery.skycdp.com/17501/sde-fast-skynews/master.m3u8"
    },
    local4plus: {
      name: "LOCAL 4+",
      sourcePage: "https://www.clickondetroit.com/live/",
      streamUrl: "https://pubads.g.doubleclick.net/ssai/event/-2ZiaXcPRBaDmq0dLLnpOQ/master.m3u8"
    },
    dw: {
      name: "DW",
      sourcePage: "https://www.dw.com/en/live-tv/channel-english",
      streamUrl: "https://dwamdstream102.akamaized.net/hls/live/2015525/dwstream102/master.m3u8"
    },
    daserste: {
      name: "DAS ERSTE",
      sourcePage: "https://www.ardmediathek.de/daserste/live/",
      streamUrl: "https://daserste-live.ard-mcdn.de/daserste/live/hls/de/master.m3u8",
      ardGuideId: "Y3JpZDovL2Rhc2Vyc3RlLmRlL2xpdmUvY2xpcC9hYmNhMDdhMy0zNDc2LTQ4NTEtYjE2Mi1mZGU4ZjY0NmQ0YzQ"
    },
    tagesschau: {
      name: "TAGESSCHAU24",
      sourcePage: "https://www.ardmediathek.de/live/Y3JpZDovL2Rhc2Vyc3RlLmRlL3RhZ2Vzc2NoYXUvbGl2ZXN0cmVhbQ",
      streamUrl: "https://tagesschau-live.ard-mcdn.de/tagesschau/live/hls/de/master.m3u8",
      ardGuideId: "Y3JpZDovL2Rhc2Vyc3RlLmRlL3RhZ2Vzc2NoYXUvbGl2ZXN0cmVhbQ"
    },
    br: {
      name: "BR FERNSEHEN",
      sourcePage: "https://www.br.de/mediathek/live",
      streamUrl: "https://mcdn.br.de/br/fs/bfs_nord/hls/de/master.m3u8",
      ardGuideId: "Y3JpZDovL2JyLmRlL0xpdmVzdHJlYW0tQlItTm9yZA",
      preferHlsJs: true
    },
    wdr: {
      name: "WDR",
      sourcePage: "https://www1.wdr.de/fernsehen/livestream/index.html",
      streamUrl: "https://wdrfs247.akamaized.net/hls/live/681509/wdr_msl4_fs247/master.m3u8",
      ardGuideId: "Y3JpZDovL3dkci5kZS9CZWl0cmFnLTA0ZTc1MTM1LTQwNzUtNDljYy05ZjUyLTI3ZDM2MzA1NzQ2Mw"
    },
    ndr: {
      name: "NDR",
      sourcePage: "https://www.ndr.de/fernsehen/livestream/index.html",
      streamUrl: "https://mcdn.ndr.de/ndr/hls/ndr_fs/ndr_hh/master.m3u8",
      ardGuideId: "Y3JpZDovL25kci5kZS9MaXZlc3RyZWFtLU5EUi1IYW1idXJn",
      preferHlsJs: true
    },
    hr: {
      name: "HR-FERNSEHEN",
      sourcePage: "https://www.hr-fernsehen.de/livestream/index.html",
      streamUrl: "https://hrhls.akamaized.net/hls/live/2024525/hrhls/master.m3u8",
      ardGuideId: "Y3JpZDovL2hyLmRlL0xpdmVzdHJlYW0tSFI",
      preferHlsJs: true
    },
    ardalpha: {
      name: "ARD-ALPHA",
      sourcePage: "https://www.ardalpha.de/",
      streamUrl: "https://mcdn.br.de/br/fs/ard_alpha/hls/de/master.m3u8",
      ardGuideId: "Y3JpZDovL2JyLmRlL0xpdmVzdHJlYW0tQVJELUFscGhh",
      preferHlsJs: true
    },
    dokusat: {
      name: "DOKUSAT",
      sourcePage: "https://www.dokusat.de/",
      streamUrl: "https://muc3.iptv-playoutcenter.de/dokusat/dokusat1/playlist.m3u8"
    },
    deluxemusic: {
      name: "DELUXE MUSIC",
      sourcePage: "https://www.deluxemusic.de/",
      streamUrl: "https://sdn-global-live-streaming-packager-cache.3qsdn.com/13456/13456_264_live.m3u8",
      preferHlsJs: true
    },
    deluxedance: {
      name: "DELUXE DANCE",
      sourcePage: "https://www.deluxemusic.de/",
      streamUrl: "https://sdn-global-live-streaming-packager-cache.3qsdn.com/64733/64733_264_live.m3u8",
      preferHlsJs: true
    },
    deluxerap: {
      name: "DELUXE RAP",
      sourcePage: "https://www.deluxemusic.de/",
      streamUrl: "https://sdn-global-live-streaming-packager-cache.3qsdn.com/65183/65183_264_live.m3u8",
      preferHlsJs: true
    },
    orf3: {
      name: "ORF III",
      sourcePage: "https://on.orf.at/",
      streamUrl: "https://orf3.mdn.ors.at/orf/orf3/qxa/manifest.m3u8"
    },
    w24: {
      name: "W24",
      sourcePage: "https://www.w24.at/",
      streamUrl: "https://ms01.w24.at/W24/smil:liveevent.smil/playlist.m3u8"
    },
    r9: {
      name: "R9 AUSTRIA",
      sourcePage: "https://www.r9.at/",
      streamUrl: "https://ms01.w24.at/R9/smil:liveeventR9.smil/playlist.m3u8"
    },
    kronehit: {
      name: "KRONEHIT TV",
      sourcePage: "https://www.kronehit.at/",
      streamUrl: "https://bitcdn-kronehit.bitmovin.com/v2/hls/playlist.m3u8"
    },
    oe3: {
      name: "HITRADIO \u00d63",
      sourcePage: "https://oe3.orf.at/",
      streamUrl: "https://studiocam-oe3.mdn.ors.at/orf/studiocam_oe3/q6a/master.m3u8",
      preferHlsJs: true
    },
    okto: {
      name: "OKTO",
      sourcePage: "https://www.okto.tv/",
      streamUrl: "https://cdn3.wowza.com/1/MHFtazJReW5rOFhP/N2NWNDZ2/hls/live/playlist.m3u8"
    },
    fs1: {
      name: "FS1 SALZBURG",
      sourcePage: "https://fs1.tv/",
      streamUrl: "https://stream.fs1.tv/hls/webstream.m3u8"
    },
    france24: {
      name: "FRANCE 24",
      sourcePage: "https://www.france24.com/en/live",
      streamUrl: "https://live.france24.com/hls/live/2037218/F24_EN_HI_HLS/master_5000.m3u8"
    },
    bloomberg: {
      name: "BLOOMBERG",
      sourcePage: "https://www.bloomberg.com/live",
      streamUrl: "https://www.bloomberg.com/media-manifest/streams/phoenix-us.m3u8"
    },
    yahoofinance: {
      name: "YAHOO FINANCE",
      sourcePage: "https://www.youtube.com/@YahooFinance/live",
      youtubeLivePageUrl: "https://www.youtube.com/@YahooFinance/live",
      youtubeVideoId: "KQp-e_XQnDE"
    },
    euronews: {
      name: "EURONEWS",
      sourcePage: "https://www.euronews.com/live",
      streamUrl: "https://cdn-euronews.akamaized.net/live/eds/euronews-en/25019/index.m3u8"
    },
    nhkworld: {
      name: "NHK WORLD",
      sourcePage: "https://www3.nhk.or.jp/nhkworld/en/live/",
      streamUrl: "https://media-tyo.hls.nhkworld.jp/hls/w/live/index_1M.m3u8",
      preferHlsJs: true
    },
    foxweather: {
      name: "FOX WEATHER",
      sourcePage: "https://www.foxweather.com/live",
      streamUrl: "https://247wlive.foxweather.com/stream/index.m3u8"
    },
    foxnewsradio: {
      name: "FOX NEWS RADIO",
      sourcePage: "https://www.foxbusiness.com/video/5599024308001",
      streamUrl: "https://radiovid.foxnews.com/hls/live/661547/RADIOVID/index.m3u8"
    },
    ytaljazeera: {
      name: "AL JAZEERA",
      sourcePage: "https://www.youtube.com/watch?v=gCNeDWCI0vo",
      youtubeVideoId: "gCNeDWCI0vo"
    },
    yttrtworld: {
      name: "TRT WORLD",
      sourcePage: "https://www.youtube.com/@TRTWorld/live",
      youtubeLivePageUrl: "https://www.youtube.com/@TRTWorld/live",
      youtubeVideoId: "inJSphFFhaw"
    },
    ytcna: {
      name: "CNA",
      sourcePage: "https://www.youtube.com/watch?v=XWq5kBlakcQ",
      youtubeVideoId: "XWq5kBlakcQ"
    },
    ytlivenowfox: {
      name: "LIVENOW FOX",
      sourcePage: "https://www.youtube.com/@livenowfox/live",
      youtubeLivePageUrl: "https://www.youtube.com/@livenowfox/live",
      youtubeVideoId: "YbWyC2BHti0"
    },
    ytcnbcmarathon: {
      name: "CNBC MARATHON",
      sourcePage: "https://www.youtube.com/watch?v=9NyxcX3rhQs",
      youtubeVideoId: "9NyxcX3rhQs"
    },
    ytcnbctv18: {
      name: "CNBC TV18",
      sourcePage: "https://www.youtube.com/watch?v=1_Ih0JYmkjI",
      youtubeVideoId: "1_Ih0JYmkjI"
    },
    ytlivenowfox247: {
      name: "LIVENOW FOX 24/7",
      sourcePage: "https://www.youtube.com/watch?v=C96oohpWBGw",
      youtubeVideoId: "C96oohpWBGw"
    },
    ytfoxnewsevent: {
      name: "FOX NEWS EVENT",
      sourcePage: "https://www.youtube.com/@FoxNews/live",
      youtubeLivePageUrl: "https://www.youtube.com/@FoxNews/live",
      youtubeVideoId: "4w7XZNjY93s",
      youtubeLiveCandidateLimit: 8
    },
    ytfoxla: {
      name: "FOX 11 LA",
      sourcePage: "https://www.youtube.com/watch?v=8u8pQ_uLGjo",
      youtubeVideoId: "8u8pQ_uLGjo"
    }
  };
  var channelOrder = [
    // Slovak & Czech Main (JOJ, Markiza, STVR, TA3, CNN Prima, CT)
    "joj",
    "plus",
    "jojkrimi",
    "joj24",
    "markiza",
    "doma",
    "dajto",
    "markizakrimi",
    "markizaklasik",
    "stvr1",
    "stvr2",
    "stvrsport",
    "stvr24",
    "ta3",
    "cnnprima",
    "ctd",
    "ct1",
    "ct2",
    "ct24",
    "ctsport",
    "ctart",
    // Sports (International)
    "redbulltv",
    "nbcsports",
    "yachtingtv",
    // Documentaries (Nature, Science/History, General) & True Crime / Court
    "lovenature",
    "naturetime",
    "terramater",
    "waterbear",
    "adventureearth",
    "curiositynow",
    "autentichistory",
    "getfactual",
    "bloombergoriginals",
    "documentaryplus",
    "docubay",
    "vicetv",
    "dateline",
    "courttv",
    "crime360",
    "lawcrime",
    // News (US, International) & Business/Finance
    "abcnews",
    "abc7ny",
    "abc7la",
    "abc10sd",
    "cbsnews",
    "nbcnews",
    "todayallday",
    "scrippsnews",
    "local4plus",
    "ytfoxla",
    "ytlivenowfox",
    "ytlivenowfox247",
    "ytfoxnewsevent",
    "foxnewsradio",
    "skynews",
    "reuters",
    "cbcnews",
    "abcnewsau",
    "dw",
    "france24",
    "euronews",
    "nhkworld",
    "ytaljazeera",
    "yttrtworld",
    "ytcna",
    "africanews",
    "arirang",
    "i24news",
    "wion",
    "bloomberg",
    "yahoofinance",
    "ytcnbcmarathon",
    "ytcnbctv18",
    // Weather
    "accuweather",
    "weathernation",
    "foxweather",
    // Music
    "senzi",
    "ocko",
    "ockostar",
    "ockoexpres",
    "retromusic",
    "deluxemusic",
    "deluxedance",
    "deluxerap",
    "kronehit",
    "oe3",
    // Slovak & Czech Regional, Specialty & Kids
    "tvlux",
    "tvba",
    "central",
    "tv8",
    "tvruzinov",
    "tvpanorama",
    "tvdk",
    "mtr",
    "lifetv",
    "tvliptov",
    "ducktv",
    "tvnoe",
    "tvnoeplus",
    "vctv",
    "polartv",
    "tvbrno1",
    "plzentv",
    "jihoceskatv",
    "mnautv",
    // German & Austrian
    "daserste",
    "tagesschau",
    "br",
    "wdr",
    "ndr",
    "hr",
    "ardalpha",
    "euronewsde",
    "dokusat",
    "orf3",
    "w24",
    "r9",
    "okto",
    "fs1"
  ];

  var localGuideSources = [
    {
      channelKey: "jojkrimi",
      url: "https://tv-program.aktuality.sk/stanica/joj-krimi/",
      parser: "aktuality"
    },
    {
      channelKey: "tvlux",
      url: "https://tv-program.aktuality.sk/stanica/lux/",
      parser: "aktuality"
    },
    {
      channelKey: "tvba",
      url: "https://www.tvbratislava.sk/livestream/",
      parser: "tvbratislava"
    },
    {
      channelKey: "orf3",
      url: "https://tv.orf.at/program/orf3/index.html",
      parser: "orf"
    },
    {
      channelKey: "w24",
      url: "https://www.w24.at/Programm/Heute",
      parser: "w24"
    },
    {
      channelKey: "dokusat",
      url: "https://www.dokusat.de/tv-programm",
      parser: "dokusat"
    },
    {
      channelKey: "okto",
      url: "https://www.okto.tv/de/tv/",
      parser: "okto"
    },
    {
      channelKey: "fs1",
      url: "https://fs1.tv/programm/",
      parser: "fs1"
    }
  ];
  var stvrGuideChannels = {
    "1": "stvr1",
    "2": "stvr2",
    "3": "stvr24",
    "15": "stvrsport"
  };
  var markizaGuideChannels = {
    markiza: "markiza",
    doma: "doma",
    dajto: "dajto",
    krimi: "markizakrimi",
    klasik: "markizaklasik"
  };
  var continuousProgrammeByChannel = {
    abcnews: "ABC News Live",
    abc7ny: "ABC7 New York Eyewitness News",
    abc7la: "ABC7 Los Angeles Eyewitness News",
    abc10sd: "ABC 10News San Diego",
    accuweather: "AccuWeather NOW",
    weathernation: "WeatherNation Live",
    cbsnews: "CBS News 24/7",
    nbcnews: "NBC News NOW",
    nbcsports: "NBC Sports NOW",
    dateline: "Dateline 24/7",
    todayallday: "TODAY All Day",
    redbulltv: "Red Bull TV Live",
    lovenature: "Love Nature 4K Documentaries",
    curiositynow: "Curiosity NOW Science & History",
    documentaryplus: "Documentary+ Feature Docs",
    naturetime: "NatureTime Wildlife",
    waterbear: "WaterBear Planet Documentaries",
    bloombergoriginals: "Bloomberg Originals",
    docubay: "DocuBay Global Documentaries",
    terramater: "Terra Mater WILD (DE)",
    autentichistory: "Autentic History",
    adventureearth: "Adventure Earth",
    vicetv: "VICE TV Documentaries",
    getfactual: "Get.factual Documentaries",
    courttv: "Court TV Live",
    crime360: "Crime 360 True Crime",
    lawcrime: "Law & Crime Network",
    reuters: "Reuters TV World News",
    cbcnews: "CBC News Network",
    scrippsnews: "Scripps News Live",
    abcnewsau: "ABC News Australia",
    euronewsde: "Euronews Deutsch",
    africanews: "Africanews English",
    arirang: "Arirang TV World",
    i24news: "i24NEWS English",
    wion: "WION World News",
    ducktv: "ducktv Live",
    ocko: "\u00d3\u010dko Music TV",
    ockostar: "\u00d3\u010dko Star",
    ockoexpres: "\u00d3\u010dko Expres",
    mnautv: "M\u0148au TV",
    yachtingtv: "Yachting TV",
    deluxedance: "Deluxe Dance by Kontor",
    deluxerap: "Deluxe Rap",
    kronehit: "Kronehit TV Live",
    oe3: "Hitradio \u00d63 Studio Cam",
    skynews: "Sky News Live",
    local4plus: "Local 4+ Stream",
    dw: "DW News",
    france24: "France 24 English",
    bloomberg: "Bloomberg Television",
    yahoofinance: "Yahoo Finance Live",
    euronews: "Euronews Live",
    nhkworld: "NHK World-Japan",
    foxweather: "Fox Weather Live",
    foxnewsradio: "Fox News Radio Live",
    ytaljazeera: "Al Jazeera English Live",
    yttrtworld: "TRT World Live",
    ytcna: "CNA Live",
    ytlivenowfox: "LiveNOW from FOX",
    ytcnbcmarathon: "CNBC Marathon",
    ytcnbctv18: "CNBC TV18",
    ytlivenowfox247: "LiveNOW from FOX 24/7",
    ytfoxnewsevent: "Fox News Event",
    ytfoxla: "FOX 11 Los Angeles"
  };

  var uiByChannel = {
    joj: { mark: "JOJ", color: "#e63946", provider: "JOJ", quality: "1080p", epgId: "JOJ.cz" },
    plus: { mark: "+", color: "#43c628", provider: "JOJ", quality: "1080p", epgId: "JOJPLUS.cz" },
    jojkrimi: { mark: "KR", color: "#f0b418", provider: "JOJ", quality: "1080p" },
    joj24: { mark: "24", color: "#3b5bdb", provider: "JOJ", quality: "1080p", epgId: "JOJ24.cz" },
    markiza: { mark: "M", color: "#2563eb", provider: "Markiza", quality: "640p", epgId: "MARK\u00cdZA.cz" },
    doma: { mark: "DM", color: "#eeb448", provider: "Markiza", quality: "640p", epgId: "DOMA.cz" },
    dajto: { mark: "DJ", color: "#28c748", provider: "Markiza", quality: "640p", epgId: "DAJTO.cz" },
    markizakrimi: { mark: "MK", color: "#d62828", provider: "Markiza", quality: "576p", epgId: "MARKIZA_KRIMI.cz" },
    markizaklasik: { mark: "KL", color: "#e88c24", provider: "Markiza", quality: "576p" },
    ta3: { mark: "TA3", color: "#e02826", provider: "News", quality: "720p", epgId: "TA3.cz" },
    tvlux: { mark: "LUX", color: "#d4a843", provider: "Slovak", quality: "720p" },
    tvba: { mark: "BA", color: "#4263eb", provider: "Local", quality: "1080p" },
    central: { mark: "CE", color: "#dfc118", provider: "Local", quality: "540p" },
    tv8: { mark: "8", color: "#9775fa", provider: "Local", quality: "360p", epgId: "TVOSEM.cz" },
    tvruzinov: { mark: "RU", color: "#c23b56", provider: "Local", quality: "1080p" },
    tvpanorama: { mark: "PA", color: "#3b5bdb", provider: "Local", quality: "1080p" },
    tvdk: { mark: "DK", color: "#d63333", provider: "Local", quality: "1080p" },
    ducktv: { mark: "DK", color: "#e5c817", provider: "Kids", quality: "720p" },
    senzi: { mark: "SZ", color: "#c7ad3c", provider: "Music", quality: "720p", epgId: "SENZITV.cz" },
    mtr: { mark: "MTR", color: "#e62626", provider: "Local", quality: "1080p" },
    lifetv: { mark: "LF", color: "#e0314b", provider: "Slovak", quality: "1080p" },
    tvliptov: { mark: "LI", color: "#1c82e3", provider: "Local", quality: "1080p" },
    stvr1: { mark: "1", color: "#d92638", provider: "STVR", quality: "480p", epgId: "JEDNOTKA.cz" },
    stvr2: { mark: "2", color: "#7b4ce2", provider: "STVR", quality: "480p", epgId: "DVOJKA.cz" },
    stvrsport: { mark: "SP", color: "#1fcab5", provider: "STVR", quality: "720p" },
    stvr24: { mark: "24", color: "#3867d6", provider: "STVR", quality: "480p", epgId: "STVR24.cz" },
    cnnprima: { mark: "CNN", color: "#d62828", provider: "Prima", quality: "360p", epgId: "CNNPRIMANEWS.cz" },
    tvnoe: { mark: "NOE", color: "#28c758", provider: "Czech", quality: "720p", epgId: "TVNOE.cz" },
    tvnoeplus: { mark: "N+", color: "#5c9ce6", provider: "Czech", quality: "720p" },
    ocko: { mark: "\u00d3\u010c", color: "#e62638", provider: "Music", quality: "540p", epgId: "\u00d3\u010cKO.cz" },
    ockostar: { mark: "OS", color: "#eda412", provider: "Music", quality: "540p", epgId: "\u00d3\u010cKOSTAR.cz" },
    ockoexpres: { mark: "OE", color: "#9aa6b2", provider: "Music", quality: "540p", epgId: "\u00d3\u010cKOEXPRES.cz" },
    vctv: { mark: "V1", color: "#1dcdcd", provider: "Local", quality: "1080p", epgId: "V1.cz" },
    retromusic: { mark: "RM", color: "#2dabbd", provider: "Music", quality: "576p", epgId: "RETROMUSICTV.cz" },
    mnautv: { mark: "MN", color: "#f25483", provider: "Czech", quality: "1080p", epgId: "M\u0147AU.cz" },
    yachtingtv: { mark: "YT", color: "#3b65d4", provider: "Sports", quality: "1080p" },
    polartv: { mark: "PO", color: "#1c92e3", provider: "Local", quality: "1080p", epgId: "POLAR.cz" },
    tvbrno1: { mark: "B1", color: "#df2020", provider: "Local", quality: "1080p" },
    plzentv: { mark: "PL", color: "#d9262c", provider: "Local", quality: "1080p" },
    jihoceskatv: { mark: "JT", color: "#d63348", provider: "Local", quality: "1080p" },
    abcnews: { mark: "ABC", color: "#3b82f6", provider: "US News", quality: "720p" },
    abc7ny: { mark: "NY7", color: "#3b82f6", provider: "YouTube", quality: "1080p" },
    abc7la: { mark: "LA7", color: "#3b82f6", provider: "YouTube", quality: "1080p" },
    abc10sd: { mark: "SD10", color: "#3b82f6", provider: "US Local", quality: "1080p" },
    accuweather: { mark: "AW", color: "#e85928", provider: "Weather", quality: "1080p" },
    weathernation: { mark: "WN", color: "#3884d6", provider: "Weather", quality: "1080p" },
    cbsnews: { mark: "CBS", color: "#4285f4", provider: "US News", quality: "720p" },
    nbcnews: { mark: "NBC", color: "#2b78e4", provider: "US News", quality: "1080p" },
    nbcsports: { mark: "NBS", color: "#eab308", provider: "Sports", quality: "1080p" },
    dateline: { mark: "DL", color: "#4c74b8", provider: "True Crime", quality: "1080p" },
    todayallday: { mark: "TAD", color: "#eb6b38", provider: "US News", quality: "1080p" },
    redbulltv: { mark: "RB", color: "#e01a52", provider: "Sports", quality: "1080p" },
    lovenature: { mark: "LN", color: "#ff6c5a", provider: "Docu", quality: "4K" },
    curiositynow: { mark: "CN", color: "#f28522", provider: "Docu", quality: "1080p" },
    documentaryplus: { mark: "D+", color: "#9aa6b2", provider: "Docu", quality: "1080p" },
    naturetime: { mark: "NT", color: "#22a8d8", provider: "Docu", quality: "1080p" },
    waterbear: { mark: "WB", color: "#22b8cf", provider: "Docu", quality: "1080p" },
    bloombergoriginals: { mark: "BO", color: "#a6b1bc", provider: "Docu", quality: "1080p" },
    docubay: { mark: "DB", color: "#e62e2e", provider: "Docu", quality: "1080p" },
    terramater: { mark: "TM", color: "#34b5a3", provider: "Docu DE", quality: "1080p" },
    autentichistory: { mark: "AH", color: "#dc2626", provider: "Docu", quality: "1080p" },
    adventureearth: { mark: "AE", color: "#40c057", provider: "Docu", quality: "1080p" },
    vicetv: { mark: "VC", color: "#b0bac5", provider: "Docu", quality: "1080p" },
    getfactual: { mark: "GF", color: "#1c94e0", provider: "Docu", quality: "720p" },
    courttv: { mark: "CTV", color: "#e62632", provider: "Crime", quality: "1080p" },
    crime360: { mark: "360", color: "#e8d624", provider: "Crime", quality: "720p" },
    lawcrime: { mark: "L&C", color: "#2f6bd8", provider: "Crime", quality: "720p" },
    reuters: { mark: "RT", color: "#f08a18", provider: "News", quality: "1080p" },
    cbcnews: { mark: "CBC", color: "#e62626", provider: "News", quality: "1080p" },
    scrippsnews: { mark: "SN", color: "#2563eb", provider: "News", quality: "720p" },
    abcnewsau: { mark: "AU", color: "#2b78e4", provider: "News", quality: "720p" },
    euronewsde: { mark: "EU", color: "#1c84ed", provider: "News DE", quality: "720p" },
    africanews: { mark: "AN", color: "#e6d819", provider: "News", quality: "720p" },
    arirang: { mark: "AR", color: "#e62652", provider: "News", quality: "1080p", epgId: "ARIRANG.cz" },
    i24news: { mark: "i24", color: "#1c82e3", provider: "News", quality: "1080p" },
    wion: { mark: "WN", color: "#efd230", provider: "News", quality: "Live" },
    skynews: { mark: "SKY", color: "#e01a22", provider: "News", quality: "1080p", epgId: "SKYNEWS.cz" },
    local4plus: { mark: "4+", color: "#eb4d4b", provider: "US Local", quality: "720p" },
    dw: { mark: "DW", color: "#1c82e3", provider: "News", quality: "1080p", epgId: "DEUTSCHEWELLE.cz" },
    daserste: { mark: "1", color: "#2b62e0", provider: "ARD", quality: "1080p" },
    tagesschau: { mark: "TS", color: "#1c78e3", provider: "ARD", quality: "720p" },
    br: { mark: "BR", color: "#1c78ed", provider: "ARD", quality: "1080p" },
    wdr: { mark: "WDR", color: "#1c92e3", provider: "ARD", quality: "720p" },
    ndr: { mark: "NDR", color: "#356fd4", provider: "ARD", quality: "1080p" },
    hr: { mark: "HR", color: "#18b0de", provider: "ARD", quality: "1080p" },
    ardalpha: { mark: "AL", color: "#e0622b", provider: "ARD", quality: "1080p" },
    dokusat: { mark: "DS", color: "#40c057", provider: "German", quality: "1080p" },
    deluxemusic: { mark: "DM", color: "#dc2626", provider: "Music", quality: "720p", epgId: "DELUXEMUSIC.cz" },
    deluxedance: { mark: "DD", color: "#a636c4", provider: "Music", quality: "1080p" },
    deluxerap: { mark: "DR", color: "#d8a848", provider: "Music", quality: "1080p" },
    orf3: { mark: "O3", color: "#e62632", provider: "Austria", quality: "720p" },
    w24: { mark: "W24", color: "#dc2626", provider: "Austria", quality: "720p" },
    r9: { mark: "R9", color: "#d92626", provider: "Austria", quality: "720p" },
    kronehit: { mark: "KH", color: "#2b7cd3", provider: "Music", quality: "1080p" },
    oe3: { mark: "\u00d63", color: "#2570e0", provider: "Austria", quality: "720p" },
    okto: { mark: "OK", color: "#40c057", provider: "Austria", quality: "1080p" },
    fs1: { mark: "FS1", color: "#46c9c9", provider: "Austria", quality: "720p" },
    france24: { mark: "F24", color: "#18a8e3", provider: "News", quality: "1080p" },
    bloomberg: { mark: "BBG", color: "#b0bac5", provider: "Business", quality: "1080p", epgId: "BLOOMBERG.cz" },
    yahoofinance: { mark: "YF", color: "#14d8bd", provider: "Business", quality: "1080p" },
    euronews: { mark: "EU", color: "#1c82e3", provider: "News", quality: "720p", epgId: "EURONEWS.cz" },
    nhkworld: { mark: "NHK", color: "#e0202b", provider: "News", quality: "1080p" },
    foxweather: { mark: "FOX", color: "#2292d8", provider: "Weather", quality: "720p" },
    foxnewsradio: { mark: "FNR", color: "#d92638", provider: "US News", quality: "720p" },
    ytaljazeera: { mark: "AJ", color: "#d4a038", provider: "YouTube", quality: "1080p", epgId: "ALJAZEERA.cz" },
    yttrtworld: { mark: "TRT", color: "#18b0d4", provider: "YouTube", quality: "1080p" },
    ytcna: { mark: "CNA", color: "#e0242c", provider: "YouTube", quality: "1080p" },
    ytlivenowfox: { mark: "LNF", color: "#2f6bd8", provider: "YouTube", quality: "720p" },
    ytcnbcmarathon: { mark: "CNBC", color: "#1c82e3", provider: "YouTube", quality: "1080p" },
    ytcnbctv18: { mark: "TV18", color: "#d62838", provider: "YouTube", quality: "1080p" },
    ytlivenowfox247: { mark: "LNF", color: "#2f6bd8", provider: "YouTube", quality: "720p60" },
    ytfoxnewsevent: { mark: "FOX", color: "#2f6bd8", provider: "YouTube", quality: "Live" },
    ytfoxla: { mark: "LA", color: "#e0242c", provider: "YouTube", quality: "720p60" },
    ct1: { mark: "CT1", color: "#e62632", provider: "Czech TV", quality: "1080p", epgId: "\u010cT1.cz" },
    ct2: { mark: "CT2", color: "#f09a1a", provider: "Czech TV", quality: "1080p", epgId: "\u010cT2.cz" },
    ct24: { mark: "24", color: "#1ca8e8", provider: "Czech TV", quality: "1080p", epgId: "CT24.cz" },
    ctsport: { mark: "SP", color: "#43c628", provider: "Czech TV", quality: "1080p", epgId: "\u010cTsport.cz" },
    ctd: { mark: "D", color: "#f07c19", provider: "Czech TV", quality: "1080p", epgId: "CTD.cz" },
    ctart: { mark: "ART", color: "#9aa6b2", provider: "Czech TV", quality: "1080p", epgId: "CTart.cz" }
  };

  function escapeHtml(value) {
    return String(value || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function xmlDecode(value) {
    return String(value || "")
      .replace(/&#(\d+);/g, function (match, code) {
        return String.fromCharCode(parseInt(code, 10));
      })
      .replace(/&#x([0-9a-f]+);/gi, function (match, code) {
        return String.fromCharCode(parseInt(code, 16));
      })
      .replace(/&quot;/g, "\"")
      .replace(/&apos;/g, "'")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&amp;/g, "&");
  }


  function padNumber(value) {
    return value < 10 ? "0" + value : String(value);
  }

  function errorMessage(body) {
    if (!body) {
      return "";
    }

    if (body.error && body.error.message) {
      return body.error.message;
    }

    if (body.result && body.result.error && body.result.error.message) {
      return body.result.error.message;
    }

    return "";
  }


  function uiForChannel(channelKey) {
    return uiByChannel[channelKey] || {
      mark: (channels[channelKey] && channels[channelKey].name || "TV").slice(0, 3),
      color: "#1fb7a6",
      provider: "Live",
      quality: "Live"
    };
  }

  function logoPathForChannel(channelKey) {
    if (channelKey.indexOf("abc") === 0 && channelKey !== "abcnewsau") {
      return "assets/logos/abcnews.png";
    }
    if (channelKey.indexOf("yt") === 0 && channels[channelKey.slice(2)]) {
      return "assets/logos/" + channelKey.slice(2) + ".png";
    }

    return "assets/logos/" + channelKey + ".png";
  }


  function postJson(url, payload, headers, onSuccess, onError) {
    var xhr = new XMLHttpRequest();
    var settled = false;

    function finishOk(body) {
      if (settled) {
        return;
      }
      settled = true;
      onSuccess(body);
    }

    function finishErr(error) {
      if (settled) {
        return;
      }
      settled = true;
      onError(error);
    }

    xhr.open("POST", url, true);
    xhr.timeout = requestTimeoutMs;
    xhr.setRequestHeader("Content-Type", "application/json");

    Object.keys(headers || {}).forEach(function (key) {
      xhr.setRequestHeader(key, headers[key]);
    });

    xhr.onreadystatechange = function () {
      var body;
      if (xhr.readyState !== 4 || settled) {
        return;
      }

      if (xhr.status === 0) {
        finishErr(new Error("Network error"));
        return;
      }

      try {
        body = xhr.responseText ? JSON.parse(xhr.responseText) : {};
      } catch (error) {
        finishErr(new Error("Invalid server response"));
        return;
      }

      if (xhr.status >= 200 && xhr.status < 300) {
        finishOk(body);
        return;
      }

      finishErr(new Error(errorMessage(body) || ("HTTP " + xhr.status)));
    };

    xhr.onerror = function () {
      finishErr(new Error("Network error"));
    };

    xhr.ontimeout = function () {
      finishErr(new Error("Request timed out"));
    };

    xhr.send(JSON.stringify(payload));
  }

  function postJsonAsText(url, payload, onSuccess, onError) {
    var xhr = new XMLHttpRequest();
    var settled = false;

    function finishOk(body) {
      if (settled) {
        return;
      }
      settled = true;
      onSuccess(body);
    }

    function finishErr(error) {
      if (settled) {
        return;
      }
      settled = true;
      onError(error);
    }

    xhr.open("POST", url, true);
    xhr.timeout = requestTimeoutMs;
    // YouTube's player API accepts JSON as text/plain and rejects CORS preflight.
    xhr.setRequestHeader("Content-Type", "text/plain;charset=UTF-8");

    xhr.onreadystatechange = function () {
      var body;
      if (xhr.readyState !== 4 || settled) {
        return;
      }

      if (xhr.status === 0) {
        finishErr(new Error("Network error"));
        return;
      }

      try {
        body = xhr.responseText ? JSON.parse(xhr.responseText) : {};
      } catch (error) {
        finishErr(new Error("Invalid server response"));
        return;
      }

      if (xhr.status >= 200 && xhr.status < 300) {
        finishOk(body);
        return;
      }

      finishErr(new Error(errorMessage(body) || ("HTTP " + xhr.status)));
    };

    xhr.onerror = function () {
      finishErr(new Error("Network error"));
    };

    xhr.ontimeout = function () {
      finishErr(new Error("Request timed out"));
    };

    xhr.send(JSON.stringify(payload));
  }

  function getText(url, onSuccess, onError) {
    var xhr = new XMLHttpRequest();
    var settled = false;

    function finishOk(text) {
      if (settled) {
        return;
      }
      settled = true;
      onSuccess(text);
    }

    function finishErr(error) {
      if (settled) {
        return;
      }
      settled = true;
      onError(error);
    }

    xhr.open("GET", url, true);
    xhr.timeout = requestTimeoutMs;

    xhr.onreadystatechange = function () {
      if (xhr.readyState !== 4 || settled) {
        return;
      }

      if (xhr.status >= 200 && xhr.status < 300) {
        finishOk(xhr.responseText || "");
        return;
      }

      finishErr(new Error(xhr.status === 0 ? "Network error" : ("HTTP " + xhr.status)));
    };

    xhr.onerror = function () {
      finishErr(new Error("Network error"));
    };

    xhr.ontimeout = function () {
      finishErr(new Error("Request timed out"));
    };

    xhr.send();
  }

  function getJson(url, onSuccess, onError) {
    getText(url, function (text) {
      try {
        onSuccess(JSON.parse(text));
      } catch (error) {
        onError(new Error("Invalid server response"));
      }
    }, onError);
  }


  Telka.requestTimeoutMs = requestTimeoutMs;
  Telka.castServerUrl = castServerUrl;
  Telka.epgGuideUrl = epgGuideUrl;
  Telka.weatherUrl = weatherUrl;
  Telka.worldWeatherCities = worldWeatherCities;
  Telka.channels = channels;
  Telka.channelOrder = channelOrder;
  Telka.localGuideSources = localGuideSources;
  Telka.stvrGuideChannels = stvrGuideChannels;
  Telka.markizaGuideChannels = markizaGuideChannels;
  Telka.continuousProgrammeByChannel = continuousProgrammeByChannel;
  Telka.uiByChannel = uiByChannel;

  Telka.util = {
    escapeHtml: escapeHtml,
    xmlDecode: xmlDecode,
    padNumber: padNumber,
    errorMessage: errorMessage,
    uiForChannel: uiForChannel,
    logoPathForChannel: logoPathForChannel
  };

  Telka.net = {
    postJson: postJson,
    postJsonAsText: postJsonAsText,
    getText: getText,
    getJson: getJson
  };
}());
