// Cloudflare Pages Function：私有素材鉴权代理
//
// 作用：浏览器只能通过本函数读取私有仓库里的照片 / CG。
//      直接访问 raw.githubusercontent、或直接打开 /api/github/... 链接都拿不到内容。
//
// 需要配置的环境变量（CF Pages > Settings > Environment variables）：
//   GITHUB_OWNER     私有仓库 owner
//   GITHUB_REPO      私有仓库名
//   GITHUB_BRANCH    分支，默认 main
//   GITHUB_TOKEN     只读 PAT（不要给写权限）
//   ASSET_SIGN_KEY   可选；配置后启用短期签名校验，前端需同步同一密钥
//
// 鉴权三层：
//   1) 来源校验：Origin / Referer 必须来自本站或本地开发地址
//   2) 短期签名：?t=<毫秒时间戳>&s=<HMAC>，5 分钟内有效
//   3) 路径校验：禁止 .. / 反斜杠，只允许白名单子目录

const ALLOWED_HOSTS = [
  "picker.201106.xyz",
  "limingcong2021.github.io",
  "picker.pages.dev",
  "localhost",
  "127.0.0.1",
];

// 只代理这些子目录，避免整个私有仓库被翻出来
const ALLOWED_PREFIXES = ["photos/", "cg/"];

const SIGN_TTL_MS = 5 * 60 * 1000;
const MIME_BY_EXT = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  mp4: "video/mp4",
  webm: "video/webm",
};

function hostAllowed(hostname) {
  if (!hostname) return false;
  return ALLOWED_HOSTS.some((allowed) => hostname === allowed || hostname.endsWith(`.${allowed}`));
}

function originAllowed(request) {
  const origin = request.headers.get("Origin");
  const referer = request.headers.get("Referer");
  if (origin) {
    try {
      if (!hostAllowed(new URL(origin).hostname)) return false;
    } catch {
      return false;
    }
  }
  if (referer) {
    try {
      if (!hostAllowed(new URL(referer).hostname)) return false;
    } catch {
      return false;
    }
  }
  // 既没有 Origin 也没有 Referer：多半是直接打开链接或命令行抓取，直接拒绝
  return Boolean(origin || referer);
}

function toHex(buffer) {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function hmacHex(secret, message) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return toHex(sig);
}

function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function signatureAllowed(url, path, env) {
  const secret = env.ASSET_SIGN_KEY;
  if (!secret) return true; // 未配置则不启用签名层
  const t = url.searchParams.get("t");
  const s = url.searchParams.get("s");
  if (!t || !s) return false;
  const stamp = Number(t);
  if (!Number.isFinite(stamp)) return false;
  const age = Date.now() - stamp;
  if (age < 0 || age > SIGN_TTL_MS) return false;
  const expected = await hmacHex(secret, `${path}|${t}`);
  return safeEqual(s, expected);
}

function jsonError(status, message) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

export async function onRequest(context) {
  const { request, params, env } = context;
  const url = new URL(request.url);

  if (!originAllowed(request)) {
    return jsonError(403, "forbidden origin");
  }

  const owner = env.GITHUB_OWNER;
  const repo = env.GITHUB_REPO;
  const branch = env.GITHUB_BRANCH || "main";
  const token = env.GITHUB_TOKEN;
  if (!owner || !repo || !token) {
    return jsonError(503, "GITHUB_OWNER / GITHUB_REPO / GITHUB_TOKEN not configured");
  }

  const parts = Array.isArray(params.path) ? params.path : [params.path].filter(Boolean);
  const path = parts.map((part) => decodeURIComponent(String(part))).join("/");
  if (!path || path.includes("..") || path.includes("\\") || path.startsWith("/")) {
    return jsonError(400, "bad path");
  }
  if (!ALLOWED_PREFIXES.some((prefix) => path.startsWith(prefix))) {
    return jsonError(403, "path not allowed");
  }

  if (!(await signatureAllowed(url, path, env))) {
    return jsonError(403, "bad or expired signature");
  }

  const upstreamUrl = `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(
    repo,
  )}/${encodeURIComponent(branch)}/${path}`;

  let upstream;
  try {
    upstream = await fetch(upstreamUrl, {
      method: request.method === "HEAD" ? "HEAD" : "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        "User-Agent": "rollcall-asset-proxy",
      },
    });
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    return jsonError(502, `upstream failed: ${message}`);
  }

  if (!upstream.ok) {
    return jsonError(upstream.status === 404 ? 404 : 502, `upstream ${upstream.status}`);
  }

  const ext = (path.split(".").pop() || "").toLowerCase();
  const headers = new Headers();
  headers.set(
    "content-type",
    MIME_BY_EXT[ext] || upstream.headers.get("content-type") || "application/octet-stream",
  );
  // 私有素材：不进共享缓存，也不允许被第三方站点内嵌
  headers.set("cache-control", "private, max-age=300");
  headers.set("x-content-type-options", "nosniff");
  headers.set("cross-origin-resource-policy", "same-origin");

  const length = upstream.headers.get("content-length");
  if (length) headers.set("content-length", length);

  if (request.method === "HEAD") {
    return new Response(null, { status: 200, headers });
  }
  return new Response(upstream.body, { status: 200, headers });
}
