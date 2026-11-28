import {
  defaultPeople,
  formatTime,
  makePerson,
  makeRecord,
  normalizePerson,
  peopleFromRoster,
  personTone,
  qualityFor,
  QUALITIES,
} from "./data.js";
import { StageViewer } from "./viewer.js";

const STORAGE_KEY = "rollcall-name-case:v2";
const LEGACY_KEY = "rollcall-name-case:v1";
const MAX_HISTORY = 200;
const MAX_PEOPLE = 1000;
const REEL_LENGTH = 52;
const REEL_WINNER = 43;
const CARD_STEP = 340;

const SPECIAL_DEFAULTS = {
  enabled: true,
  name: "罕见的特殊物品",
  label: "特殊",
  short: "★",
  chance: 0.012,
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

const el = {
  caseScreen: $("#caseScreen"),
  caseBrowserScreen: $("#caseBrowserScreen"),
  idleScreen: $("#idleScreen"),
  openingScreen: $("#openingScreen"),
  inspectScreen: $("#inspectScreen"),
  caseCanvas: $("#caseCanvas"),
  cardCanvas: $("#cardCanvas"),
  caseFallback: $("#caseFallback"),
  caseBrowserGrid: $("#caseBrowserGrid"),
  caseBrowserCount: $("#caseBrowserCount"),
  currentCaseLabel: $("#currentCaseLabel"),
  browserHistoryCount: $("#browserHistoryCount"),
  photoBase: $("#photoBase"),
  photoPattern: $("#photoPattern"),
  specialEnabled: $("#specialEnabled"),
  specialName: $("#specialName"),
  specialChance: $("#specialChance"),
  specialImage: $("#specialImage"),
  specialDesc: $("#specialDesc"),
  githubOwner: $("#githubOwner"),
  githubRepo: $("#githubRepo"),
  githubBranch: $("#githubBranch"),
  githubDir: $("#githubDir"),
  githubProxy: $("#githubProxy"),
  githubProbe: $("#githubProbe"),
  mirrorStatus: $("#mirrorStatus"),
  btnDetectMirrors: $("#btnDetectMirrors"),
  lootGrid: $("#lootGrid"),
  lootCount: $("#lootCount"),
  historyCount: $("#historyCount"),
  openingRound: $("#openingRound"),
  openingCaseName: $("#openingCaseName"),
  openingStrip: $("#openingStrip"),
  reel: $("#reel"),
  resultPanel: $("#resultPanel"),
  resultKicker: $("#resultKicker"),
  resultName: $("#resultName"),
  resultMeta: $("#resultMeta"),
  inspectKicker: $("#inspectKicker"),
  inspectName: $("#inspectName"),
  inspectTone: $("#inspectTone"),
  inspectProgress: $("#inspectProgress"),
  inspectDesc: $("#inspectDesc"),
  inspectBar: $("#inspectBar"),
  inspectPrev: $("#btnInspectPrev"),
  inspectNext: $("#btnInspectNext"),
  inspectPrevName: $("#inspectPrevName"),
  inspectNextName: $("#inspectNextName"),
  rosterModal: $("#rosterModal"),
  peopleEditor: $("#peopleEditor"),
  editorCount: $("#editorCount"),
  bulkPhotos: $("#bulkPhotos"),
  inventoryScreen: $("#inventoryScreen"),
  inventoryTotal: $("#inventoryTotal"),
  historyGrid: $("#historyGrid"),
  historyEmpty: $("#historyEmpty"),
  inventoryTabs: $("#inventoryTabs"),
  inventoryCases: $("#inventoryCases"),
  inventoryCaseCount: $("#inventoryCaseCount"),
  caseInventoryGrid: $("#caseInventoryGrid"),
  caseMenu: $("#caseMenu"),
  toast: $("#toast"),
  soundBtn: $("#btnSound"),
};

const defaultState = () => ({
  people: [],
  config: {
    photoBase: "",
    photoPattern: "",
    photoVariants: [],
    grade: "",
    caseWeights: {},
    specialItem: {},
    github: {},
  },
  caseId: "grade",
  caseStorage: [],
  inventoryFilter: "all",
  round: 1,
  history: [],
  lastPick: null,
  sound: true,
});

function loadState() {
  try {
    let raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) raw = localStorage.getItem(LEGACY_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw);
    let people = [];
    if (Array.isArray(parsed.people) && parsed.people.length) {
      people = parsed.people.map(normalizePerson);
    } else if (Array.isArray(parsed.roster) && parsed.roster.length) {
      people = parsed.roster.map(normalizePerson);
    }
    return {
      ...defaultState(),
      ...parsed,
      people,
      config: { ...defaultState().config, ...(parsed.config || {}) },
      caseId: parsed.caseId || (parsed.classFilter && parsed.classFilter !== "all" ? `class-${parsed.classFilter}` : "grade"),
      inventoryFilter: parsed.inventoryFilter || "all",
      history: Array.isArray(parsed.history) ? parsed.history.slice(0, MAX_HISTORY) : [],
    };
  } catch {
    return defaultState();
  }
}

let state = loadState();
let opening = false;
let caseViewer = null;
let cardViewer = null;
let caseTimer = null;
let inspectFrom = "case";
let inventoryFrom = "browser";
let inventoryReadTimer = null;

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch (err) {
    toast("照片太多，浏览器存储已满；请减少人数或降低照片尺寸");
    console.warn("storage failed", err);
    return false;
  }
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function initials(name) {
  const value = String(name).trim();
  return value ? [...value].slice(0, 1).join("").toUpperCase() : "?";
}

function pad(n) {
  return String(n).padStart(2, "0");
}

