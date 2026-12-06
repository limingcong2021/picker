import {
  QUALITIES,
  defaultPeople,
  formatTime,
  makePerson,
  makeRecord,
  normalizePerson,
  peopleFromRoster,
  personTone,
  qualityFor,
} from "./data.js";
import { StageViewer } from "./viewer.js";

const STORAGE_KEY = "rollcall-genshin:v1";
const MAX_PEOPLE = 2000;
const MAX_HISTORY = 300;

const SPECIAL_DEFAULTS = {
  enabled: true,
  name: "罕见的特殊物品",
  label: "特殊",
  short: "★",
  chance: 0.001,
  image: "./img/special-rare.svg",
  color: "#e8c75a",
  glow: "rgba(232, 199, 90, 0.4)",
  desc: "极低概率出现的特殊物品。具体内容暂未揭示，先收入库存。",
};

const GITHUB_DEFAULTS = {
  owner: "",
  repo: "",
  branch: "main",
  dir: "photos",
  proxyBase: "/api/github/",
  preferred: "",
  probePath: "README.md",
  mirrors: [
    { name: "proxy", template: "{proxyBase}{path}" },
    { name: "raw", template: "https://raw.githubusercontent.com/{owner}/{repo}/{branch}/{path}" },
    { name: "jsdelivr", template: "https://cdn.jsdelivr.net/gh/{owner}/{repo}@{branch}/{path}" },
    { name: "ghproxy", template: "https://ghproxy.net/https://raw.githubusercontent.com/{owner}/{repo}/{branch}/{path}" },
    { name: "gitmirror", template: "https://raw.gitmirror.com/{owner}/{repo}/{branch}/{path}" },
  ],
};

const $ = (selector) => document.querySelector(selector);
const pad = (value) => String(value).padStart(2, "0");
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function initials(name) {
  return [...String(name || "?")].slice(0, 2).join("");
}

function classLabel(cls) {
  return cls ? `${cls}班` : "全年级";
}

const el = {
  loadingScreen: $("#loadingScreen"),
  loadingFill: $("#loadingFill"),
  loadingText: $("#loadingText"),
  loadingCards: $("#loadingCards"),
  loadingIconsFill: $("#loadingIconsFill"),
  loadingPercent: $("#loadingPercent"),
  bannerScreen: $("#bannerScreen"),
  wishScreen: $("#wishScreen"),
  resultScreen: $("#resultScreen"),
  inventoryScreen: $("#inventoryScreen"),
  inspectScreen: $("#inspectScreen"),
  bannerGrid: $("#bannerGrid"),
  pitySummary: $("#pitySummary"),
  inventoryCount: $("#inventoryCount"),
  wishKicker: $("#wishKicker"),
  wishTitle: $("#wishTitle"),
  wishSub: $("#wishSub"),
  wishBannerTitle: $("#wishBannerTitle"),
  wishPoolSelect: $("#wishPoolSelect"),
  wishFeatured: $("#wishFeatured"),
  wishPoolMeta: $("#wishPoolMeta"),
  pity5Label: $("#pity5Label"),
  pity4Label: $("#pity4Label"),
  resultGrid: $("#resultGrid"),
  resultSub: $("#resultSub"),
  wishAnimation: $("#wishAnimation"),
  meteorVideo: $("#meteorVideo"),
  videoBuffer: $("#videoBuffer"),
  videoBufferFill: $("#videoBufferFill"),
  videoBufferPct: $("#videoBufferPct"),
  animSplash: $("#animSplash"),
  animCg: $("#animCg"),
  sfxToggle: $("#sfxToggle"),
  animRing: $("#animRing"),
  lootFeed: $("#lootFeed"),
  animOrbs: $("#animOrbs"),
  animFrame: $("#animFrame"),
  animFallback: $("#animFallback"),
  animArt: $("#animArt"),
  animName: $("#animName"),
  animStars: $("#animStars"),
  animIcon: $("#animIcon"),
  animSub: $("#animSub"),
  btnAnimSkip: $("#btnAnimSkip"),
  inventoryGrid: $("#inventoryGrid"),
  inventoryEmpty: $("#inventoryEmpty"),
  inventoryTotal: $("#inventoryTotal"),
  inventoryTabs: $("#inventoryTabs"),
  inspectKicker: $("#inspectKicker"),
  inspectName: $("#inspectName"),
  inspectTone: $("#inspectTone"),
  inspectProgress: $("#inspectProgress"),
  inspectBar: $("#inspectBar"),
  inspectDesc: $("#inspectDesc"),
  inspectPrev: $("#btnInspectPrev"),
  inspectNext: $("#btnInspectNext"),
  inspectPrevName: $("#inspectPrevName"),
  inspectNextName: $("#inspectNextName"),
  cardCanvas: $("#cardCanvas"),
  rosterModal: $("#rosterModal"),
  peopleEditor: $("#peopleEditor"),
  editorCount: $("#editorCount"),
  bulkPhotos: $("#bulkPhotos"),
  photoBase: $("#photoBase"),
  photoPattern: $("#photoPattern"),
  githubOwner: $("#githubOwner"),
  githubRepo: $("#githubRepo"),
  githubBranch: $("#githubBranch"),
  githubDir: $("#githubDir"),
  githubProbe: $("#githubProbe"),
  githubProxy: $("#githubProxy"),
  mirrorStatus: $("#mirrorStatus"),
  specialEnabled: $("#specialEnabled"),
  specialName: $("#specialName"),
  specialChance: $("#specialChance"),
  specialImage: $("#specialImage"),
  specialDesc: $("#specialDesc"),
  toast: $("#toast"),
};

const defaultState = () => ({
  people: [],
  config: {
    photoBase: "",
    photoPattern: "{class}/{name}.jpg",
    photoVariants: [],
    grade: "",
    rates: { five: 0.006, four: 0.051 },
    pity: { five: 90, four: 10 },
    github: {},
    specialItem: {},
  },
  bannerId: "grade",
  pity: { five: 0, four: 0 },
  fiveTotal: 0,
  sixArmed: false,
  wishCount: 0,
  history: [],
  inventoryFilter: "all",
  sound: true,
});

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw);
    const base = defaultState();
    return {
      ...base,
      ...parsed,
      config: { ...base.config, ...(parsed.config || {}) },
      pity: { ...base.pity, ...(parsed.pity || {}) },
      history: Array.isArray(parsed.history) ? parsed.history : [],
    };
  } catch {
    return defaultState();
  }
}

const state = loadState();

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    toast("本地存储已满，照片可能太多");
  }
}

function toast(message) {
  el.toast.textContent = message;
  el.toast.classList.add("on");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.toast.classList.remove("on"), 2100);
}

/* ------------------------------------------------------------------ config */

function specialConfig() {
  return { ...SPECIAL_DEFAULTS, ...(state.config.specialItem || {}) };
}

function githubConfig() {
  const saved = state.config.github || {};
  return {
    ...GITHUB_DEFAULTS,
    ...saved,
    mirrors: Array.isArray(saved.mirrors) && saved.mirrors.length ? saved.mirrors : GITHUB_DEFAULTS.mirrors,
  };
}

async function loadConfig() {
  try {
    const res = await fetch("./config.json", { cache: "no-store" });
    if (!res.ok) return;
    const config = await res.json();
    state.config = {
      ...state.config,
      photoBase: state.config.photoBase || config.photoBase || "",
      photoPattern: state.config.photoPattern || config.photoPattern || "{class}/{name}.jpg",
      photoVariants: Array.isArray(state.config.photoVariants) && state.config.photoVariants.length
        ? state.config.photoVariants
        : Array.isArray(config.photoVariants)
          ? config.photoVariants
          : [],
      grade: state.config.grade || config.grade || "",
      rates: { ...{ five: 0.006, four: 0.051 }, ...(config.rates || {}) },
      pity: { ...{ five: 90, four: 10 }, ...(config.pity || {}) },
      github: { ...(config.github || {}), ...(state.config.github || {}) },
      specialItem: { ...(config.specialItem || {}), ...(state.config.specialItem || {}) },
    };
  } catch {
    // optional
  }
}

