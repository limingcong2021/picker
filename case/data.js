export const DEFAULT_ROSTER = [
  "阿杰",
  "小雨",
  "老K",
  "Momo",
  "北辰",
  "阿狸",
  "Nova",
  "大宇",
  "七喜",
  "Echo",
  "林深",
  "Zero",
];

export const TONES = [
  { key: "alpha", label: "ALPHA", color: "#4b69ff", glow: "rgba(75, 105, 255, 0.28)" },
  { key: "bravo", label: "BRAVO", color: "#00b4ff", glow: "rgba(0, 180, 255, 0.28)" },
  { key: "charlie", label: "CHARLIE", color: "#8847ff", glow: "rgba(136, 71, 255, 0.3)" },
  { key: "delta", label: "DELTA", color: "#d32ce6", glow: "rgba(211, 44, 230, 0.3)" },
  { key: "echo", label: "ECHO", color: "#f2b33d", glow: "rgba(242, 179, 61, 0.34)" },
];

export const QUALITIES = [
  { key: "normal", label: "普通", short: "N", color: "#4b69ff", glow: "rgba(75, 105, 255, 0.28)", weight: 70 },
  { key: "rare", label: "稀有", short: "R", color: "#8847ff", glow: "rgba(136, 71, 255, 0.3)", weight: 22 },
  { key: "epic", label: "史诗", short: "SR", color: "#d32ce6", glow: "rgba(211, 44, 230, 0.32)", weight: 7 },
  { key: "legendary", label: "传说", short: "SSR", color: "#eb4b4b", glow: "rgba(235, 75, 75, 0.35)", weight: 1 },
  { key: "special", label: "特殊", short: "★", color: "#e8c75a", glow: "rgba(232, 199, 90, 0.4)", weight: 0 },
];

export function qualityFor(key) {
  return QUALITIES.find((q) => q.key === key) || QUALITIES[0];
}

const SAMPLE_PHOTOS = Array.from({ length: 12 }, (_, i) => `./img/avatar-${String(i + 1).padStart(2, "0")}.webp`);

export function toneFor(name) {
  let hash = 0;
  const value = String(name);
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  }
  return TONES[hash % TONES.length];
}

export function makePerson(name, extra = {}) {
  const tone = toneFor(name);
  return {
    id: `${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`,
    name,
    class: "",
    grade: "",
    no: "",
    photo: "",
    photos: {},
    color: tone.color,
    desc: `第 1 轮点名结果。${name} 被点名箱选中。`,
    ...extra,
  };
}

export function peopleFromRoster(roster) {
  return (roster?.people || []).map((row) =>
    makePerson(row.name, {
      no: row.no || "",
      class: String(row.class || ""),
      grade: String(row.grade || roster?.grade || ""),
      photo: "",
      photos: {},
      desc: `${row.class ? `${row.class}班 · ` : ""}${row.name} 的点名档案。`,
    }),
  );
}

export function defaultPeople() {
  return DEFAULT_ROSTER.map((name, index) =>
    makePerson(name, {
      photo: SAMPLE_PHOTOS[index] || "",
      desc: `${name} 的点名档案。照片会作为片状 3D 卡片的正反面贴图。`,
    }),
  );
}

export function normalizePerson(person, index = 0) {
  if (typeof person === "string") {
    return makePerson(person, { photo: SAMPLE_PHOTOS[index] || "" });
  }
  const name = String(person?.name || "").trim() || `未命名 ${index + 1}`;
  const tone = toneFor(name);
  return {
    id: String(person?.id || `${Date.now().toString(36)}-${index}`),
    name,
    class: String(person?.class || ""),
    grade: String(person?.grade || ""),
    no: String(person?.no || ""),
    photo: String(person?.photo || ""),
    photos: person?.photos && typeof person.photos === "object" ? { ...person.photos } : {},
    color: String(person?.color || tone.color),
    desc: String(person?.desc || `${name} 的点名档案。`),
  };
}

export function personTone(person) {
  const fallback = toneFor(person?.name || "");
  return {
    ...fallback,
    color: person?.color || fallback.color,
    glow: hexToGlow(person?.color || fallback.color),
  };
}

export function hexToGlow(hex) {
  const value = String(hex || "#4b69ff").replace("#", "");
  const full = value.length === 3 ? value.split("").map((c) => c + c).join("") : value;
  const r = Number.parseInt(full.slice(0, 2), 16);
  const g = Number.parseInt(full.slice(2, 4), 16);
  const b = Number.parseInt(full.slice(4, 6), 16);
  return `rgba(${Number.isFinite(r) ? r : 75}, ${Number.isFinite(g) ? g : 105}, ${Number.isFinite(b) ? b : 255}, 0.3)`;
}

export function makeRecord(person, round, extra = {}) {
  const { quality: qualityInput, ...rest } = extra;
  const tone = personTone(person);
  const quality = qualityInput || null;
  const color = quality?.color || tone.color;
  return {
    id: `${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`,
    name: person.name,
    class: person.class || "",
    grade: person.grade || "",
    no: person.no || "",
    photo: person.photo || "",
    color,
    tone: quality?.key || tone.key,
    toneColor: color,
    toneGlow: quality?.glow || tone.glow,
    toneLabel: quality?.label || tone.label,
    quality: quality?.key || "normal",
    qualityLabel: quality?.label || "普通",
    qualityShort: quality?.short || "N",
    desc: person.desc || `${person.name} 的点名档案。`,
    round,
    at: Date.now(),
    ...rest,
  };
}

export function formatTime(timestamp) {
  try {
    return new Intl.DateTimeFormat("zh-CN", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(new Date(timestamp));
  } catch {
    return "";
  }
}
