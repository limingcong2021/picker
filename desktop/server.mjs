import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.join(__dirname, "public");

// Minimal .env loader for local private-repo testing.
try {
  const envFile = path.join(__dirname, ".env");
  if (fs.existsSync(envFile)) {
    for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
      const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
      if (match && process.env[match[1]] === undefined) process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, "");
    }
  }
} catch {
  // .env is optional
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
  ".wasm": "application/wasm",
  ".mp3": "audio/mpeg",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
};

function safeJoin(root, urlPath) {
  const clean = decodeURIComponent(urlPath.split("?")[0].split("#")[0]);
  const normalized = path.posix.normalize(clean).replace(/^\/+/, "");
  const resolved = path.resolve(root, normalized);
  if (resolved !== root && !resolved.startsWith(root + path.sep)) return null;
  return resolved;
}

function send(req, res, file) {
  let stat;
  try {
    stat = fs.statSync(file);
  } catch {
    return false;
  }
  if (stat.isDirectory()) return send(req, res, path.join(file, "index.html"));

  const type = MIME[path.extname(file).toLowerCase()] || "application/octet-stream";
  res.setHeader("Content-Type", type);
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Accept-Ranges", "bytes");

  let body;
  try {
    body = fs.readFileSync(file);
  } catch {
    res.statusCode = 500;
    res.end("read error");
    return true;
  }

  const range = req.headers.range;
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/i.exec(range);
    if (m) {
      let start = m[1] ? Number(m[1]) : 0;
      let end = m[2] ? Number(m[2]) : body.length - 1;
      if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= body.length) {
        res.statusCode = 416;
        res.setHeader("Content-Range", `bytes */${body.length}`);
        res.end();
        return true;
      }
      end = Math.min(end, body.length - 1);
      const slice = body.subarray(start, end + 1);
      res.statusCode = 206;
      res.setHeader("Content-Range", `bytes ${start}-${end}/${body.length}`);
      res.setHeader("Content-Length", String(slice.length));
      if (req.method === "HEAD") res.end();
      else res.end(slice);
      return true;
    }
  }

  res.setHeader("Content-Length", String(body.length));
  if (req.method === "HEAD") {
    res.end();
    return true;
  }
  res.end(body);
  return true;
}

async function proxyGithub(req, res, pathname) {
  const owner = process.env.GITHUB_OWNER;
  const repo = process.env.GITHUB_REPO;
  const branch = process.env.GITHUB_BRANCH || "main";
  const token = process.env.GITHUB_TOKEN;
  if (!owner || !repo) {
    res.statusCode = 503;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ error: "GITHUB_OWNER / GITHUB_REPO not configured" }));
    return;
  }
  const rawPath = decodeURIComponent(pathname.replace(/^\/api\/github\/?/, ""));
  if (!rawPath || rawPath.includes("..") || rawPath.includes("\\")) {
    res.statusCode = 400;
    res.end("bad path");
    return;
  }
  const url = `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(branch)}/${rawPath}`;
  try {
    const upstream = await fetch(url, {
      method: req.method,
      headers: token ? { Authorization: `Bearer ${token}`, "User-Agent": "rollcall-case" } : { "User-Agent": "rollcall-case" },
    });
    res.statusCode = upstream.status;
    for (const key of ["content-type", "content-length", "cache-control", "etag"]) {
      const value = upstream.headers.get(key);
      if (value) res.setHeader(key, value);
    }
    res.setHeader("Cache-Control", "public, max-age=300");
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    const buffer = Buffer.from(await upstream.arrayBuffer());
    res.end(buffer);
  } catch (err) {
    res.statusCode = 502;
    res.end(String(err?.message || err));
  }
}

export function createAppServer({ root = DEFAULT_ROOT } = {}) {
  root = path.resolve(root);
  return http.createServer((req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.statusCode = 405;
      res.end("method not allowed");
      return;
    }
    try {
      const u = new URL(req.url || "/", "http://127.0.0.1");
      if (u.pathname.startsWith("/api/github/")) {
        proxyGithub(req, res, u.pathname);
        return;
      }
      const file = safeJoin(root, u.pathname === "/" ? "/index.html" : u.pathname);
      if (file && send(req, res, file)) return;
      res.statusCode = 404;
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      res.end("404");
    } catch (err) {
      res.statusCode = 500;
      res.end(String(err?.message || err));
    }
  });
}

export function listen(server, port = 0, host = "127.0.0.1") {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      const addr = server.address();
      resolve(`http://${host}:${addr.port}/`);
    });
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__dirname, "server.mjs")) {
  const port = Number.parseInt(process.env.PORT || process.argv[2] || "4173", 10);
  const server = createAppServer();
  const url = await listen(server, port);
  console.log(`[rollcall] ${url}`);
  console.log("[rollcall] Ctrl+C to stop");
}