async function loadRoster() {
  try {
    const res = await fetch("./data/roster.json", { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const roster = await res.json();
    const people = peopleFromRoster(roster);
    if (people.length) state.people = people;
  } catch (err) {
    console.warn("roster.json load failed", err);
  }
  if (!state.people.length) state.people = defaultPeople();
}

function gradeName() {
  return state.config.grade || "高2029届高一";
}

function availableClasses() {
  return [...new Set(state.people.map((person) => String(person.class || "")).filter(Boolean))].sort(
    (a, b) => Number(a) - Number(b),
  );
}

/* ------------------------------------------------------------------ photos */

function fillPattern(person, pattern) {
  return String(pattern || state.config.photoPattern || "{class}/{name}.jpg")
    .replaceAll("{grade}", person.grade || gradeName())
    .replaceAll("{class}", person.class || "")
    .replaceAll("{name}", person.name || "")
    .replaceAll("{no}", person.no || "")
    .replace(/^\/+/, "");
}

function buildPhotoUrl(person, pattern, base = state.config.photoBase) {
  const finalBase = String(base || "").trim();
  if (!finalBase) return "";
  const path = fillPattern(person, pattern);
  return encodeURI(finalBase.endsWith("/") ? `${finalBase}${path}` : `${finalBase}/${path}`);
}

// ---- 共享素材库（照片 + 出金特殊 CG）------------------------------------
// 约定仓库结构：
//   photos/{class}/{name}.jpg      点名册照片
//   cg/5star/{name}.webp           该人物的 5★ 特殊 CG（可选）
//   cg/5star.webp                  通用 5★ 特殊 CG（兜底，可选）
// 仓库为空或文件缺失时会静默跳过，不影响正常揭示流程。
const ASSET_LIBRARY = {
  owner: "limingcong2021",
  repo: "29-1",
  branch: "main",
  photoDir: "photos",
  cgDir: "cg",
};

function libraryMirrors() {
  const github = githubConfig();
  const mirrors = Array.isArray(github.mirrors) && github.mirrors.length
    ? github.mirrors.filter((m) => m.name !== "proxy")
    : [{ name: "raw", template: "https://raw.githubusercontent.com/{owner}/{repo}/{branch}/{path}" }];
  return mirrors.map((mirror) => ({
    name: mirror.name,
    build: (path) =>
      String(mirror.template)
        .replaceAll("{owner}", ASSET_LIBRARY.owner)
        .replaceAll("{repo}", ASSET_LIBRARY.repo)
        .replaceAll("{branch}", ASSET_LIBRARY.branch)
        .replaceAll("{path}", path),
  }));
}

function libraryUrls(paths) {
  const list = [];
  for (const path of paths) {
    for (const mirror of libraryMirrors()) {
      list.push(mirror.build(path));
    }
  }
  return [...new Set(list.filter(Boolean))];
}

const LIBRARY_KEY = "rollcall-genshin:library-ready";
let libraryReadyFlag = null;

function libraryUsable() {
  if (libraryReadyFlag !== null) return libraryReadyFlag;
  try {
    const cached = localStorage.getItem(LIBRARY_KEY);
    if (cached === "1" || cached === "0") libraryReadyFlag = cached === "1";
  } catch {
    // 忽略
  }
  return libraryReadyFlag;
}

function markLibrary(ready) {
  libraryReadyFlag = ready;
  try {
    localStorage.setItem(LIBRARY_KEY, ready ? "1" : "0");
  } catch {
    // 忽略
  }
}

async function probeLibrary() {
  const known = libraryUsable();
  if (known !== null) return known;
  const urls = libraryUrls(["README.md"]).slice(0, 2);
  for (const url of urls) {
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (res.ok) {
        markLibrary(true);
        return true;
      }
    } catch {
      // 继续尝试下一个镜像
    }
  }
  markLibrary(false);
  return false;
}

// 私有素材代理（Cloudflare Pages Functions）：
// 照片必须经 /api/github/... 且通过来源校验才拿得到，直接访问链接会被拒绝。
function proxyAssetUrl(path) {
  return `./api/github/${String(path).replace(/^\/+/, "")}`;
}

// 私有素材代理只在真正具备 Cloudflare Functions 的环境启用。
// 启动时探测一次：404 说明是纯静态托管（GitHub Pages / 本地），不启用，
// 否则每张照片都会先撞一次 404。
let proxyReady = false;
let proxyProbed = false;
async function probeProxy() {
  if (proxyProbed) return proxyReady;
  proxyProbed = true;
  try {
    const res = await fetch("./api/github/cg/__probe__.webp", { cache: "no-store" });
    // 探测一个必然不存在的文件：
    //   404 = 代理接通且能问到上游（素材源可用）→ 启用
    //   200 = 意外命中，也按可用处理
    //   503 = 代理在但没有配置 token（本地 server.mjs / CF 未配环境变量）→ 不启用
    //   其它 = 不启用
    proxyReady = res.status === 404 || res.status === 200;
  } catch {
    proxyReady = false;
  }
  return proxyReady;
}

function proxyEnabled() {
  return proxyReady;
}

function proxyPhotoCandidates(person, pattern) {
  if (!person || !proxyEnabled()) return [];
  const file = fillPattern(person, pattern || "{class}/{name}.jpg");
  return [proxyAssetUrl(`photos/${file}`)];
}

function libraryPhotoCandidates(person, pattern) {
  if (libraryUsable() !== true || !person) return [];
  const file = fillPattern(person, pattern || "{class}/{name}.jpg");
  return libraryUrls([`${ASSET_LIBRARY.photoDir}/${file}`]);
}

function specialCgCandidates(record) {
  if (!record) return [];
  const name = String(record.name || "").trim();
  const files = [];
  if (name) {
    files.push(`${ASSET_LIBRARY.cgDir}/5star/${name}.webp`);
    files.push(`${ASSET_LIBRARY.cgDir}/5star/${name}.png`);
    files.push(`${ASSET_LIBRARY.cgDir}/5star/${name}.jpg`);
  }
  files.push(`${ASSET_LIBRARY.cgDir}/5star.webp`);
  files.push(`${ASSET_LIBRARY.cgDir}/5star.png`);
  files.push(`${ASSET_LIBRARY.cgDir}/5star.jpg`);
  return libraryUrls(files);
}

function probeImage(url, timeout = 6000) {
  return new Promise((resolve) => {
    const img = new Image();
    let done = false;
    const finish = (ok) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), timeout);
    img.onload = () => finish(img.naturalWidth > 0);
    img.onerror = () => finish(false);
    img.src = url;
  });
}

let cgProbePromise = null;
const cgProbeCache = new Map();

async function resolveSpecialCg(record) {
  if (libraryUsable() !== true) return "";
  const candidates = specialCgCandidates(record);
  for (const url of candidates) {
    if (cgProbeCache.has(url)) {
      if (cgProbeCache.get(url)) return url;
      continue;
    }
    const ok = await probeImage(url);
    cgProbeCache.set(url, ok);
    if (ok) return url;
  }
  return "";
}

function mirrorUrl(template, path) {
  const github = githubConfig();
  return String(template)
    .replaceAll("{proxyBase}", github.proxyBase || "/api/github/")
    .replaceAll("{owner}", github.owner || "")
    .replaceAll("{repo}", github.repo || "")
    .replaceAll("{branch}", github.branch || "main")
    .replaceAll("{dir}", github.dir || "")
    .replaceAll("{path}", path);
}

function resolvePhotoCandidates(person, quality = "three") {
  const candidates = [];
  if (person?.photos?.[quality]) return [person.photos[quality]];
  let pattern = state.config.photoPattern;
  let manualBase = state.config.photoBase;
  if (quality && quality !== "three" && Array.isArray(state.config.photoVariants)) {
    const variant = state.config.photoVariants.find((entry) => entry.quality === quality);
    if (variant) {
      pattern = variant.pattern;
      manualBase = variant.base || state.config.photoBase;
    }
  }
  if (person?.photo) candidates.push(person.photo);
  for (const url of proxyPhotoCandidates(person, pattern)) candidates.push(url);
  for (const url of libraryPhotoCandidates(person, pattern)) candidates.push(url);
  if (manualBase) {
    const url = buildPhotoUrl(person, pattern, manualBase);
    if (url) candidates.push(url);
  }
  const github = githubConfig();
  if (github.owner && github.repo) {
    const path = [github.dir, fillPattern(person, pattern)].filter(Boolean).join("/");
    const available = github.mirrors.map((mirror) => ({
      name: mirror.name,
      url: mirrorUrl(mirror.template, path),
    }));
    available.sort((a, b) => {
      if (a.name === github.preferred) return -1;
      if (b.name === github.preferred) return 1;
      return 0;
    });
    for (const mirror of available) candidates.push(mirror.url);
  }
  return [...new Set(candidates.filter(Boolean))];
}

window.__photoFallback = (img) => {
  let rest = [];
  try {
    rest = JSON.parse(img.dataset.fallbacks || "[]");
  } catch {
    rest = [];
  }
  const next = rest.shift();
  if (next) {
    img.dataset.fallbacks = JSON.stringify(rest);
    img.src = next;
  } else {
    img.style.visibility = "hidden";
  }
};

// ===== 照片加密（AES-256-GCM）=====
// 与 scripts/encrypt-photos.mjs 保持一致的口令与盐；改了要两边同步。
const PHOTO_PASSPHRASE = "rollcall-photo-2029";
const PHOTO_SALT = "rollcall-photo-salt-v1";
const PHOTO_PBKDF2_ITER = 150000;

let photoKeyPromise = null;
function photoCryptoKey() {
  if (!photoKeyPromise) {
    photoKeyPromise = (async () => {
      if (!globalThis.crypto?.subtle) return null;
      const enc = new TextEncoder();
      const base = await crypto.subtle.importKey(
        "raw",
        enc.encode(PHOTO_PASSPHRASE),
        "PBKDF2",
        false,
        ["deriveKey"],
      );
      return crypto.subtle.deriveKey(
        {
          name: "PBKDF2",
          salt: enc.encode(PHOTO_SALT),
          iterations: PHOTO_PBKDF2_ITER,
          hash: "SHA-256",
        },
        base,
        { name: "AES-GCM", length: 256 },
        false,
        ["decrypt"],
      );
    })().catch(() => null);
  }
  return photoKeyPromise;
}

const decryptedPhotoCache = new Map();

async function decryptPhoto(url) {
  if (decryptedPhotoCache.has(url)) return decryptedPhotoCache.get(url);
  const task = (async () => {
    try {
      const key = await photoCryptoKey();
      if (!key) return "";
      const res = await fetch(url, { cache: "force-cache" });
      if (!res.ok) return "";
      const buf = await res.arrayBuffer();
      if (buf.byteLength <= 12) return "";
      const iv = buf.slice(0, 12);
      const body = buf.slice(12);
      const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, body);
      return URL.createObjectURL(new Blob([plain]));
    } catch {
      return "";
    }
  })();
  decryptedPhotoCache.set(url, task);
  return task;
}

// 加密照片的候选路径：素材库里以 .enc 结尾存放
function encryptedPhotoCandidates(person, pattern) {
  if (!person || libraryUsable() !== true) return [];
  const file = fillPattern(person, pattern || "{class}/{name}.jpg");
  return libraryUrls([`${ASSET_LIBRARY.photoDir}/${file}.enc`]);
}

// 把页面上标记了 data-enc 的 img 逐个解密替换
async function hydrateEncryptedImages(root = document) {
  const nodes = Array.from(root.querySelectorAll("img[data-enc]")).filter(
    (img) => !img.dataset.encBusy,
  );
  for (const img of nodes) {
    img.dataset.encBusy = "1";
    let candidates = [];
    try {
      candidates = JSON.parse(img.dataset.enc || "[]");
    } catch {
      candidates = [];
    }
    let src = "";
    for (const url of candidates) {
      src = await decryptPhoto(url);
      if (src) break;
    }
    if (src) {
      img.src = src;
      img.classList.remove("enc-pending");
    } else {
      img.classList.add("enc-failed");
      img.removeAttribute("data-enc");
    }
  }
}

function photoMarkup(person, className = "photo", quality = "three") {
  const candidates = resolvePhotoCandidates(person, quality);
  const src = candidates[0] || "";
  if (src) {
    return `<img class="${className}" src="${escapeHtml(src)}" data-fallbacks="${escapeHtml(JSON.stringify(candidates.slice(1)))}" alt="" onerror="window.__photoFallback(this)" />`;
  }
  // 没有明文来源时，尝试素材库里的加密照片（.enc）：先占位，渲染后再解密填充
  const encrypted = encryptedPhotoCandidates(person, quality);
  if (encrypted.length) {
    return `<img class="${className} enc-pending" data-enc="${escapeHtml(JSON.stringify(encrypted))}" alt="" />`;
  }
  return `<span class="fallback">${escapeHtml(initials(person.name))}</span>`;
}