function setToneVars(node, tone) {
  node.style.setProperty("--tone", tone.color);
  node.style.setProperty("--tone-glow", tone.glow);
}

function classLabel(value) {
  return value ? `${value}班` : "未分班";
}

function availableClasses() {
  return [...new Set(state.people.map((person) => String(person.class || "")).filter(Boolean))].sort(
    (a, b) => Number(a) - Number(b) || a.localeCompare(b),
  );
}

function gradeName() {
  return state.config.grade || state.people.find((person) => person.grade)?.grade || "年级";
}

function caseList() {
  return [
    {
      id: "grade",
      label: `${gradeName()} · 年级箱`,
      scope: "grade",
      weights: state.config.caseWeights?.grade || { normal: 55, rare: 28, epic: 13, legendary: 4 },
    },
    ...availableClasses().map((cls) => ({
      id: `class-${cls}`,
      label: `${classLabel(cls)}点名箱`,
      scope: "class",
      class: cls,
      weights: state.config.caseWeights?.class || { normal: 70, rare: 22, epic: 7, legendary: 1 },
    })),
  ];
}

function currentCase() {
  const list = caseList();
  return list.find((entry) => entry.id === state.caseId) || list[0];
}

function casePeople(caseInfo = currentCase()) {
  if (!caseInfo || caseInfo.scope === "grade") return state.people;
  return state.people.filter((person) => String(person.class) === String(caseInfo.class));
}

function filteredPeople() {
  return casePeople();
}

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

function resolvePhotoCandidates(person, quality = "normal") {
  const candidates = [];
  if (person?.photos?.[quality]) return [person.photos[quality]];
  let pattern = state.config.photoPattern;
  let manualBase = state.config.photoBase;
  if (quality && quality !== "normal" && Array.isArray(state.config.photoVariants)) {
    const variant = state.config.photoVariants.find((entry) => entry.quality === quality);
    if (variant) {
      pattern = variant.pattern;
      manualBase = variant.base || state.config.photoBase;
    }
  }
  if (person?.photo) candidates.push(person.photo);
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

function resolvePhoto(person, quality = "normal") {
  return resolvePhotoCandidates(person, quality)[0] || "";
}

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

async function probeMirror(url) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(url, { method: "HEAD", cache: "no-store", signal: controller.signal });
    return res.ok;
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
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
  const path = github.probePath
    ? String(github.probePath).replace(/^\/+/, "")
    : [github.dir, fillPattern(person, state.config.photoPattern)].filter(Boolean).join("/");
  const results = [];
  for (const mirror of github.mirrors) {
    const url = mirrorUrl(mirror.template, path);
    const ok = await probeMirror(url);
    results.push({ name: mirror.name, url, ok });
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
  if (!silent) {
    toast(firstOk ? `镜像源可用：${firstOk.name}` : "没有检测到可用镜像源");
  }
  return results;
}

function makeSpecialRecord(round, caseInfo) {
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
    round,
    at: Date.now(),
    caseId: caseInfo?.id || "grade",
    caseLabel: caseInfo?.label || "点名箱",
    isNew: true,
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
      caseWeights: {
        grade: state.config.caseWeights?.grade || config.caseWeights?.grade || { normal: 55, rare: 28, epic: 13, legendary: 4 },
        class: state.config.caseWeights?.class || config.caseWeights?.class || { normal: 70, rare: 22, epic: 7, legendary: 1 },
      },
      specialItem: {
        ...(config.specialItem || {}),
        ...(state.config.specialItem || {}),
      },
      github: {
        ...(config.github || {}),
        ...(state.config.github || {}),
      },
    };
  } catch {
    // config is optional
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

function caseTileMarkup(entry) {
  const count = casePeople(entry).length;
  const active = entry.id === state.caseId;
  const stored = state.caseStorage.some((item) => item.caseId === entry.id);
  const badge = stored ? "已存入" : entry.scope === "grade" ? "年级" : "可开启";
  return `<button class="case-tile${active ? " active" : ""}" data-case-id="${escapeHtml(entry.id)}">
    <div class="case-tile-art"><span class="case-body"></span><span class="case-latch"></span><span class="case-logo">CS</span></div>
    <div class="case-tile-name">${escapeHtml(entry.label)}</div>
    <div class="case-tile-meta">${count} 人</div>
    <div class="case-tile-badge">${badge}</div>
  </button>`;
}

function renderCaseSurfaces() {
  const list = caseList();
  if (!list.some((entry) => entry.id === state.caseId)) state.caseId = list[0].id;
  const markup = list.map(caseTileMarkup).join("");
  el.caseBrowserGrid.innerHTML = markup;
  el.caseBrowserCount.textContent = `${list.length} 个箱子`;
  el.caseInventoryGrid.innerHTML = markup;
  el.inventoryCaseCount.textContent = `${list.length} 个`;
  el.currentCaseLabel.textContent = currentCase()?.label || "点名箱";
}

function selectCase(id) {
  if (!caseList().some((entry) => entry.id === id)) return;
  state.caseId = id;
  save();
  renderCaseSurfaces();
  renderLoot();
  renderHistory();
}

function openCaseScreen(id) {
  if (id) selectCase(id);
  showCaseScreen();
}

let menuCaseId = null;

function showCaseMenu(x, y, caseId) {
  menuCaseId = caseId;
  el.caseMenu.classList.remove("hidden");
  const rect = el.caseMenu.getBoundingClientRect();
  const left = Math.min(x, window.innerWidth - rect.width - 8);
  const top = Math.min(y, window.innerHeight - rect.height - 8);
  el.caseMenu.style.left = `${Math.max(8, left)}px`;
  el.caseMenu.style.top = `${Math.max(8, top)}px`;
}

function hideCaseMenu() {
  el.caseMenu.classList.add("hidden");
  menuCaseId = null;
}

function storeCase(caseId) {
  const info = caseList().find((entry) => entry.id === caseId);
  if (!info) return;
  state.caseStorage.push({
    id: `${Date.now().toString(36)}-${Math.floor(Math.random() * 1e5).toString(36)}`,
    caseId,
    caseLabel: info.label,
    at: Date.now(),
  });
  save();
  renderCaseSurfaces();
  toast(`已存入库存存储组件：${info.label}`);
}

function sellCase(caseId) {
  const index = state.caseStorage.findIndex((item) => item.caseId === caseId);
  if (index >= 0) {
    const [sold] = state.caseStorage.splice(index, 1);
    save();
    renderCaseSurfaces();
    toast(`已出售：${sold.caseLabel}（模拟）`);
  } else {
    toast("社区市场未接入；可先「存入库存存储组件」");
  }
}

function toast(message) {
  el.toast.textContent = message;
  el.toast.classList.add("on");
  window.clearTimeout(toast._timer);
  toast._timer = window.setTimeout(() => el.toast.classList.remove("on"), 2100);
}

let audio = null;

function beep(freq = 520, duration = 0.045, gain = 0.035, type = "square") {
  if (!state.sound) return;
  try {
    if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === "suspended") audio.resume();
    const osc = audio.createOscillator();
    const amp = audio.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    amp.gain.setValueAtTime(gain, audio.currentTime);
    amp.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + duration);
    osc.connect(amp).connect(audio.destination);
    osc.start();
    osc.stop(audio.currentTime + duration);
  } catch {
    // optional
  }
}

