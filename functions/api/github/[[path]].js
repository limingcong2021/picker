export async function onRequest(context) {
  const { request, params, env } = context;
  const owner = env.GITHUB_OWNER;
  const repo = env.GITHUB_REPO;
  const branch = env.GITHUB_BRANCH || "main";
  const token = env.GITHUB_TOKEN;
  if (!owner || !repo) {
    return new Response(JSON.stringify({ error: "GITHUB_OWNER / GITHUB_REPO not configured" }), {
      status: 503,
      headers: { "content-type": "application/json; charset=utf-8" },
    });
  }
  const parts = Array.isArray(params.path) ? params.path : [params.path].filter(Boolean);
  const path = parts.map((part) => decodeURIComponent(String(part))).join("/");
  if (!path || path.includes("..") || path.includes("\\")) {
    return new Response("bad path", { status: 400 });
  }
  const url = `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(branch)}/${path}`;
  const headers = { "User-Agent": "rollcall-case" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const upstream = await fetch(url, { method: request.method, headers });
  const responseHeaders = new Headers();
  for (const key of ["content-type", "content-length", "etag"]) {
    const value = upstream.headers.get(key);
    if (value) responseHeaders.set(key, value);
  }
  responseHeaders.set("Cache-Control", "public, max-age=300");
  return new Response(request.method === "HEAD" ? null : upstream.body, {
    status: upstream.status,
    headers: responseHeaders,
  });
}
