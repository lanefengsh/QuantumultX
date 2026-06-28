/*
Bilibili Accelerator for Quantumult X
将 B 站 playurl 返回中的慢 CDN / 海外 PCDN 地址改写为指定 CDN。
*/

const TARGET_HOST = "upos-sz-mirrorcos.bilivideo.com";

// 如果你想强制全部 bilivideo CDN 都改写，改成 true
const FORCE_ALL_BILI_CDN = false;

// 如果你想连 akamai 也改写，改成 true
const REWRITE_AKAMAI = false;

const MEDIA_RE = /\.(m4s|mp4|flv|m3u8)(?:$|[?#])/i;
const IP_RE = /^(?:\d{1,3}\.){3}\d{1,3}$/;
const XY_MCDN_RE = /^xy(?:\d+x){3}\d+xy\.mcdn\.bilivideo\.(?:cn|com|net)$/i;

function hasBiliSignal(value) {
  return typeof value === "string" &&
    (
      value.includes("bilivideo") ||
      value.includes("akamaized.net") ||
      value.includes("szbdyd.com") ||
      value.includes("/upgcxcode/") ||
      value.includes("/v1/resource/")
    );
}

function parseUrl(value) {
  if (!hasBiliSignal(value)) return null;

  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url;
  } catch (e) {
    return null;
  }
}

function isMediaUrl(url) {
  return MEDIA_RE.test(url.pathname + url.search) ||
    url.pathname.startsWith("/upgcxcode/") ||
    url.pathname.startsWith("/v1/resource/");
}

function isMcdnHost(hostname) {
  return /\.mcdn\.bilivideo\.(?:cn|com|net)$/i.test(hostname);
}

function isPcdnHost(url) {
  return IP_RE.test(url.hostname) ||
    XY_MCDN_RE.test(url.hostname) ||
    isMcdnHost(url.hostname);
}

function isBiliCdnHost(hostname) {
  return hostname.endsWith(".bilivideo.com") ||
    hostname.endsWith(".bilivideo.cn") ||
    hostname.endsWith(".bilivideo.net") ||
    hostname.endsWith(".akamaized.net");
}

function isSlowHost(url) {
  const hostname = url.hostname.toLowerCase();

  if (isPcdnHost(url)) return true;
  if (hostname.endsWith(".szbdyd.com")) return true;

  if (
    hostname.includes("mirroraliov") ||
    hostname.includes("mirrorcosov") ||
    hostname.includes("mirrorhwov")
  ) {
    return true;
  }

  if (REWRITE_AKAMAI && hostname.endsWith(".akamaized.net")) return true;

  return false;
}

function cleanHost(host) {
  return String(host || "")
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/.*$/, "");
}

function replaceHost(url, host) {
  const next = new URL(url.toString());
  next.protocol = "https:";
  next.host = cleanHost(host);
  if (!cleanHost(host).includes(":")) next.port = "";
  return next.toString();
}

function rewriteUrl(value) {
  const original = String(value || "");
  const url = parseUrl(original);

  if (!url || !isMediaUrl(url)) return original;

  if (url.hostname.endsWith(".szbdyd.com")) {
    const source = url.searchParams.get("xy_usource");
    if (source) return replaceHost(url, source);
  }

  if (isSlowHost(url) || (FORCE_ALL_BILI_CDN && isBiliCdnHost(url.hostname))) {
    return replaceHost(url, TARGET_HOST);
  }

  return original;
}

function rewriteObject(value, depth, seen) {
  depth = depth || 0;
  seen = seen || new WeakSet();

  if (value == null || depth > 20) return value;

  if (typeof value === "string") {
    return rewriteUrl(value);
  }

  if (typeof value !== "object") {
    return value;
  }

  if (seen.has(value)) return value;
  seen.add(value);

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      value[i] = rewriteObject(value[i], depth + 1, seen);
    }
    return value;
  }

  for (const key of Object.keys(value)) {
    value[key] = rewriteObject(value[key], depth + 1, seen);
  }

  return value;
}

let body = $response.body;

try {
  if (body && body.includes("bilivideo")) {
    const obj = JSON.parse(body);
    rewriteObject(obj);
    body = JSON.stringify(obj);
  }
} catch (e) {
  console.log("Bili Accelerator QX rewrite failed: " + e);
}

$done({ body });
