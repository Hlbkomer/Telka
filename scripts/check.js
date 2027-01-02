const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const jsModules = [
  "js/channels.js",
  "js/guide.js",
  "js/player.js",
  "js/app.js"
];
const required = [
  "config.xml",
  "icon.png",
  "index.html",
  "css/app.css",
  "js/hls.min.js",
  "js/dash.all.min.js",
  ...jsModules
];

for (const file of required) {
  const fullPath = path.join(root, file);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Missing ${file}`);
  }
}

for (const file of jsModules) {
  const source = fs.readFileSync(path.join(root, file), "utf8");
  new Function(source);
  for (const [label, pattern] of [
    ["optional chaining (?.)", /\?\.[A-Za-z_$]/],
    ["nullish coalescing (??)", /\?\?/],
    ["globalThis", /\bglobalThis\b/]
  ]) {
    if (pattern.test(source)) {
      throw new Error(`${file} uses Chromium 63-incompatible syntax: ${label}`);
    }
  }
}

const config = fs.readFileSync(path.join(root, "config.xml"), "utf8");
for (const token of ["jojplayer1.JOJPlayer", "package=\"jojplayer1\"", "tizen:profile name=\"tv\"", "<name>Telka</name>"]) {
  if (!config.includes(token)) {
    throw new Error(`config.xml missing ${token}`);
  }
}

const channelsJs = fs.readFileSync(path.join(root, "js/channels.js"), "utf8");
function extractBlock(name) {
  const match = channelsJs.match(new RegExp(`var ${name} = ([\\{\\[][\\s\\S]*?\\n  [\\}\\]]);`));
  if (!match) {
    throw new Error(`Could not locate ${name} in js/channels.js`);
  }
  return new Function(`return (${match[1]});`)();
}

const channels = extractBlock("channels");
const channelOrder = extractBlock("channelOrder");
const uiByChannel = extractBlock("uiByChannel");
const channelKeys = new Set(Object.keys(channels));
const orderSet = new Set(channelOrder);

if (orderSet.size !== channelOrder.length) {
  throw new Error("Duplicate entries found in channelOrder");
}
for (const key of channelOrder) {
  if (!channelKeys.has(key)) {
    throw new Error(`channelOrder references unknown channel: ${key}`);
  }
  if (!uiByChannel[key]) {
    throw new Error(`uiByChannel missing entry for: ${key}`);
  }
}
for (const key of channelKeys) {
  if (!orderSet.has(key)) {
    throw new Error(`Channel defined in channels but omitted from channelOrder: ${key}`);
  }
}

const appCss = fs.readFileSync(path.join(root, "css/app.css"), "utf8");
if (/\binset\s*:/.test(appCss)) {
  throw new Error("css/app.css uses inset: which is unsupported on Tizen 5.0 / Chromium 63");
}

const indexHtml = fs.readFileSync(path.join(root, "index.html"), "utf8");
if (/<video\b[^>]*\bcontrols\b/i.test(indexHtml)) {
  throw new Error("index.html <video> should not have controls attribute (causes Chromium startup scrubber flash)");
}

const popupJsPath = path.join(root, "safari-extension/web/popup.js");
if (fs.existsSync(popupJsPath)) {
  new Function(fs.readFileSync(popupJsPath, "utf8"));
}

console.log(`Telka checks passed (${channelOrder.length} channels).`);