// --------------------------------------------------------------------- photo

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error || new Error("read failed"));
    reader.readAsDataURL(file);
  });
}

async function compressPhoto(file, maxSize = 512) {
  const dataUrl = await readFileAsDataUrl(file);
  const img = await loadImage(dataUrl);
  const ratio = Math.min(1, maxSize / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.width * ratio));
  canvas.height = Math.max(1, Math.round(img.height * ratio));
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  try {
    return canvas.toDataURL("image/webp", 0.82);
  } catch {
    return canvas.toDataURL("image/jpeg", 0.82);
  }
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image load failed"));
    img.src = src;
  });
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

function photoMarkup(person, className, quality = "normal") {
  const candidates = resolvePhotoCandidates(person, quality);
  const src = candidates[0] || "";
  if (!src) return `<span class="avatar-fallback">${escapeHtml(initials(person.name))}</span>`;
  const rest = candidates.slice(1);
  return `<img class="${className}" src="${escapeHtml(src)}" data-fallbacks="${escapeHtml(JSON.stringify(rest))}" alt="" loading="lazy" onerror="window.__photoFallback(this)" />`;
}

// --------------------------------------------------------------------- render

function specialLootMarkup(record) {
  return `<button class="loot-item loot-item--special" data-special="1" style="--tone:${record.color};--tone-glow:${record.toneGlow}">
    <div class="loot-tone">${escapeHtml(record.qualityShort)} ${escapeHtml(record.qualityLabel)}</div>
    <div class="loot-avatar loot-avatar--special"><img src="${escapeHtml(record.photo)}" alt="" /></div>
    <div class="loot-name">${escapeHtml(record.name)}</div>
    <div class="loot-meta">SPECIAL ITEM</div>
  </button>`;
}

function renderLoot() {
  const people = filteredPeople();
  const special = specialConfig();
  const specialRecord = special.enabled ? makeSpecialRecord(state.round, currentCase()) : null;
  el.lootGrid.innerHTML =
    people
      .map((person) => {
        const tone = personTone(person);
        return `<button class="loot-item" data-id="${escapeHtml(person.id)}" style="--tone:${tone.color};--tone-glow:${tone.glow}">
          <div class="loot-tone">${escapeHtml(tone.label)}</div>
          <div class="loot-avatar">${photoMarkup(person, "loot-photo")}</div>
          <div class="loot-name">${escapeHtml(person.name)}</div>
          <div class="loot-meta">${person.class ? escapeHtml(classLabel(person.class)) : "PHOTO CARD"}</div>
        </button>`;
      })
      .join("") + (specialRecord ? specialLootMarkup(specialRecord) : "");
  const caseInfo = currentCase();
  const scope = caseInfo ? caseInfo.label : "点名箱";
  el.lootCount.textContent = `${people.length + (specialRecord ? 1 : 0)} 项 · ${scope}`;
}

function inventoryItems() {
  const filter = state.inventoryFilter || "all";
  if (filter === "cases") return [];
  return filter === "all" ? state.history : state.history.filter((entry) => (entry.quality || "normal") === filter);
}