async function probeMirror(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(url, { method: "HEAD", cache: "no-store", signal: controller.signal });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function detectGithubMirrors(silent = false) {
  const github = githubConfig();
  if (!github.owner || !github.repo) {
    if (!silent) toast("先填写 GitHub Owner 和 Repo");
    return [];
  }
  const person = state.people.find((p) => String(p.class) === "1") || state.people[0];
  if (!person) {
    if (!silent) toast("名单为空，无法检测");
    return [];
  }
  const samplePhoto = [github.dir, fillPattern(person, state.config.photoPattern)].filter(Boolean).join("/");
  const candidates = [
    ...new Set(
      [github.probePath, "roster.json", "config.json", samplePhoto]
        .filter(Boolean)
        .map((entry) => String(entry).replace(/^\/+/, "")),
    ),
  ];
  const results = [];
  for (const mirror of github.mirrors) {
    let ok = false;
    let hitPath = "";
    for (const path of candidates) {
      if (await probeMirror(mirrorUrl(mirror.template, path))) {
        ok = true;
        hitPath = path;
        break;
      }
    }
    results.push({ name: mirror.name, ok, path: hitPath });
  }
  const firstOk = results.find((item) => item.ok);
  if (firstOk) {
    state.config.github = { ...github, preferred: firstOk.name };
    save();
  }
  if (el.mirrorStatus) {
    el.mirrorStatus.innerHTML = results
      .map((item) => `<span class="${item.ok ? "ok" : "fail"}">${item.ok ? "✓" : "✕"} ${escapeHtml(item.name)}</span>`)
      .join(" &nbsp; ");
  }
  if (!silent) toast(firstOk ? `镜像源可用：${firstOk.name}（${firstOk.path}）` : "没有检测到可用镜像源");
  return results;
}

/* ------------------------------------------------------------------ banners */

function bannerList() {
  return [
    { id: "grade", label: `${gradeName()}祈愿`, short: "年级祈愿", scope: "grade", class: "", sub: "全部班级" },
    ...availableClasses().map((cls) => ({
      id: `class-${cls}`,
      label: `${classLabel(cls)}祈愿`,
      short: `${classLabel(cls)}祈愿`,
      scope: "class",
      class: cls,
      sub: `${classLabel(cls)}限定`,
    })),
  ];
}

function currentBanner() {
  const list = bannerList();
  return list.find((entry) => entry.id === state.bannerId) || list[0];
}

function bannerPeople(banner = currentBanner()) {
  if (!banner || banner.scope === "grade") return state.people;
  return state.people.filter((person) => String(person.class) === String(banner.class));
}

function renderBanners() {
  const list = bannerList();
  if (!list.some((entry) => entry.id === state.bannerId)) state.bannerId = list[0].id;
  el.bannerGrid.innerHTML = list
    .map((banner) => {
      const people = bannerPeople(banner);
      const avatars = people.slice(0, 3).map((person) => photoMarkup(person, "banner-avatar", "three")).join("");
      return `<button class="banner-card${banner.scope === "grade" ? " featured" : ""}" data-banner="${escapeHtml(banner.id)}">
        <div class="b-kicker">${banner.scope === "grade" ? "★ 年级限定" : "班级限定"}</div>
        <div class="b-title">${escapeHtml(banner.short)}</div>
        <div class="b-sub">${escapeHtml(banner.sub)}</div>
        <div class="b-meta"><span>${people.length} 人</span><span>祈愿池</span></div>
        <div class="banner-avatars">${avatars}</div>
      </button>`;
    })
    .join("");
  el.inventoryCount.textContent = String(state.history.length);
  if (el.wishPoolSelect) {
    el.wishPoolSelect.innerHTML = list
      .map((banner) => `<option value="${escapeHtml(banner.id)}">${escapeHtml(banner.short)} · ${bannerPeople(banner).length} 人</option>`)
      .join("");
    el.wishPoolSelect.value = state.bannerId;
  }
  renderPity();
}

function renderPity() {
  const fiveMax = state.config.pity?.five || 90;
  const fourMax = state.config.pity?.four || 10;
  el.pitySummary.textContent = `5★ 保底 ${state.pity.five}/${fiveMax} · 4★ 保底 ${state.pity.four}/${fourMax}`;
  el.pity5Label.textContent = `${state.pity.five}/${fiveMax}`;
  el.pity4Label.textContent = `${state.pity.four}/${fourMax}`;
}

/* ------------------------------------------------------------------ wish */

function showScreen(target) {
  for (const screen of [el.bannerScreen, el.wishScreen, el.resultScreen, el.inventoryScreen, el.inspectScreen]) {
    screen.classList.add("hidden");
  }
  target.classList.remove("hidden");
}

function openWish(bannerId) {
  if (bannerId) state.bannerId = bannerId;
  save();
  const banner = currentBanner();
  el.wishKicker.textContent = banner.scope === "grade" ? "LIMITED WISH / GRADE" : "LIMITED WISH / CLASS";
  el.wishTitle.textContent = banner.short;
  el.wishSub.textContent = `${gradeName()} · ${banner.sub}`;
  el.wishBannerTitle.textContent = banner.short;
  el.wishPoolMeta.textContent = `本期 ${bannerPeople(banner).length} 人`;
  if (el.wishPoolSelect) el.wishPoolSelect.value = banner.id;
  el.wishFeatured.innerHTML = bannerPeople(banner)
    .slice(0, 2)
    .map((person) => `<div class="featured-card">${photoMarkup(person, "featured-photo", "three")}<span>${escapeHtml(person.name)}</span></div>`)
    .join("");
  renderPity();
  showScreen(el.wishScreen);
}

// 出满这么多个五星之后，下一次"完整保底"（第 90 抽）会变成六星。
const SIX_ARM_AFTER_FIVE = 5;
const SOFT_PITY_START = 73; // 第 74 抽进入软保底（提前金区间）

// 原神软保底曲线：73 抽以内 0.6%，74→90 抽线性递增到 100%
function fiveRateForPity(pityIndex, hardPity, base) {
  if (pityIndex + 1 >= hardPity) return 1;
  if (pityIndex < SOFT_PITY_START) return base;
  const span = Math.max(1, hardPity - 1 - SOFT_PITY_START);
  const progress = (pityIndex - SOFT_PITY_START) / span;
  return Math.min(1, base + (1 - base) * progress);
}

function rollQuality() {
  const rates = state.config.rates || { five: 0.006, four: 0.051 };
  const pity = state.config.pity || { five: 90, four: 10 };
  state.pity.five += 1;
  state.pity.four += 1;
  let key = "three";
  const fiveChance = fiveRateForPity(state.pity.five - 1, pity.five, Number(rates.five));
  if (state.pity.five >= pity.five || Math.random() < fiveChance) key = "five";
  else if (state.pity.four >= pity.four || Math.random() < Number(rates.four)) key = "four";
  if (key === "five") {
    // 本次是否为硬保底触发（第 90 抽）
    const hardPity = state.pity.five >= pity.five;
    state.pity.five = 0;
    state.pity.four = 0;
    if (state.sixArmed) {
      // 已进入六星期：只有走满一次完整保底才升格，提前金仍是五星
      if (hardPity) {
        key = "six";
        state.sixArmed = false;
        state.fiveTotal = 0;
      }
    } else {
      state.fiveTotal = Number(state.fiveTotal || 0) + 1;
      if (state.fiveTotal >= SIX_ARM_AFTER_FIVE) {
        // 出满 5 个五星：进入六星期，等待下一个完整保底
        state.sixArmed = true;
        state.fiveTotal = 0;
      }
    }
  } else if (key === "four") {
    state.pity.four = 0;
  }
  return qualityFor(key);
}

function makeSpecialRecord(banner) {
  const special = specialConfig();
  return {
    id: `${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`,
    type: "special",
    name: special.name,
    class: "",
    grade: "",
    no: "",
    photo: special.image,
    photoCandidates: [special.image],
    color: special.color,
    quality: "special",
    qualityLabel: special.label,
    qualityShort: special.short,
    tone: "special",
    toneColor: special.color,
    toneGlow: special.glow,
    toneLabel: special.label,
    desc: special.desc,
    at: Date.now(),
    bannerId: banner.id,
    bannerLabel: banner.label,
    isNew: true,
  };
}

const ELEMENTS = ["水", "火", "雷", "冰", "岩", "风", "草"];

function randomElement() {
  return ELEMENTS[Math.floor(Math.random() * ELEMENTS.length)];
}

// 一个卡池是否属于 2 班（熊大只在这个池子里出现）
function isClassTwoBanner(banner) {
  if (!banner) return false;
  if (banner.id === "class-2") return true;
  // 注意不能用 /2班/ 宽松匹配，否则"12班"会被误判成 2 班
  return /^2班/.test(String(banner.label || ""));
}

// 六星隐藏角色「熊大」：2 班的隐藏角色，不参与普通随机，只在六星保底触发时出现。
const SIX_STAR_PERSON = {
  name: "熊大",
  class: "2班",
  photos: {},
  photo: "",
  hidden: true,
};

function wishOnce(banner, seenThisRoll = null, forceQuality = null) {
  const special = specialConfig();
  if (special.enabled && Math.random() < Number(special.chance || 0)) {
    const specialRecord = makeSpecialRecord(banner);
    specialRecord.element = randomElement();
    return specialRecord;
  }
  const people = bannerPeople(banner);
  if (!people.length) return null;
  const quality = forceQuality ? { ...qualityFor(forceQuality) } : rollQuality();
  // 六星只属于 2 班：若不是 2 班卡池，把升格退回五星，避免熊大跑到别的班级里。
  if (quality.key === "six" && !isClassTwoBanner(banner)) {
    const fallback = qualityFor("five");
    quality.key = fallback.key;
    quality.label = fallback.label;
    quality.short = fallback.short;
    quality.color = fallback.color;
    quality.glow = fallback.glow;
  }
  const isSix = quality.key === "six";
  const person = isSix
    ? SIX_STAR_PERSON
    : people[Math.floor(Math.random() * people.length)];
  const candidates = resolvePhotoCandidates(person, quality.key);
  const record = makeRecord(person, state.wishCount + 1, {
    quality,
    bannerId: banner.id,
    bannerLabel: banner.label,
    photo: candidates[0] || "",
    photoCandidates: candidates,
    isNew: true,
  });
  record.element = randomElement();
  record.hidden = Boolean(person.hidden);
  const key = `${record.name}#${record.quality}`;
  const seen = state.history.some((item) => `${item.name}#${item.quality}` === key)
    || Boolean(seenThisRoll && seenThisRoll.has(key));
  if (seenThisRoll) seenThisRoll.add(key);
  const stars = record.quality === "six" ? 6 : record.quality === "five" || record.quality === "special" ? 5 : record.quality === "four" ? 4 : 3;
  record.duplicate = seen;
  record.starglitter = stars >= 5 ? 10 : stars === 4 ? 2 : 1;
  return record;
}

function doWish(count) {
  unlockAudio();
  playSfx("roll", 0.5);
  const banner = currentBanner();
  if (!bannerPeople(banner).length) {
    toast("这个祈愿池没有人物");
    return;
  }
  const results = [];
  const seenThisRoll = new Set();
  for (let i = 0; i < count; i += 1) {
    // 十连保底：前 9 抽都没出 4★/5★ 时，第 10 抽强制 4★（原神规则）
    const needGuarantee = count >= 10 && i === count - 1 && !results.some((item) => starCount(item) >= 4);
    const record = wishOnce(banner, seenThisRoll, needGuarantee ? "four" : null);
    if (record) results.push(record);
  }
  state.wishCount += 1;
  state.history.forEach((item) => {
    item.isNew = false;
  });
  state.history.unshift(...results);
  state.history = state.history.slice(0, MAX_HISTORY);
  save();
  renderBanners();
  startReveal(results);
}

let animResults = [];
let animIndex = 0;
let animRevealIndex = 0;
let animInSplash = false;
let animQueue = [];
let animQueuePos = 0;

function starCount(record) {
  if (record.quality === "six") return 6;
  if (record.quality === "five" || record.quality === "special") return 5;
  if (record.quality === "four") return 4;
  return 3;
}

function setVideoBuffer(percent) {
  if (el.videoBufferFill) el.videoBufferFill.style.width = `${Math.max(0, Math.min(100, percent))}%`;
  if (el.videoBufferPct) el.videoBufferPct.textContent = `${Math.round(Math.max(0, Math.min(100, percent)))}%`;
}

const ANIM_CACHE = "rollcall-genshin-anim-v2";

async function purgeOldAnimCaches() {
  try {
    const names = await caches.keys();
    await Promise.all(
      names
        .filter((name) => name.startsWith("rollcall-genshin-anim-") && name !== ANIM_CACHE)
        .map((name) => caches.delete(name)),
    );
  } catch {
    // 清理失败不影响运行
  }
}

async function openAnimCache() {
  try {
    if (typeof caches === "undefined") return null;
    return await caches.open(ANIM_CACHE);
  } catch {
    return null;
  }
}

const ANIM_SOURCE_KEY = "rollcall-genshin:anim-source";
const ANIM_MIN_SPEED = 40000;
const ANIM_SLOW_WINDOW = 4000;

function rememberedAnimSource() {
  try {
    return localStorage.getItem(ANIM_SOURCE_KEY) || "";
  } catch {
    return "";
  }
}

function rememberAnimSource(url) {
  try {
    // 只记到 /anim/ 之前的镜像前缀，这样才能跨文件复用
    const prefix = /^(.*?\/anim\/)/.exec(String(url));
    localStorage.setItem(ANIM_SOURCE_KEY, prefix ? prefix[1] : url);
  } catch {
    // 忽略存储失败
  }
}

async function probeSourceSpeed(url, bytes = 262144, timeout = 7000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  const started = performance.now();
  try {
    const res = await fetch(url, {
      cache: "no-store",
      signal: controller.signal,
      headers: { Range: `bytes=0-${bytes - 1}` },
    });
    if (!res.ok && res.status !== 206) return 0;
    if (!res.body) return 0;
    const reader = res.body.getReader();
    let got = 0;
    while (got < bytes) {
      const { done, value } = await reader.read();
      if (done) break;
      got += value.length;
    }
    const seconds = Math.max(0.05, (performance.now() - started) / 1000);
    try {
      reader.cancel();
    } catch {
      // 忽略
    }
    return got / seconds;
  } catch {
    return 0;
  } finally {
    clearTimeout(timer);
  }
}

let animMirrorOrderPromise = null;

// 只对「镜像优先级」探测一次（用固定代表文件）。
// 注意：绝不能把某个 film 的 URL 列表缓存给所有 film —— 那会让所有视频都下载成同一个文件。
function probeMirrorOrder() {
  if (animMirrorOrderPromise) return animMirrorOrderPromise;
  animMirrorOrderPromise = (async () => {
    // 第 0 项是站点自托管的同源地址，不参与镜像测速
    const probe = animSources("4star-multi.mp4").slice(1);
    if (!probe.length) return [];
    const scored = await Promise.all(
      probe.map(async (url, index) => ({ index, speed: await probeSourceSpeed(url) })),
    );
    const usable = scored.filter((item) => item.speed > 0);
    if (!usable.length) return [];
    usable.sort((a, b) => b.speed - a.speed || a.index - b.index);
    return usable.map((item) => item.index);
  })().catch(() => []);
  return animMirrorOrderPromise;
}

async function rankAnimSources(film) {
  const all = animSources(film);
  if (all.length <= 1) return all;
  const local = all[0];
  const mirrors = all.slice(1);
  const order = await probeMirrorOrder();
  if (!order || !order.length) return all;
  const remembered = rememberedAnimSource();
  const ranked = [];
  for (const index of order) {
    const url = mirrors[index];
    if (!url) continue;
    if (remembered && url.startsWith(remembered)) ranked.unshift(url);
    else ranked.push(url);
  }
  const tail = mirrors.filter((url) => !ranked.includes(url));
  // 同源地址永远第一：站点本身就托管着这些视频，比任何镜像都快且不需要跨域。
  return [local, ...ranked, ...tail];
}

async function bufferVideoBlob(url, onProgress, timeout = 90000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  const started = performance.now();
  try {
    const res = await fetch(url, { cache: "force-cache", signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const total = Number(res.headers.get("content-length") || 0);
    if (!res.body) return null;
    const reader = res.body.getReader();
    const chunks = [];
    let received = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.length;
      const elapsed = (performance.now() - started) / 1000;
      if (total) onProgress((received / total) * 100);
      else onProgress(Math.min(94, (received / (1024 * 1024)) * 6));
      if (elapsed > ANIM_SLOW_WINDOW && received / elapsed < ANIM_MIN_SPEED) {
        controller.abort();
        throw new Error(`slow source: ${Math.round((received / elapsed) / 1024)}KB/s`);
      }
    }
    onProgress(100);
    return new Blob(chunks, { type: "video/mp4" });
  } finally {
    clearTimeout(timer);
  }
}

async function bufferVideo(url, onProgress, timeout = 300000) {
  const blob = await bufferVideoBlob(url, onProgress, timeout);
  return blob ? URL.createObjectURL(blob) : url;
}

const animCache = new Map();
const animInflight = new Map();
let animPreloadPromise = null;
let animProgressSink = null;

function animMirrorPath(film) {
  const segment = (location.pathname.replace(/\/+$/, "").split("/").pop() || "").trim();
  const prefix = segment && segment !== "picker" && !segment.includes(".") ? `${segment}/` : "genshin/";
  return `${prefix}anim/${film}`;
}

function animSources(film) {
  const local = `./anim/${film}`;
  const list = [local];
  const github = githubConfig();
  if (github.owner && github.repo) {
    const path = animMirrorPath(film);
    const mirrors = github.mirrors.map((mirror) => ({
      name: mirror.name,
      url: mirrorUrl(mirror.template, path),
    }));
    mirrors.sort((a, b) => {
      if (a.name === github.preferred) return -1;
      if (b.name === github.preferred) return 1;
      return 0;
    });
    for (const mirror of mirrors) list.push(mirror.url);
  }
  return [...new Set(list.filter(Boolean))];
}

function loadAnimFilm(film, onProgress) {
  if (animCache.has(film)) return Promise.resolve(animCache.get(film));
  if (animInflight.has(film)) return animInflight.get(film);
  const localUrl = `./anim/${film}`;
  const task = (async () => {
    const cache = await openAnimCache();
    if (cache) {
      try {
        const hit = await cache.match(localUrl);
        if (hit) {
          const cached = await hit.blob();
          if (cached && cached.size > 0) {
            if (onProgress) onProgress(100);
            return URL.createObjectURL(cached);
          }
        }
      } catch {
        // 缓存读取失败则回退到网络
      }
    }
    const sources = await rankAnimSources(film);
    let blob = null;
    let lastError = null;
    for (const source of sources) {
      try {
        blob = await bufferVideoBlob(source, (percent) => {
          if (onProgress) onProgress(percent);
          if (animProgressSink) animProgressSink(percent);
        });
        if (blob && blob.size > 0) {
          rememberAnimSource(source);
          break;
        }
        blob = null;
      } catch (err) {
        lastError = err;
        blob = null;
      }
    }
    if (!blob) throw lastError || new Error(`anim unavailable: ${film}`);
    if (cache) {
      try {
        await cache.put(localUrl, new Response(blob, { headers: { "Content-Type": "video/mp4" } }));
      } catch {
        // 存储失败不影响播放
      }
    }
    return URL.createObjectURL(blob);
  })()
    .then((result) => {
      animCache.set(film, result);
      return result;
    })
    .finally(() => animInflight.delete(film));
  animInflight.set(film, task);
  return task;
}

async function preloadAnimVideos(onProgress) {
  if (animPreloadPromise) return animPreloadPromise;
  animPreloadPromise = (async () => {
    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection || {};
    if (conn.saveData) {
      if (onProgress) onProgress(100);
      return;
    }
    let manifest = { videos: [] };
    try {
      const res = await fetch("./anim/manifest.json", { cache: "no-store" });
      if (res.ok) manifest = await res.json();
    } catch {
      throw new Error("anim manifest unavailable");
    }
    const available = Array.isArray(manifest.videos) ? manifest.videos : [];
    const priority = ["4star-multi.mp4", "5star-multi.mp4", "3star-single.mp4", "4star-single.mp4", "5star-single.mp4"];
    const films = [
      ...priority.filter((film) => available.includes(film)),
      ...available.filter((film) => !priority.includes(film)),
    ];
    let cachedCount = 0;
    for (let index = 0; index < films.length; index += 1) {
      const film = films[index];
      const report = (percent) => {
        if (!onProgress || !films.length) return;
        const overall = ((index + Math.max(0, Math.min(100, percent)) / 100) / films.length) * 100;
        onProgress(overall);
      };
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          await loadAnimFilm(film, report);
          cachedCount += 1;
          break;
        } catch (err) {
          if (attempt === 1) console.warn("anim preload failed", film, err);
          else await new Promise((resolve) => setTimeout(resolve, 800));
        }
      }
      if (onProgress) onProgress(((index + 1) / films.length) * 100);
    }
    if (onProgress) onProgress(100);
    if (cachedCount) {
      try {
        localStorage.setItem("rollcall-genshin:anim-cached", String(Date.now()));
      } catch {
        // 忽略
      }
    }
  })().catch((err) => {
    animPreloadPromise = null;
    throw err;
  });
  return animPreloadPromise;
}