function renderHistory() {
  const items = inventoryItems();
  const casesOnly = (state.inventoryFilter || "all") === "cases";
  el.historyCount.textContent = String(state.history.length);
  el.browserHistoryCount.textContent = String(state.history.length);
  el.inventoryTotal.textContent = String(state.history.length);
  [...el.inventoryTabs.querySelectorAll(".inv-tab")].forEach((tab) => {
    tab.classList.toggle("active", tab.dataset.quality === (state.inventoryFilter || "all"));
  });
  el.historyGrid.classList.toggle("hidden", casesOnly);
  el.inventoryCases.classList.remove("hidden");
  el.historyGrid.innerHTML = items
    .map((entry) => {
      const tone = personTone(entry);
      const quality = qualityFor(entry.quality || "normal");
      const candidates = Array.isArray(entry.photoCandidates) && entry.photoCandidates.length
        ? entry.photoCandidates
        : entry.photo
          ? [entry.photo]
          : [];
      const photo = candidates[0] || "";
      const photoHtml = photo
        ? `<img class="history-photo" src="${escapeHtml(photo)}" data-fallbacks="${escapeHtml(JSON.stringify(candidates.slice(1)))}" alt="" loading="lazy" onerror="window.__photoFallback(this)" />`
        : `<div class="history-photo-fallback">${escapeHtml(initials(entry.name))}</div>`;
      return `<article class="history-card${entry.isNew ? " is-new" : ""}" data-record="${escapeHtml(entry.id)}" style="--tone:${quality.color};--tone-glow:${quality.glow}">
        ${entry.isNew ? '<span class="history-new">最新！</span>' : ""}
        ${photoHtml}
        <div class="history-round">${escapeHtml(quality.label)} · ${escapeHtml(entry.qualityShort || quality.short)}</div>
        <div class="history-name">${escapeHtml(entry.name)}</div>
        <div class="history-meta">${entry.class ? `${escapeHtml(classLabel(entry.class))} · ` : ""}${escapeHtml(entry.caseLabel || "点名箱")}</div>
        <div class="history-time">ROUND ${pad(entry.round)} · ${escapeHtml(formatTime(entry.at))}</div>
      </article>`;
    })
    .join("");
  el.historyEmpty.classList.toggle("hidden", casesOnly || items.length > 0);
  if (!items.length) el.historyEmpty.textContent = casesOnly ? "" : state.history.length ? "这个品质还没有物品。" : "还没有点名库存物品。";
}

function renderEditor() {
  el.peopleEditor.innerHTML = state.people
    .map((person) => {
      const tone = personTone(person);
      return `<div class="person-row" data-id="${escapeHtml(person.id)}" data-class="${escapeHtml(person.class || "")}" data-no="${escapeHtml(person.no || "")}" style="--tone:${tone.color}">
        <div class="person-photo" title="${escapeHtml(person.class ? classLabel(person.class) : "点击换照片")}">
          ${photoMarkup(person, "person-photo-img")}
          <input class="person-file" type="file" accept="image/*" hidden />
        </div>
        <input class="person-name" value="${escapeHtml(person.name)}" placeholder="名字" title="${escapeHtml(person.class ? classLabel(person.class) : "")}" />
        <input class="person-color" type="color" value="${escapeHtml(person.color)}" title="卡片颜色" />
        <input class="person-desc" value="${escapeHtml(person.desc)}" placeholder="简介" />
        <button class="person-remove" title="删除">✕</button>
      </div>`;
    })
    .join("");
  el.editorCount.textContent = `${state.people.length} 人`;
  bindEditorRows();
}

function bindEditorRows() {
  [...el.peopleEditor.querySelectorAll(".person-row")].forEach((row) => {
    const photo = row.querySelector(".person-photo");
    const file = row.querySelector(".person-file");
    const color = row.querySelector(".person-color");
    photo.addEventListener("click", () => file.click());
    file.addEventListener("change", async () => {
      const selected = file.files?.[0];
      if (!selected) return;
      try {
        const dataUrl = await compressPhoto(selected);
        let img = photo.querySelector("img");
        if (!img) {
          img = document.createElement("img");
          img.className = "person-photo-img";
          img.alt = "";
          photo.insertBefore(img, photo.firstChild);
        }
        img.src = dataUrl;
        photo.dataset.photo = dataUrl;
        photo.style.setProperty("--tone", color.value);
      } catch (err) {
        console.error(err);
        toast("照片读取失败，换一张试试");
      }
    });
    color.addEventListener("input", () => {
      photo.style.setProperty("--tone", color.value);
    });
    row.querySelector(".person-remove").addEventListener("click", () => {
      row.remove();
      updateEditorCount();
    });
  });
}

function updateEditorCount() {
  el.editorCount.textContent = `${el.peopleEditor.querySelectorAll(".person-row").length} 人`;
}

function readEditorPeople() {
  const rows = [...el.peopleEditor.querySelectorAll(".person-row")];
  return rows
    .map((row, index) => {
      const name = row.querySelector(".person-name").value.trim();
      if (!name) return null;
      const photoEl = row.querySelector(".person-photo img");
      return normalizePerson(
        {
          id: row.dataset.id,
          name,
          class: row.dataset.class || "",
          no: row.dataset.no || "",
          photo: photoEl?.getAttribute("src") || "",
          color: row.querySelector(".person-color").value,
          desc: row.querySelector(".person-desc").value.trim(),
        },
        index,
      );
    })
    .filter(Boolean)
    .slice(0, MAX_PEOPLE);
}

// --------------------------------------------------------------------- case

function pickQuality(weights) {
  const entries = Object.entries(weights || { normal: 1 }).filter(([, value]) => Number(value) > 0);
  const total = entries.reduce((sum, [, value]) => sum + Number(value), 0);
  let roll = Math.random() * total;
  for (const [key, value] of entries) {
    roll -= Number(value);
    if (roll <= 0) return qualityFor(key);
  }
  return qualityFor(entries.at(-1)?.[0]);
}

function pickCard(allowSpecial = false) {
  const special = specialConfig();
  if (allowSpecial && special.enabled && Math.random() < Number(special.chance || 0)) {
    return { special: true, record: makeSpecialRecord(state.round, currentCase()) };
  }
  const pool = casePeople();
  if (!pool.length) return null;
  let person = pool[Math.floor(Math.random() * pool.length)];
  if (pool.length > 1 && person.name === state.lastPick?.name) {
    person = pool[(pool.indexOf(person) + 1 + Math.floor(Math.random() * (pool.length - 1))) % pool.length];
  }
  return { person, quality: pickQuality(currentCase()?.weights) };
}