function waitForCanPlay(video, timeout = 2500) {
  if (video.readyState >= 2) return Promise.resolve();
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      video.removeEventListener("canplay", finish);
      resolve();
    };
    video.addEventListener("canplay", finish, { once: true });
    setTimeout(finish, timeout);
  });
}

function prepareReveal(results) {
  animResults = results;
  animRevealIndex = results.reduce(
    (best, record, index) => (starCount(record) > starCount(results[best]) ? index : best),
    0,
  );
  animIndex = animRevealIndex;
  animInSplash = false;
  {
    const order = results.map((record, index) => ({ index, stars: starCount(record) }));
    const noble = order.filter((item) => item.stars >= 4);
    const queue = (noble.length ? noble : order.slice(0, 1)).sort((a, b) => b.stars - a.stars || a.index - b.index);
    animQueue = queue.map((item) => item.index);
    animQueuePos = 0;
    if (animQueue.length) animRevealIndex = animQueue[0];
  }
  clearSplashTimers();
  if (!results.length) return false;
  for (const screen of [el.bannerScreen, el.wishScreen, el.resultScreen, el.inventoryScreen, el.inspectScreen]) {
    screen.classList.add("hidden");
  }
  el.wishAnimation.classList.remove("hidden");
  el.wishAnimation.classList.remove("flash");
  el.wishAnimation.classList.remove("playing");
  el.wishAnimation.classList.remove("buffering");
  el.animSplash.classList.remove("show");
  el.meteorVideo.classList.remove("hidden");
  return true;
}