function reelCard(card, index) {
  if (card.special) {
    return `<div class="reel-item reel-item--special${index === REEL_WINNER ? " winner" : ""}" data-index="${index}" style="--tone:${card.record.color};--tone-glow:${card.record.toneGlow}">
      <div class="reel-tone">${escapeHtml(card.record.qualityShort)} ${escapeHtml(card.record.qualityLabel)}</div>
      <div class="reel-avatar reel-avatar--special"><img src="${escapeHtml(card.record.photo)}" alt="" /></div>
      <div class="reel-name">${escapeHtml(card.record.name)}</div>
      <div class="reel-meta">SPECIAL / ${pad(index + 1)}</div>
    </div>`;
  }
  const person = card.person;
  const quality = card.quality;
  return `<div class="reel-item${index === REEL_WINNER ? " winner" : ""}" data-index="${index}" style="--tone:${quality.color};--tone-glow:${quality.glow}">
    <div class="reel-tone">${escapeHtml(quality.label)} · ${escapeHtml(quality.short)}</div>
    <div class="reel-avatar">${photoMarkup(person, "reel-photo", quality.key)}</div>
    <div class="reel-name">${escapeHtml(person.name)}</div>
    <div class="reel-meta">${escapeHtml(classLabel(person.class))} / ${pad(index + 1)}</div>
  </div>`;
}

function buildReel(winnerCard) {
  const cards = [];
  for (let i = 0; i < REEL_LENGTH; i += 1) {
    cards.push(i === REEL_WINNER ? winnerCard : pickCard(false));
  }
  el.reel.innerHTML = cards.map((card, index) => reelCard(card, index)).join("");
}

function openCase() {
  if (opening) return;
  const pool = casePeople();
  if (!pool.length) {
    toast("当前箱子没有人物，请切换箱子或添加人物");
    return;
  }
  opening = true;
  state.lastPick = null;
  save();
  el.caseScreen.classList.add("hidden");
  el.inspectScreen.classList.add("hidden");
  el.resultPanel.classList.add("hidden");
  el.openingScreen.classList.remove("hidden");
  el.openingCaseName.textContent = currentCase()?.label || "点名箱";
  el.openingStrip.innerHTML = pool
    .slice(0, 8)
    .map((person) => {
      const tone = personTone(person);
      return `<div class="opening-strip-item" style="--tone:${tone.color}">${photoMarkup(person, "opening-strip-photo")}</div>`;
    })
    .join("");
  el.openingRound.textContent = `ROUND ${pad(state.round)}`;

  const winnerCard = pickCard(true);
  if (!winnerCard) {
    opening = false;
    el.openingScreen.classList.add("hidden");
    showCaseScreen();
    return;
  }
  buildReel(winnerCard);

  el.reel.style.transition = "none";
  el.reel.style.transform = "translate3d(0, 0, 0)";
  void el.reel.offsetWidth;

  const windowWidth = el.reel.parentElement.clientWidth;
  const winnerEl = el.reel.querySelector(`.reel-item[data-index="${REEL_WINNER}"]`);
  const targetCenter = winnerEl
    ? winnerEl.offsetLeft + winnerEl.offsetWidth / 2
    : REEL_WINNER * CARD_STEP + 170;
  const jitter = 0;
  const targetX = windowWidth / 2 - targetCenter + jitter;

  window.setTimeout(() => {
    el.reel.style.transition = "transform 5.4s cubic-bezier(0.08, 0.7, 0.12, 1)";
    el.reel.style.transform = `translate3d(${targetX}px, 0, 0)`;
    beep(110, 0.08, 0.02, "sawtooth");
  }, 40);

  window.clearTimeout(caseTimer);
  caseTimer = window.setTimeout(() => finishCase(winnerCard), 5600);
}

function finishCase(winnerCard) {
  const round = state.round;
  const caseInfo = currentCase();
  const person = winnerCard.person;
  const quality = winnerCard.special ? qualityFor("special") : winnerCard.quality;
  const record = winnerCard.special
    ? {
        ...winnerCard.record,
        round,
        caseId: caseInfo?.id || "grade",
        caseLabel: caseInfo?.label || "点名箱",
      }
    : makeRecord(person, round, {
        quality,
        caseId: caseInfo?.id || "grade",
        caseLabel: caseInfo?.label || "点名箱",
        photo: resolvePhotoCandidates(person, quality.key)[0] || "",
        photoCandidates: resolvePhotoCandidates(person, quality.key),
        isNew: true,
      });
  state.history.forEach((item) => {
    item.isNew = false;
  });
  state.history.unshift(record);
  state.history = state.history.slice(0, MAX_HISTORY);
  state.lastPick = record;
  state.round += 1;
  save();

  const tone = { color: quality.color, glow: quality.glow };
  setToneVars(el.resultPanel, tone);
  el.resultKicker.textContent = `第 ${pad(round)} 轮 · ${quality.label}物品`;
  el.resultName.textContent = record.name;
  el.resultMeta.textContent = `${caseInfo?.label || "点名箱"}${record.class ? ` · ${classLabel(record.class)}` : ""} · ${formatTime(record.at)}`;
  el.resultPanel.classList.remove("hidden");
  el.openingRound.textContent = `ROUND ${pad(state.round)}`;
  beep(760, 0.22, 0.06, "triangle");
  opening = false;
  renderAll();
}

function closeOpening() {
  window.clearTimeout(caseTimer);
  opening = false;
  el.openingScreen.classList.add("hidden");
  showCaseScreen();
}

function againCase() {
  el.resultPanel.classList.add("hidden");
  openCase();
}

// --------------------------------------------------------------------- inspect

let inspectList = [];
let inspectIndex = 0;
let inspectToken = 0;

function openInspect(record, from = "case", list = null) {
  if (!record) return;
  inspectFrom = from;
  const source = list
    || (from === "inventory" ? inventoryItems() : from === "opening" ? state.history : [record]);
  inspectList = source.length ? [...source] : [record];
  inspectIndex = inspectList.findIndex((entry) => entry.id === record.id);
  if (inspectIndex < 0) {
    inspectList = [record];
    inspectIndex = 0;
  }
  el.inspectScreen.classList.remove("hidden");
  renderInspect();
}

function renderInspect() {
  const record = inspectList[inspectIndex];
  if (!record) return;
  const token = ++inspectToken;
  const quality = qualityFor(record.quality || "normal");
  if (!record.photoCandidates?.length) {
    record.photoCandidates = record.type === "special"
      ? [specialConfig().image]
      : resolvePhotoCandidates(record, quality.key);
  }
  if (!record.photo) record.photo = record.photoCandidates[0] || "";
  const tone = { color: record.color || quality.color, glow: quality.glow, label: quality.label };
  setToneVars(el.inspectScreen, tone);

  el.inspectKicker.textContent = `正在检视 ${record.caseLabel || "点名箱"} ${pad(inspectIndex + 1)}/${pad(inspectList.length)}`;
  el.inspectName.textContent = record.name;
  el.inspectTone.textContent = `${record.class ? `${classLabel(record.class)} · ` : ""}${quality.label} ${quality.short}`;
  el.inspectProgress.textContent = `${pad(inspectIndex + 1)} / ${pad(inspectList.length)}`;
  el.inspectBar.style.width = `${inspectList.length ? ((inspectIndex + 1) / inspectList.length) * 100 : 0}%`;
  el.inspectDesc.textContent = record.desc || `${record.name} 的点名档案。`;

  const prev = inspectList[inspectIndex - 1];
  const next = inspectList[inspectIndex + 1];
  el.inspectPrevName.textContent = prev ? prev.name : "";
  el.inspectNextName.textContent = next ? next.name : "";
  el.inspectPrev.disabled = !prev;
  el.inspectNext.disabled = !next;

  window.requestAnimationFrame(async () => {
    try {
      if (!cardViewer) cardViewer = new StageViewer(el.cardCanvas, { type: "card" });
      cardViewer.resize();
      await cardViewer.loadCard(record);
      if (token !== inspectToken) return;
      window.setTimeout(() => cardViewer?.resize(), 100);
    } catch (err) {
      console.error("card viewer failed", err);
      toast("3D 照片卡加载失败");
    }
  });
}

function stepInspect(delta) {
  if (!inspectList.length) return;
  const next = inspectIndex + delta;
  if (next < 0 || next >= inspectList.length) return;
  inspectIndex = next;
  renderInspect();
}

function closeInspect() {
  el.inspectScreen.classList.add("hidden");
  if (inspectFrom === "inventory") showInventory(inventoryFrom);
  else if (inspectFrom === "opening") el.openingScreen.classList.remove("hidden");
  else showCaseScreen();
}

// --------------------------------------------------------------------- screens

function showCaseBrowser() {
  el.caseBrowserScreen.classList.remove("hidden");
  el.caseScreen.classList.add("hidden");
  el.idleScreen.classList.add("hidden");
  el.openingScreen.classList.add("hidden");
  el.inspectScreen.classList.add("hidden");
  el.inventoryScreen.classList.add("hidden");
  renderCaseSurfaces();
}

function showCaseScreen() {
  el.caseBrowserScreen.classList.add("hidden");
  el.caseScreen.classList.remove("hidden");
  el.idleScreen.classList.add("hidden");
  el.openingScreen.classList.add("hidden");
  el.inspectScreen.classList.add("hidden");
  el.inventoryScreen.classList.add("hidden");
  el.currentCaseLabel.textContent = currentCase()?.label || "点名箱";
  if (caseViewer) caseViewer.resize();
}

function showIdleScreen() {
  el.caseBrowserScreen.classList.add("hidden");
  el.caseScreen.classList.add("hidden");
  el.openingScreen.classList.add("hidden");
  el.inspectScreen.classList.add("hidden");
  el.inventoryScreen.classList.add("hidden");
  el.idleScreen.classList.remove("hidden");
}

// --------------------------------------------------------------------- roster

function openRoster() {
  el.photoBase.value = state.config.photoBase || "";
  el.photoPattern.value = state.config.photoPattern || "{class}/{name}.jpg";
  const special = specialConfig();
  el.specialEnabled.checked = Boolean(special.enabled);
  el.specialName.value = special.name || "";
  el.specialChance.value = String(special.chance ?? 0.012);
  el.specialImage.value = special.image || "";
  el.specialDesc.value = special.desc || "";
  const github = githubConfig();
  el.githubOwner.value = github.owner || "";
  el.githubRepo.value = github.repo || "";
  el.githubBranch.value = github.branch || "main";
  el.githubDir.value = github.dir || "photos";
  el.githubProxy.value = github.proxyBase || "/api/github/";
  el.githubProbe.value = github.probePath || "README.md";
  renderEditor();
  el.rosterModal.classList.remove("hidden");
}

function markInventoryRead() {
  window.clearTimeout(inventoryReadTimer);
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
    renderHistory();
  }
}