function startReveal(results) {
  if (!prepareReveal(results)) {
    showResults(results);
    return;
  }
  const flashFallback = () => {
    animProgressSink = null;
    el.wishAnimation.classList.remove("buffering");
    el.wishAnimation.classList.add("flash");
    setTimeout(finish, 1100);
  };
  const highest = Math.max(...results.map(starCount));
  const single = results.length === 1;
  const hasSix = results.some((record) => record.quality === "six");
  const fivePlus = results.filter((record) => starCount(record) >= 5).length;
  // 「捕获黎明」隐藏流星：同一次抽卡出现 ≥2 个五星，或直接抽到六星时替换普通流星。
  const useDawn = hasSix || fivePlus >= 2;
  const wanted = useDawn
    ? "capture-dawn.mp4"
    : `${highest}star-${single ? "single" : "multi"}.mp4`;
  let film = wanted;
  let cachedUrl = animCache.get(film);
  if (!cachedUrl) {
    el.wishAnimation.classList.add("buffering");
    setVideoBuffer(0);
  }
  let settled = false;
  const finish = () => {
    if (settled) return;
    settled = true;
    animProgressSink = null;
    el.wishAnimation.classList.remove("buffering");
    showSplash(animRevealIndex);
  };

  // 六星：流星结束后追加播放「熊大」出金 CG，播完再进入立绘。
  const playSixCg = async () => {
    try {
      // 优先用共享素材库里的角色 CG（29-1 的 cg/6star/熊大.mp4），本地 six-single.mp4 只作兜底
      const source = await resolveSixCgSource();
      const cgUrl = source.kind === "remote"
        ? source.url
        : animCache.get(source.film) || (await loadAnimFilm(source.film));
      if (settled) return;
      el.meteorVideo.src = cgUrl;
      el.meteorVideo.currentTime = 0;
      el.meteorVideo.onended = null;
      el.meteorVideo.onerror = null;
      el.meteorVideo.muted = false;
      el.meteorVideo.volume = 0.85;
      await new Promise((resolve) => {
        let done = false;
        const stop = () => {
          if (done) return;
          done = true;
          el.meteorVideo.onended = null;
          el.meteorVideo.onerror = null;
          resolve();
        };
        el.meteorVideo.onended = stop;
        el.meteorVideo.onerror = stop;
        setTimeout(stop, 22000);
        el.meteorVideo.play().catch(stop);
      });
    } catch (err) {
      console.warn("six-star cg failed", err);
    }
  };

  const afterMeteor = () => {
    if (settled) return;
    if (hasSix) {
      playSixCg().finally(finish);
    } else {
      finish();
    }
  };
  fetch("./anim/manifest.json", { cache: "no-store" })
    .then((res) => (res.ok ? res.json() : { videos: [] }))
    .then(async (manifest) => {
      const videos = Array.isArray(manifest.videos) ? manifest.videos : [];
      // 缺片回退：如十连全 3★ 时没有 3star-multi.mp4，退回同品质 single 版本，
      // 避免整段流星动画被跳过（只会退化成白闪）。
      if (!videos.includes(film)) {
        const alt = `${highest}star-single.mp4`;
        if (videos.includes(alt)) {
          film = alt;
          cachedUrl = animCache.get(film);
        }
      }
      if (!videos.includes(film)) {
        flashFallback();
        return;
      }
      try {
        if (!cachedUrl) animProgressSink = (percent) => {
          if (!settled) setVideoBuffer(percent);
        };
        const objectUrl = cachedUrl || await loadAnimFilm(film);
        animProgressSink = null;
        if (settled) return;
        state.lastFilm = film;
        el.meteorVideo.src = objectUrl;
        el.meteorVideo.currentTime = 0;
        el.meteorVideo.onended = afterMeteor;
        el.meteorVideo.onerror = afterMeteor;
        await waitForCanPlay(el.meteorVideo);
        if (settled) return;
        // 流星视频自带音轨：优先带声音播放，被自动播放策略拒绝时回退静音（动画不受影响）。
        el.meteorVideo.muted = false;
        el.meteorVideo.volume = 0.85;
        try {
          await el.meteorVideo.play();
        } catch {
          el.meteorVideo.muted = true;
          await el.meteorVideo.play().catch(afterMeteor);
        }
        if (!settled) {
          el.wishAnimation.classList.remove("buffering");
          el.wishAnimation.classList.add("playing");
        }
      } catch (err) {
        console.warn("meteor buffer failed", err);
        flashFallback();
      }
    })
    .catch(flashFallback);
}

const ELEMENT_COLORS = {
  水: "#4fc3f7", 火: "#ff7043", 雷: "#b388ff", 冰: "#81d4fa", 岩: "#ffca28", 风: "#80cbc4", 草: "#9ccc65",
  water: "#4fc3f7", fire: "#ff7043", electro: "#b388ff", cryo: "#81d4fa", geo: "#ffca28", anemo: "#80cbc4", dendro: "#9ccc65",
};
const SPLASH_MIN_CLICK_MS = 1200;
let splashTimers = [];
let splashReadyAt = 0;
let splashBusy = false;

function clearSplashTimers() {
  splashTimers.forEach(clearTimeout);
  splashTimers = [];
  splashBusy = false;
  el.animSplash.classList.remove("transitioning", "burst", "flash", "silhouette", "crack");
}

function burstTone(record) {
  const stars = starCount(record);
  return stars >= 5 ? "#f0c15a" : stars === 4 ? "#b184f5" : "#6e9bd8";
}

const SPLASH_CRACK_AT = 640;
const SPLASH_SETTLE_AT = 1150;
const SPLASH_TOTAL_AT = 1300;

function showSplash(index) {
  if (el.wishAnimation.classList.contains("hidden")) return;
  const record = animResults[index];
  if (!record) return finishReveal();
  clearSplashTimers();
  splashBusy = true;
  const wasShowing = el.animSplash.classList.contains("show");

  const pose = () => {
    renderSplash(index);
    el.animSplash.style.setProperty("--burst-tone", burstTone(record));
    el.animSplash.classList.add("burst", "silhouette");
  };
  const crack = () => {
    el.animSplash.classList.add("crack");
    playSfx(`reveal-${starCount(record)}star`, 0.55);
  };
  const settle = () => {
    el.animSplash.classList.remove("silhouette", "crack");
    el.animSplash.classList.add("settled");
  };

  if (!wasShowing) {
    pose();
    splashReadyAt = Date.now() + SPLASH_TOTAL_AT + SPLASH_MIN_CLICK_MS;
    splashTimers.push(setTimeout(crack, SPLASH_CRACK_AT));
    splashTimers.push(setTimeout(settle, SPLASH_SETTLE_AT));
    splashTimers.push(setTimeout(clearSplashTimers, SPLASH_TOTAL_AT));
    return;
  }

  const lead = 250;
  el.animSplash.classList.add("transitioning");
  splashReadyAt = Date.now() + lead + SPLASH_TOTAL_AT + SPLASH_MIN_CLICK_MS;
  splashTimers.push(setTimeout(() => {
    el.animSplash.classList.remove("transitioning");
    pose();
  }, lead));
  splashTimers.push(setTimeout(crack, lead + SPLASH_CRACK_AT));
  splashTimers.push(setTimeout(settle, lead + SPLASH_SETTLE_AT));
  splashTimers.push(setTimeout(clearSplashTimers, lead + SPLASH_TOTAL_AT));
}

const STAR_PATH = "M12 1.6l3.09 6.9 7.41.83-5.5 5.02 1.48 7.32L12 17.9l-6.48 3.77 1.48-7.32-5.5-5.02 7.41-.83z";

function starSvg(size = 24) {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true" focusable="false"><path d="${STAR_PATH}"/></svg>`;
}

const VISION_MAP = { 水: "hydro", 火: "pyro", 雷: "electro", 冰: "cryo", 岩: "geo", 风: "anemo", 草: "dendro" };

const MUTE_KEY = "rollcall-genshin:muted";
const SFX_NAMES = ["roll", "obtain", "reveal-3star", "reveal-4star", "reveal-5star", "result-list"];
const sfxPools = {};