function showInventory(from = "browser") {
  inventoryFrom = from;
  // First render keeps the "最新" badge visible; after a short look it is
  // marked read so the badge does not stay forever.
  renderHistory();
  window.clearTimeout(inventoryReadTimer);
  if (state.history.some((item) => item.isNew)) {
    inventoryReadTimer = window.setTimeout(markInventoryRead, 8000);
  }
  el.inventoryScreen.classList.remove("hidden");
  el.caseBrowserScreen.classList.add("hidden");
  el.caseScreen.classList.add("hidden");
  el.idleScreen.classList.add("hidden");
  el.openingScreen.classList.add("hidden");
  el.inspectScreen.classList.add("hidden");
}

function openHistory() {
  const from = !el.openingScreen.classList.contains("hidden")
    ? "opening"
    : !el.caseScreen.classList.contains("hidden")
      ? "case"
      : "browser";
  showInventory(from);
}

function closeInventory() {
  markInventoryRead();
  el.inventoryScreen.classList.add("hidden");
  if (inventoryFrom === "opening") el.openingScreen.classList.remove("hidden");
  else if (inventoryFrom === "case") showCaseScreen();
  else showCaseBrowser();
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
  state.config.specialItem = {
    ...specialConfig(),
    enabled: el.specialEnabled.checked,
    name: el.specialName.value.trim() || SPECIAL_DEFAULTS.name,
    chance: Math.min(1, Math.max(0, Number(el.specialChance.value) || 0)),
    image: el.specialImage.value.trim() || SPECIAL_DEFAULTS.image,
    desc: el.specialDesc.value.trim() || SPECIAL_DEFAULTS.desc,
  };
  state.config.github = {
    ...githubConfig(),
    owner: el.githubOwner.value.trim(),
    repo: el.githubRepo.value.trim(),
    branch: el.githubBranch.value.trim() || "main",
    dir: el.githubDir.value.trim() || "photos",
    proxyBase: el.githubProxy.value.trim() || "/api/github/",
    probePath: el.githubProbe.value.trim() || "README.md",
  };
  if (state.lastPick && !people.some((p) => p.name === state.lastPick.name)) state.lastPick = null;
  save();
  renderCaseSurfaces();
  renderAll();
  el.rosterModal.classList.add("hidden");
  toast("点名册、照片仓库、特殊物品设置已更新");
  const github = githubConfig();
  if (github.owner && github.repo) detectGithubMirrors(true);
}

function currentClassForNewPeople() {
  const info = currentCase();
  return info?.scope === "class" ? String(info.class) : "1";
}

function addPerson() {
  const cls = currentClassForNewPeople();
  const person = makePerson(`人物 ${state.people.length + 1}`, { class: cls });
  const row = document.createElement("div");
  const tone = personTone(person);
  row.className = "person-row";
  row.dataset.id = person.id;
  row.dataset.class = cls;
  row.dataset.no = "";
  row.style.setProperty("--tone", tone.color);
  row.innerHTML = `<div class="person-photo" title="点击换照片"><span class="avatar-fallback">${escapeHtml(initials(person.name))}</span><input class="person-file" type="file" accept="image/*" hidden /></div>
    <input class="person-name" value="${escapeHtml(person.name)}" placeholder="名字" />
    <input class="person-color" type="color" value="${escapeHtml(person.color)}" />
    <input class="person-desc" value="${escapeHtml(person.desc)}" placeholder="简介" />
    <button class="person-remove" title="删除">✕</button>`;
  el.peopleEditor.appendChild(row);
  bindEditorRows();
  updateEditorCount();
  row.querySelector(".person-name").focus();
}

async function importPhotos(files) {
  const list = [...files].slice(0, MAX_PEOPLE);
  const cls = currentClassForNewPeople();
  for (const file of list) {
    try {
      const dataUrl = await compressPhoto(file);
      const name = file.name.replace(/\.[^.]+$/, "").slice(0, 40) || `人物 ${state.people.length + 1}`;
      const person = makePerson(name, {
        class: cls,
        photo: dataUrl,
        desc: `${name} 的点名档案。照片来自导入的 ${file.name}。`,
      });
      state.people.push(person);
    } catch (err) {
      console.error("import failed", file.name, err);
    }
  }
  state.people = state.people.slice(0, MAX_PEOPLE);
  renderAll();
  renderEditor();
  toast(`已导入 ${list.length} 张照片`);
}

// --------------------------------------------------------------------- init

function renderAll() {
  renderLoot();
  renderHistory();
  el.soundBtn.style.opacity = state.sound ? "1" : "0.4";
}