function isMuted() {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

function setMuted(value) {
  try {
    localStorage.setItem(MUTE_KEY, value ? "1" : "0");
  } catch {
    // 忽略存储失败
  }
  if (el.sfxToggle) {
    el.sfxToggle.textContent = value ? "🔇" : "🔊";
    el.sfxToggle.setAttribute("aria-pressed", String(!value));
    el.sfxToggle.title = value ? "音效已关闭" : "音效已开启";
  }
}

function preloadSfx() {
  SFX_NAMES.forEach((name) => {
    if (sfxPools[name]) return;
    sfxPools[name] = [0, 1].map(() => {
      const audio = new Audio(`./sfx/${name}.ogg`);
      audio.preload = "auto";
      audio.addEventListener("canplaythrough", () => {}, { once: true });
      audio.load();
      return audio;
    });
  });
}

let audioUnlocked = false;
let sfxHintShown = false;

function unlockAudio() {
  if (audioUnlocked) return;
  audioUnlocked = true;
  if (!SFX_NAMES.length) return;
  preloadSfx();
  SFX_NAMES.forEach((name) => {
    const pool = sfxPools[name];
    if (!pool || !pool[0]) return;
    const audio = pool[0];
    const wasMuted = audio.muted;
    audio.muted = true;
    audio.play()
      .then(() => {
        audio.pause();
        audio.currentTime = 0;
        audio.muted = wasMuted;
      })
      .catch(() => {
        audio.muted = wasMuted;
      });
  });
}

function playSfx(name, volume = 0.6) {
  if (isMuted()) return;
  try {
    if (!sfxPools[name]) preloadSfx();
    const pool = sfxPools[name];
    if (!pool) return;
    const audio = pool.find((item) => item.paused || item.ended) || pool[0];
    try {
      audio.currentTime = 0;
    } catch {
      // 尚未可 seek 时忽略
    }
    audio.volume = Math.max(0.1, Math.min(1, volume));
    audio.play().catch((err) => {
      audioUnlocked = false;
      if (err && err.name === "NotAllowedError" && !sfxHintShown) {
        sfxHintShown = true;
        toast("浏览器拦截了自动播放，点一下页面任意处即可开启音效");
      }
    });
  } catch {
    // 音效失败不影响动画
  }
}

// 六星角色 CG 优先从共享素材库（29-1）拉取，本地 anim/six-single.mp4 仅作兜底。
// 约定：29-1 仓库里放 cg/6star/熊大.mp4（或通用 cg/6star.mp4）。
function probeMediaUrl(url, timeout = 7000) {
  return new Promise((resolve) => {
    const video = document.createElement("video");
    let done = false;
    const stop = (ok) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      video.removeAttribute("src");
      resolve(ok);
    };
    const timer = setTimeout(() => stop(false), timeout);
    video.preload = "metadata";
    video.muted = true;
    video.onloadedmetadata = () => stop(true);
    video.onerror = () => stop(false);
    video.src = url;
  });
}

let sixCgCache = null;

async function resolveSixCgSource() {
  if (sixCgCache) return sixCgCache;
  if (libraryUsable() === true) {
    const name = encodeURIComponent(SIX_STAR_PERSON.name);
    const candidates = libraryUrls([
      `${ASSET_LIBRARY.cgDir}/6star/${name}.mp4`,
      `${ASSET_LIBRARY.cgDir}/6star/${SIX_STAR_PERSON.name}.mp4`,
      `${ASSET_LIBRARY.cgDir}/6star.mp4`,
    ]);
    for (const url of candidates) {
      if (await probeMediaUrl(url)) {
        sixCgCache = { kind: "remote", url };
        return sixCgCache;
      }
    }
  }
  sixCgCache = { kind: "local", film: "six-single.mp4" };
  return sixCgCache;
}

async function applySpecialCg(record) {
  if (!el.animCg) return;
  el.animCg.classList.remove("show");
  el.animCg.style.backgroundImage = "";
  if (starCount(record) < 5) return;
  const url = await resolveSpecialCg(record);
  if (!url || !el.animCg) return;
  el.animCg.style.backgroundImage = `url("${url}")`;
  requestAnimationFrame(() => el.animCg.classList.add("show"));
}

function visionClass(record) {
  if (record?.element) {
    return VISION_MAP[record.element] || (/^[a-z]+$/.test(record.element) ? record.element : "star");
  }
  return "star";
}

function pushLoot(record) {
  if (!el.lootFeed || !record) return;
  const tone = burstTone(record);
  const item = document.createElement("div");
  item.className = "loot-item";
  item.style.setProperty("--loot-tone", tone);
  item.innerHTML = `<span class="loot-icon gi-${visionClass(record)}"></span><span class="loot-name">${escapeHtml(record.name)}</span><span class="loot-qty">×1</span>`;
  el.lootFeed.appendChild(item);
  while (el.lootFeed.children.length > 5) el.lootFeed.firstElementChild.remove();
  setTimeout(() => item.remove(), 4500);
}

function renderSplash(index) {
  animIndex = index;
  animInSplash = true;
  const record = animResults[index];
  if (!record) return finishReveal();
  el.meteorVideo.pause();
  el.wishAnimation.classList.remove("playing");
  el.meteorVideo.classList.add("hidden");
  const candidates = Array.isArray(record.photoCandidates) ? record.photoCandidates : record.photo ? [record.photo] : [];
  const quality = qualityFor(record.quality || "three");
  el.animSplash.style.setProperty("--anim-tone", quality.color);
  el.animFallback.textContent = initials(record.name);
  el.animArt.onerror = () => {
    el.animArt.style.display = "none";
  };
  if (candidates[0]) {
    el.animArt.style.display = "";
    el.animArt.src = candidates[0];
  } else {
    el.animArt.removeAttribute("src");
    el.animArt.style.display = "none";
  }
  el.animName.textContent = record.name;
  const stars = starCount(record);
  el.animStars.innerHTML = Array.from(
    { length: stars },
    (_, i) => `<i class="gi-star" style="animation-delay:${2 + i * 0.15}s"></i>`,
  ).join("");
  if (el.animIcon) {
    el.animIcon.innerHTML = `<span class="gi-icon-glyph gi-${visionClass(record)}"></span>`;
    el.animIcon.style.color = record.element && ELEMENT_COLORS[record.element] ? ELEMENT_COLORS[record.element] : "";
  }
  pushLoot(record);
  el.animSplash.classList.remove("star5", "star4", "star3");
  el.animSplash.classList.add(`star${stars}`);
  el.animSub.textContent = record.class ? `${classLabel(record.class)} · ${record.bannerLabel || "祈愿"}` : "特殊物品";
  el.animOrbs.className = `anim-orbs in star${starCount(record)}`;
  el.animSplash.classList.remove("settled");
  el.animSplash.classList.remove("show");
  void el.animSplash.offsetWidth;
  el.animSplash.classList.add("show");
  void applySpecialCg(record);
}

function finishReveal() {
  animProgressSink = null;
  if (el.lootFeed) el.lootFeed.innerHTML = "";
  clearSplashTimers();
  el.wishAnimation.classList.add("hidden");
  el.wishAnimation.classList.remove("playing");
  el.wishAnimation.classList.remove("buffering");
  el.wishAnimation.classList.remove("flash");
  el.animSplash.classList.remove("show");
  el.meteorVideo.pause();
  showResults(animResults);
}

function advanceReveal() {
  if (!animInSplash) {
    showSplash(animRevealIndex);
    return;
  }
  if (splashBusy || Date.now() < splashReadyAt) return;
  if (animQueuePos + 1 < animQueue.length) {
    animQueuePos += 1;
    showSplash(animQueue[animQueuePos]);
    return;
  }
  finishReveal();
}

function showResults(results) {
  setTimeout(() => { void hydrateEncryptedImages(el.resultGrid || document); }, 60);
  const ordered = results
    .map((record, index) => ({ record, index }))
    .sort((a, b) => starCount(b.record) - starCount(a.record) || a.index - b.index)
    .map((entry) => entry.record);
  state.lastResults = ordered;
  el.resultSub.textContent = `获得 ${results.length} 件名字卡`;
  el.resultScreen.classList.remove("result-flash");
  void el.resultScreen.offsetWidth;
  el.resultScreen.classList.add("result-flash");
  playSfx("result-list", 0.5);
  setTimeout(() => el.resultScreen.classList.remove("result-flash"), 520);
  el.resultGrid.innerHTML = ordered
    .map((record, index) => {
      const quality = qualityFor(record.quality || "three");
      const candidates = Array.isArray(record.photoCandidates) ? record.photoCandidates : record.photo ? [record.photo] : [];
      const photo = candidates[0]
        ? `<img class="result-photo" src="${escapeHtml(candidates[0])}" data-fallbacks="${escapeHtml(JSON.stringify(candidates.slice(1)))}" alt="" onerror="window.__photoFallback(this)" />`
        : `<div class="result-fallback">${escapeHtml(initials(record.name))}</div>`;
      const stars = record.quality === "five" || record.quality === "special" ? 5 : record.quality === "four" ? 4 : 3;
      const qKey = stars >= 5 ? "five" : stars === 4 ? "four" : "three";
      const delay = (index * 0.07).toFixed(3);
      return `<div class="result-cell q-${qKey}" style="--tone:${quality.color};--tone-glow:${quality.glow};--delay:${delay}s;animation-delay:${delay}s">
        <article class="result-card q-${qKey}${record.duplicate ? " is-dup" : ""}" data-result="${index}">
          ${photo}
          <div class="result-badge"><span class="badge-icon gi-${visionClass(record)}"></span><span class="badge-count">${record.duplicate ? `×${record.starglitter}` : escapeHtml(record.class || "特殊")}</span></div>
          <div class="result-stars">${"★".repeat(stars)}</div>
          <div class="result-name">${escapeHtml(record.name)}</div>
          <div class="result-sub">${escapeHtml(record.class ? classLabel(record.class) : "特殊物品")}</div>
        </article>
        <div class="result-pulse"></div>
      </div>`;
    })
    .join("");
  showScreen(el.resultScreen);
}

/* ------------------------------------------------------------------ inventory */

function inventoryItems() {
  const filter = state.inventoryFilter || "all";
  return filter === "all" ? state.history : state.history.filter((entry) => (entry.quality || "three") === filter);
}