async function init() {
  await loadConfig();
  if (!state.people.length) await loadRoster();
  renderCaseSurfaces();
  renderAll();
  showCaseBrowser();

  el.caseFallback.classList.add("hidden");
  try {
    caseViewer = new StageViewer(el.caseCanvas, {
      type: "case",
      onReady: () => el.caseFallback.classList.add("hidden"),
      onError: () => el.caseFallback.classList.remove("hidden"),
    });
    caseViewer.loadCase("./models/case_armsdeal1.glb").catch(() => {
      el.caseFallback.classList.remove("hidden");
    });
  } catch (err) {
    console.error("case viewer failed", err);
    el.caseFallback.classList.remove("hidden");
  }

  $("#btnOpen").addEventListener("click", openCase);
  $("#btnClose").addEventListener("click", showIdleScreen);
  $("#btnReopen").addEventListener("click", showCaseScreen);
  $("#btnCloseOpening").addEventListener("click", closeOpening);
  $("#btnInspect").addEventListener("click", () => openInspect(state.lastPick, "opening"));
  $("#btnAgain").addEventListener("click", againCase);
  $("#btnBack").addEventListener("click", closeOpening);
  $("#btnCloseInspect").addEventListener("click", closeInspect);
  $("#btnInspectPrev").addEventListener("click", () => stepInspect(-1));
  $("#btnInspectNext").addEventListener("click", () => stepInspect(1));
  $("#btnBackToCases").addEventListener("click", showCaseBrowser);
  $("#btnBrowserRoster").addEventListener("click", openRoster);
  $("#btnBrowserHistory").addEventListener("click", openHistory);

  $("#btnRoster").addEventListener("click", openRoster);
  $("#btnCloseRoster").addEventListener("click", () => el.rosterModal.classList.add("hidden"));
  $("#btnSaveRoster").addEventListener("click", saveRoster);
  $("#btnAddPerson").addEventListener("click", addPerson);
  el.btnDetectMirrors.addEventListener("click", () => detectGithubMirrors(false));
  el.bulkPhotos.addEventListener("change", () => {
    if (el.bulkPhotos.files?.length) importPhotos(el.bulkPhotos.files);
    el.bulkPhotos.value = "";
  });
  $("#btnResetRoster").addEventListener("click", async () => {
    state.people = [];
    state.caseId = "grade";
    state.lastPick = null;
    await loadRoster();
    save();
    renderCaseSurfaces();
    renderAll();
    renderEditor();
    toast("已恢复分班名单");
  });

  el.caseInventoryGrid.addEventListener("click", (event) => {
    const tile = event.target.closest("[data-case-id]");
    if (!tile) return;
    openCaseScreen(tile.dataset.caseId);
  });

  el.caseBrowserGrid.addEventListener("click", (event) => {
    const tile = event.target.closest("[data-case-id]");
    if (tile) openCaseScreen(tile.dataset.caseId);
  });

  const openCaseContextMenu = (event) => {
    const tile = event.target.closest("[data-case-id]");
    if (!tile) return;
    event.preventDefault();
    showCaseMenu(event.clientX, event.clientY, tile.dataset.caseId);
  };
  el.caseBrowserGrid.addEventListener("contextmenu", openCaseContextMenu);
  el.caseInventoryGrid.addEventListener("contextmenu", openCaseContextMenu);

  el.caseMenu.addEventListener("click", (event) => {
    const action = event.target.closest("[data-action]")?.dataset.action;
    if (!action || !menuCaseId) return;
    const caseId = menuCaseId;
    hideCaseMenu();
    if (action === "open") openCaseScreen(caseId);
    else if (action === "store") storeCase(caseId);
    else if (action === "sell") sellCase(caseId);
  });

  document.addEventListener("click", (event) => {
    if (!el.caseMenu.classList.contains("hidden") && !event.target.closest("#caseMenu")) hideCaseMenu();
  });

  el.inventoryTabs.addEventListener("click", (event) => {
    const tab = event.target.closest("[data-quality]");
    if (!tab) return;
    state.inventoryFilter = tab.dataset.quality;
    save();
    renderHistory();
  });

  $("#btnHistory").addEventListener("click", openHistory);
  $("#btnResultInventory").addEventListener("click", () => showInventory("opening"));
  $("#btnBackFromInventory").addEventListener("click", closeInventory);

  el.historyGrid.addEventListener("click", (event) => {
    const card = event.target.closest("[data-record]");
    if (!card) return;
    const entry = state.history.find((item) => item.id === card.dataset.record);
    if (entry) openInspect(entry, "inventory");
  });

  el.lootGrid.addEventListener("click", (event) => {
    if (event.target.closest("[data-special]")) {
      const record = makeSpecialRecord(state.round, currentCase());
      openInspect(record, "case", [record]);
      return;
    }
    const item = event.target.closest("[data-id]");
    if (!item) return;
    const person = state.people.find((p) => p.id === item.dataset.id);
    if (person) {
      const record = makeRecord(person, state.round);
      openInspect(record, "case", [record]);
    }
  });

  el.soundBtn.addEventListener("click", () => {
    state.sound = !state.sound;
    el.soundBtn.style.opacity = state.sound ? "1" : "0.4";
    save();
    if (state.sound) beep(660, 0.06, 0.04, "triangle");
    toast(state.sound ? "音效已开启" : "音效已关闭");
  });

  document.addEventListener("keydown", (event) => {
    if (event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLInputElement) return;
    if (event.code === "Space") {
      event.preventDefault();
      if (el.openingScreen.classList.contains("hidden") && !el.caseScreen.classList.contains("hidden")) openCase();
    } else if (event.key === "ArrowLeft" && !el.inspectScreen.classList.contains("hidden")) {
      event.preventDefault();
      stepInspect(-1);
    } else if (event.key === "ArrowRight" && !el.inspectScreen.classList.contains("hidden")) {
      event.preventDefault();
      stepInspect(1);
    } else if (event.key === "Escape") {
      if (!el.caseMenu.classList.contains("hidden")) hideCaseMenu();
      else if (!el.inspectScreen.classList.contains("hidden")) closeInspect();
      else if (!el.openingScreen.classList.contains("hidden")) closeOpening();
      else if (!el.rosterModal.classList.contains("hidden")) el.rosterModal.classList.add("hidden");
      else if (!el.inventoryScreen.classList.contains("hidden")) closeInventory();
    }
  });

  window.setTimeout(() => {
    if (!state.history.length) toast("按空格或点击「开启并保留」开始");
    const github = githubConfig();
    if (github.owner && github.repo && !github.preferred) detectGithubMirrors(true);
  }, 700);
}

window.__rollcall = { state, openCase, openInspect, openRoster, renderAll };

init();