function renderInventory() {
  const items = inventoryItems();
  el.inventoryCount.textContent = String(state.history.length);
  el.inventoryTotal.textContent = String(state.history.length);
  [...el.inventoryTabs.querySelectorAll(".inv-tab")].forEach((tab) => {
    tab.classList.toggle("active", tab.dataset.quality === (state.inventoryFilter || "all"));
  });
  el.inventoryGrid.innerHTML = items
    .map((entry) => {
      const quality = qualityFor(entry.quality || "three");
      const candidates = Array.isArray(entry.photoCandidates) ? entry.photoCandidates : entry.photo ? [entry.photo] : [];
      const photo = candidates[0]
        ? `<img class="inv-photo" src="${escapeHtml(candidates[0])}" data-fallbacks="${escapeHtml(JSON.stringify(candidates.slice(1)))}" alt="" onerror="window.__photoFallback(this)" />`
        : `<div class="inv-fallback">${escapeHtml(initials(entry.name))}</div>`;
      const stars = entry.quality === "five" || entry.quality === "special" ? 5 : entry.quality === "four" ? 4 : 3;
      return `<article class="inv-card" data-record="${escapeHtml(entry.id)}" style="--tone:${quality.color};--tone-glow:${quality.glow}">
        ${entry.isNew ? '<span class="inv-new">最新！</span>' : ""}
        ${photo}
        <div class="inv-stars">${"★".repeat(stars)}</div>
        <div class="inv-name">${escapeHtml(entry.name)}</div>
        <div class="inv-meta">${escapeHtml(entry.bannerLabel || "祈愿")} · ${escapeHtml(formatTime(entry.at))}</div>
      </article>`;
    })
    .join("");
  el.inventoryEmpty.classList.toggle("hidden", items.length > 0);
  el.inventoryEmpty.textContent = state.history.length ? "这个分类还没有物品。" : "还没有祈愿物品。";
}

let inventoryReadTimer = null;
let inventoryFrom = "banner";

function markInventoryRead() {
  clearTimeout(inventoryReadTimer);
  inventoryReadTimer = null;
  let changed = false;
  state.history.forEach((item) => {
    if (item.isNew) {
      item.isNew = false;
      changed = true;
    }
  });
  if (changed) {
    save();
    renderInventory();
  }
}

function openInventory(from = "banner") {
  inventoryFrom = from;
  renderInventory();
  clearTimeout(inventoryReadTimer);
  if (state.history.some((item) => item.isNew)) {
    inventoryReadTimer = setTimeout(markInventoryRead, 8000);
  }
  showScreen(el.inventoryScreen);
}

function closeInventory() {
  markInventoryRead();
  if (inventoryFrom === "result") showScreen(el.resultScreen);
  else if (inventoryFrom === "wish") showScreen(el.wishScreen);
  else showScreen(el.bannerScreen);
}

/* ------------------------------------------------------------------ inspect */

let cardViewer = null;
let inspectList = [];
let inspectIndex = 0;
let inspectFrom = "result";
let inspectToken = 0;

function openInspect(record, from = "result", list = null) {
  if (!record) return;
  inspectFrom = from;
  inspectList = list && list.length ? [...list] : state.history.length ? [...state.history] : [record];
  inspectIndex = inspectList.findIndex((item) => item.id === record.id);
  if (inspectIndex < 0) {
    inspectList = [record];
    inspectIndex = 0;
  }
  showScreen(el.inspectScreen);
  renderInspect();
}

function renderInspect() {
  const record = inspectList[inspectIndex];
  if (!record) return;
  const token = ++inspectToken;
  const quality = qualityFor(record.quality || "three");
  if (!record.photoCandidates?.length) {
    record.photoCandidates = record.type === "special"
      ? [specialConfig().image]
      : resolvePhotoCandidates(record, quality.key);
    record.photo = record.photoCandidates[0] || record.photo || "";
  }
  el.inspectKicker.textContent = `正在检视 ${record.bannerLabel || "祈愿"} ${pad(inspectIndex + 1)}/${pad(inspectList.length)}`;
  el.inspectName.textContent = record.name;
  el.inspectTone.textContent = `${record.class ? `${classLabel(record.class)} · ` : ""}${quality.label}`;
  el.inspectProgress.textContent = `${pad(inspectIndex + 1)} / ${pad(inspectList.length)}`;
  el.inspectBar.style.width = `${inspectList.length ? ((inspectIndex + 1) / inspectList.length) * 100 : 0}%`;
  el.inspectDesc.textContent = record.desc || `${record.name} 的祈愿档案。`;
  const prev = inspectList[inspectIndex - 1];
  const next = inspectList[inspectIndex + 1];
  el.inspectPrevName.textContent = prev ? prev.name : "";
  el.inspectNextName.textContent = next ? next.name : "";
  el.inspectPrev.disabled = !prev;
  el.inspectNext.disabled = !next;

  requestAnimationFrame(async () => {
    try {
      if (!cardViewer) cardViewer = new StageViewer(el.cardCanvas, { type: "card" });
      cardViewer.resize();
      await cardViewer.loadCard(record);
      if (token !== inspectToken) return;
      setTimeout(() => cardViewer?.resize(), 100);
    } catch (err) {
      console.error("card viewer failed", err);
      toast("3D 名字卡加载失败");
    }
  });
}

function stepInspect(delta) {
  const next = inspectIndex + delta;
  if (next < 0 || next >= inspectList.length) return;
  inspectIndex = next;
  renderInspect();
}

function closeInspect() {
  if (inspectFrom === "inventory") openInventory(inventoryFrom);
  else if (inspectFrom === "wish") showScreen(el.wishScreen);
  else showScreen(el.resultScreen);
}

/* ------------------------------------------------------------------ roster */

function compressPhoto(file) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const url = URL.createObjectURL(file);
    image.onload = () => {
      const max = 512;
      const scale = Math.min(1, max / Math.max(image.width, image.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/webp", 0.82));
    };
    image.onerror = reject;
    image.src = url;
  });
}

function renderEditor() {
  el.peopleEditor.innerHTML = state.people
    .slice(0, MAX_PEOPLE)
    .map((person) => {
      const tone = personTone(person);
      const photo = resolvePhotoCandidates(person, "three")[0];
      return `<div class="person-row" data-id="${escapeHtml(person.id)}" data-class="${escapeHtml(person.class || "")}" data-no="${escapeHtml(person.no || "")}" style="--tone:${tone.color}">
        <div class="person-photo">${photo ? `<img src="${escapeHtml(photo)}" alt="" />` : `<span>${escapeHtml(initials(person.name))}</span>`}<input class="person-file" type="file" accept="image/*" hidden /></div>
        <input class="person-name" value="${escapeHtml(person.name)}" />
        <input class="person-color" type="color" value="${escapeHtml(person.color)}" />
        <input class="person-desc" value="${escapeHtml(person.desc)}" />
        <button class="person-remove">✕</button>
      </div>`;
    })
    .join("");
  el.editorCount.textContent = `${state.people.length} 人`;
  bindEditorRows();
}

function bindEditorRows() {
  el.peopleEditor.querySelectorAll(".person-row").forEach((row) => {
    const photo = row.querySelector(".person-photo");
    const file = row.querySelector(".person-file");
    photo.addEventListener("click", () => file.click());
    file.addEventListener("change", async () => {
      const image = file.files?.[0];
      if (!image) return;
      try {
        const dataUrl = await compressPhoto(image);
        photo.innerHTML = `<img src="${escapeHtml(dataUrl)}" alt="" /><input class="person-file" type="file" accept="image/*" hidden />`;
        bindEditorRows();
      } catch {
        toast("照片读取失败");
      }
    });
    row.querySelector(".person-remove").addEventListener("click", () => {
      row.remove();
      el.editorCount.textContent = `${el.peopleEditor.querySelectorAll(".person-row").length} 人`;
    });
  });
}

function readEditorPeople() {
  return [...el.peopleEditor.querySelectorAll(".person-row")]
    .map((row, index) => {
      const name = row.querySelector(".person-name").value.trim();
      if (!name) return null;
      return normalizePerson(
        {
          id: row.dataset.id,
          name,
          class: row.dataset.class || "",
          no: row.dataset.no || "",
          photo: row.querySelector(".person-photo img")?.getAttribute("src") || "",
          color: row.querySelector(".person-color").value,
          desc: row.querySelector(".person-desc").value.trim(),
        },
        index,
      );
    })
    .filter(Boolean)
    .slice(0, MAX_PEOPLE);
}

function openRoster() {
  el.photoBase.value = state.config.photoBase || "";
  el.photoPattern.value = state.config.photoPattern || "{class}/{name}.jpg";
  const github = githubConfig();
  el.githubOwner.value = github.owner || "";
  el.githubRepo.value = github.repo || "";
  el.githubBranch.value = github.branch || "main";
  el.githubDir.value = github.dir || "photos";
  el.githubProbe.value = github.probePath || "README.md";
  el.githubProxy.value = github.proxyBase || "/api/github/";
  const special = specialConfig();
  el.specialEnabled.checked = Boolean(special.enabled);
  el.specialName.value = special.name || "";
  el.specialChance.value = String(special.chance ?? 0.001);
  el.specialImage.value = special.image || "";
  el.specialDesc.value = special.desc || "";
  renderEditor();
  el.rosterModal.classList.remove("hidden");
}

function saveRoster() {
  const people = readEditorPeople();
  if (!people.length) {
    toast("至少保留一个人物");
    return;
  }
  state.people = people;
  state.config.photoBase = el.photoBase.value.trim();
  state.config.photoPattern = el.photoPattern.value.trim() || "{class}/{name}.jpg";
  state.config.github = {
    ...githubConfig(),
    owner: el.githubOwner.value.trim(),
    repo: el.githubRepo.value.trim(),
    branch: el.githubBranch.value.trim() || "main",
    dir: el.githubDir.value.trim() || "photos",
    probePath: el.githubProbe.value.trim() || "README.md",
    proxyBase: el.githubProxy.value.trim() || "/api/github/",
  };
  state.config.specialItem = {
    ...specialConfig(),
    enabled: el.specialEnabled.checked,
    name: el.specialName.value.trim() || SPECIAL_DEFAULTS.name,
    chance: Math.min(1, Math.max(0, Number(el.specialChance.value) || 0)),
    image: el.specialImage.value.trim() || SPECIAL_DEFAULTS.image,
    desc: el.specialDesc.value.trim() || SPECIAL_DEFAULTS.desc,
  };
  save();
  el.rosterModal.classList.add("hidden");
  renderBanners();
  toast("点名册、照片、私库设置已更新");
  const github = githubConfig();
  if (github.owner && github.repo) detectGithubMirrors(true);
}

function addPerson() {
  const banner = currentBanner();
  const cls = banner.scope === "class" ? String(banner.class) : availableClasses()[0] || "1";
  const person = makePerson(`人物 ${state.people.length + 1}`, { class: cls, grade: gradeName() });
  const row = document.createElement("div");
  const tone = personTone(person);
  row.className = "person-row";
  row.dataset.id = person.id;
  row.dataset.class = cls;
  row.dataset.no = "";
  row.style.setProperty("--tone", tone.color);
  row.innerHTML = `<div class="person-photo"><span>${escapeHtml(initials(person.name))}</span><input class="person-file" type="file" accept="image/*" hidden /></div>
    <input class="person-name" value="${escapeHtml(person.name)}" />
    <input class="person-color" type="color" value="${escapeHtml(person.color)}" />
    <input class="person-desc" value="${escapeHtml(person.desc)}" />
    <button class="person-remove">✕</button>`;
  el.peopleEditor.appendChild(row);
  bindEditorRows();
  el.editorCount.textContent = `${el.peopleEditor.querySelectorAll(".person-row").length} 人`;
}

async function importPhotos(files) {
  const list = [...files].slice(0, MAX_PEOPLE);
  const banner = currentBanner();
  const cls = banner.scope === "class" ? String(banner.class) : availableClasses()[0] || "1";
  for (const file of list) {
    try {
      const dataUrl = await compressPhoto(file);
      const name = file.name.replace(/\.[^.]+$/, "").slice(0, 40) || `人物 ${state.people.length + 1}`;
      state.people.push(makePerson(name, { class: cls, grade: gradeName(), photo: dataUrl }));
    } catch {
      // skip
    }
  }
  save();
  renderEditor();
  toast(`已导入 ${list.length} 张照片`);
}

/* ------------------------------------------------------------------ events */

function bind() {
  el.bannerGrid.addEventListener("click", (event) => {
    const card = event.target.closest("[data-banner]");
    if (card) openWish(card.dataset.banner);
  });
  $("#btnBackBanners").addEventListener("click", () => showScreen(el.bannerScreen));
  $("#btnWishNavBanners").addEventListener("click", () => showScreen(el.bannerScreen));
  $("#btnWishNavHistory").addEventListener("click", () => openInventory("wish"));
  if (el.wishPoolSelect) {
    el.wishPoolSelect.addEventListener("change", () => {
      openWish(el.wishPoolSelect.value);
    });
  }
  $("#btnWish1").addEventListener("click", () => doWish(1));
  $("#btnWish10").addEventListener("click", () => doWish(10));
  el.btnAnimSkip.addEventListener("click", (event) => {
    event.stopPropagation();
    finishReveal();
  });
  el.wishAnimation.addEventListener("click", () => {
    if (!el.wishAnimation.classList.contains("hidden")) advanceReveal();
  });
  $("#btnResultClose").addEventListener("click", () => showScreen(el.wishScreen));
  $("#btnAgain1").addEventListener("click", () => doWish(1));
  $("#btnAgain10").addEventListener("click", () => doWish(10));
  $("#btnResultInventory").addEventListener("click", () => openInventory("result"));
  el.resultGrid.addEventListener("click", (event) => {
    const card = event.target.closest("[data-result]");
    if (!card) return;
    const record = state.lastResults?.[Number(card.dataset.result)];
    if (record) openInspect(record, "result", state.lastResults);
  });
  $("#btnInventory").addEventListener("click", () => openInventory("banner"));
  $("#btnBackFromInventory").addEventListener("click", closeInventory);
  el.inventoryTabs.addEventListener("click", (event) => {
    const tab = event.target.closest("[data-quality]");
    if (!tab) return;
    state.inventoryFilter = tab.dataset.quality;
    save();
    renderInventory();
  });
  el.inventoryGrid.addEventListener("click", (event) => {
    const card = event.target.closest("[data-record]");
    if (!card) return;
    const record = state.history.find((item) => item.id === card.dataset.record);
    if (record) openInspect(record, "inventory", inventoryItems());
  });
  $("#btnCloseInspect").addEventListener("click", closeInspect);
  el.inspectPrev.addEventListener("click", () => stepInspect(-1));
  el.inspectNext.addEventListener("click", () => stepInspect(1));

  // 点名册设置界面已移除，相关绑定与函数保留但不再接入 UI。

  document.addEventListener("keydown", (event) => {
    if (event.target instanceof HTMLInputElement) return;
    if (event.key === "Escape") {
      if (!el.wishAnimation.classList.contains("hidden")) finishReveal();
      else if (!el.inspectScreen.classList.contains("hidden")) closeInspect();
      else if (el.rosterModal && !el.rosterModal.classList.contains("hidden")) el.rosterModal.classList.add("hidden");
      else if (!el.inventoryScreen.classList.contains("hidden")) closeInventory();
      else if (!el.resultScreen.classList.contains("hidden")) showScreen(el.wishScreen);
    }
    if (!el.inspectScreen.classList.contains("hidden")) {
      if (event.key === "ArrowLeft") stepInspect(-1);
      if (event.key === "ArrowRight") stepInspect(1);
    }
  });
}

function renderLoadingCards() {
  if (!el.loadingCards) return;
  const people = state.people.slice(0, 5);
  const fallbackPhotos = Array.from({ length: 5 }, (_, i) => `./img/avatar-${String(i + 1).padStart(2, "0")}.webp`);
  el.loadingCards.innerHTML = fallbackPhotos
    .map((fallback, index) => {
      const person = people[index];
      const src = person ? resolvePhotoCandidates(person, "three")[0] : fallback;
      const name = person?.name || "";
      return `<div class="loading-card" data-loading-card="${index}">
        <img src="${escapeHtml(src || fallback)}" alt="" onload="this.nextElementSibling.style.display='none'" onerror="this.style.display='none'" />
        <span class="loading-card-fallback">${escapeHtml(initials(name || "?"))}</span>
        ${index === 3 ? '<b class="loading-card-badge">!</b>' : ""}
      </div>`;
    })
    .join("");
}

function updateLoadingCards(percent) {
  if (!el.loadingCards) return;
  const cards = [...el.loadingCards.querySelectorAll(".loading-card")];
  const active = Math.min(cards.length - 1, Math.floor((percent / 100) * cards.length));
  cards.forEach((card, index) => {
    card.classList.toggle("done", index < active);
    card.classList.toggle("active", index === active);
  });
}

function setLoading(percent, text) {
  const value = Math.max(0, Math.min(100, percent));
  if (el.loadingFill) el.loadingFill.style.width = `${value}%`;
  if (el.loadingIconsFill) {
    el.loadingIconsFill.style.clipPath = `inset(0 ${100 - value}% 0 0)`;
  }
  if (el.loadingText) el.loadingText.textContent = text || (value < 5 ? "Connecting" : "");
  if (el.loadingPercent) el.loadingPercent.textContent = value > 0 ? `${Math.round(value)}%` : "";
  updateLoadingCards(value);
}

async function init() {
  renderLoadingCards();
  setLoading(0, "Connecting");
  await wait(220);
  await loadConfig();
  setLoading(20, "");
  await wait(360);
  if (!state.people.length) await loadRoster();
  renderLoadingCards();
  setLoading(56, "");
  await wait(420);
  bind();
  renderBanners();
  installImageGuards();
  installWatermark();
  void hydrateEncryptedImages();
  renderInventory();
  openWish(state.bannerId || "grade");
  setLoading(84, "");
  await wait(380);
  if (state.history.length === 0) setTimeout(() => toast("选择年级祈愿或班级祈愿开始"), 600);
  const github = githubConfig();
  if (github.owner && github.repo && !github.preferred) {
    setTimeout(() => detectGithubMirrors(true), 800);
  }
  setLoading(84, "下载视频素材");
  try {
    await preloadAnimVideos((percent) => {
      setLoading(84 + Math.round(percent * 0.14), "下载视频素材");
    });
  } catch (err) {
    // 视频素材下载失败不应阻塞进入：流星动画会用白闪兜底。
    console.warn("anim preload skipped", err);
  }
  setLoading(100, "");
  setTimeout(() => el.loadingScreen.classList.add("hide"), 650);
  // 探测有上限地等待：拿不到结论就按"不可用"处理，不拖慢启动
  await Promise.race([probeProxy(), new Promise((resolve) => setTimeout(resolve, 2000))]);
  void purgeOldAnimCaches();
  void probeLibrary();
  preloadSfx();
  setMuted(isMuted());
  if (el.sfxToggle) {
    el.sfxToggle.addEventListener("click", () => {
      const next = !isMuted();
      setMuted(next);
      if (!next) playSfx("obtain", 0.4);
      toast(next ? "音效已关闭" : "音效已开启");
    });
  }
}

function debugReveal(results) {
  if (!prepareReveal(results)) {
    showResults(results);
    return;
  }
  el.wishAnimation.classList.remove("buffering");
  showSplash(animQueue[0] ?? animRevealIndex);
}

function debugAdvance() {
  splashBusy = false;
  splashReadyAt = 0;
  advanceReveal();
}

function debugState() {
  return {
    queue: [...animQueue],
    pos: animQueuePos,
    name: el.animName.textContent,
    classes: el.animSplash.className,
    animationHidden: el.wishAnimation.classList.contains("hidden"),
    resultVisible: !el.resultScreen.classList.contains("hidden"),
  };
}

window.__wishroll = {
  state, doWish, openWish, openInventory, openInspect, renderBanners, finishReveal,
  debugReveal, debugAdvance, debugState,
  preloadAnimVideos,
  animPreloadStarted: () => Boolean(animPreloadPromise),
  animCacheSize: () => animCache.size,
  animSourcesFor: (film) => animSources(film),
  lastFilm: () => state.lastFilm || "",
};
init();
















































// ===== 照片防下载（表层加固）=====
// 注意：这些只能挡住普通用户，截图/开发者工具仍然绕得过。
function installImageGuards() {
  document.addEventListener("contextmenu", (event) => {
    const target = event.target;
    if (target instanceof HTMLImageElement) event.preventDefault();
  });
  document.addEventListener("dragstart", (event) => {
    const target = event.target;
    if (target instanceof HTMLImageElement) event.preventDefault();
  });
}

// 动态水印：叠加极淡的站点标识，泄露截图可追溯来源
function installWatermark() {
  if (document.getElementById("photoWatermark")) return;
  const layer = document.createElement("div");
  layer.id = "photoWatermark";
  layer.setAttribute("aria-hidden", "true");
  layer.textContent = "";
  document.body.appendChild(layer);
}
