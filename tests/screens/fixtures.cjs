// Відповіді сервера для тестів екранів. Форми — як у home-hub (cloud/server, local, хаб знань);
// дані вигадані. «Форма» — з fitness-fixture.json, згенерованого справжнім program.js сервера
// (див. README.md поруч: як оновити після змін програми).
const FIT = require("./fitness-fixture.json");

const now = Date.now();
const iso = (msAgo) => new Date(now - msAgo).toISOString();
const DAY = 864e5;
const ME = { _id: "u1", id: "u1", email: "test@example.com", role: "admin", emailVerified: true, aiAgentAccess: true };
const OTHER = { _id: "u2", email: "other@example.com" };

const chatMessages = [
  { _id: "m1", senderId: "u2", senderEmail: OTHER.email, recipientId: null, text: "привіт", read: true, createdAt: iso(40 * DAY) },
  { _id: "m2", senderId: "u1", senderEmail: ME.email, recipientId: null, text: "Довге повідомлення\nз кількома рядками\n".repeat(5), read: true, createdAt: iso(DAY + 3600e3) },
  { _id: "m3", senderId: "u1", senderEmail: ME.email, recipientId: null, text: "", read: true, createdAt: iso(3600e3),
    attachment: { fileId: "f1", name: "фото.jpg", size: 12345, mime: "image/jpeg", url: "/api/chat/files/f1?ct=abc" } },
  { _id: "m4", senderId: "u2", senderEmail: OTHER.email, recipientId: null, text: "файл", read: false, createdAt: iso(60e3),
    attachment: { fileId: "f2", name: "звіт.pdf", size: 2000000, mime: "application/pdf", url: "/api/chat/files/f2?ct=abc" } },
];

const tasks = [
  { _id: "t1", userId: "u1", title: "Ідея", description: "опис", category: "Дім", priority: "high", column: "idea", type: "idea", order: 0, comments: [], linkedTasks: [], createdAt: iso(5 * DAY), updatedAt: iso(DAY) },
  { _id: "t2", userId: "u1", title: "У роботі", description: "", category: "", priority: "critical", column: "in-progress", type: "task", order: 0, comments: [{ _id: "c1", text: "коментар", createdAt: iso(DAY) }], linkedTasks: ["t1"], createdAt: iso(4 * DAY), updatedAt: iso(DAY) },
  { _id: "t3", userId: "u1", title: "Підзадача", description: "", category: "Дім", priority: "low", column: "in-progress", type: "subtask", parentTask: "t2", order: 1, comments: [], linkedTasks: [], createdAt: iso(3 * DAY), updatedAt: iso(DAY) },
  { _id: "t4", userId: "u1", title: "Готово", description: "", category: "Робота", priority: "medium", column: "done", type: "task", order: 0, comments: [], linkedTasks: [], createdAt: iso(9 * DAY), updatedAt: iso(2 * DAY) },
  { _id: "t5", userId: "u1", title: "Архів", description: "", category: "", priority: "low", column: "archive", type: "task", order: 0, comments: [], linkedTasks: [], createdAt: iso(30 * DAY), updatedAt: iso(20 * DAY) },
];

const trackers = [
  { _id: "tr1", name: "Авто", imei: "111", userId: "u1", color: "#e74c3c", active: true },
  { _id: "tr2", name: "Без точок", imei: "222", userId: "u1", color: "#3498db", active: true },
];
const log = (i) => ({ _id: "l" + i, imei: "111", latitude: 50.45 + i / 1000, longitude: 30.52 + i / 1000, speed: i * 3, direction: 90, deviceTime: iso((10 - i) * 60e3), createdAt: iso((10 - i) * 60e3) });

const haStates = [
  { entity_id: "light.kitchen", state: "on", attributes: { friendly_name: "Кухня", brightness: 200 } },
  { entity_id: "switch.boiler", state: "off", attributes: { friendly_name: "Бойлер" } },
  { entity_id: "sensor.temp", state: "21.5", attributes: { friendly_name: "Температура", unit_of_measurement: "°C", device_class: "temperature" } },
  { entity_id: "sensor.dead", state: "unavailable", attributes: { friendly_name: "Мертвий" } },
  { entity_id: "camera.yard", state: "idle", attributes: { friendly_name: "Двір", entity_picture: "/api/camera_proxy/camera.yard?token=x" } },
  { entity_id: "binary_sensor.door", state: "off", attributes: { friendly_name: "Двері", device_class: "door" } },
  { entity_id: "climate.home", state: "heat", attributes: { friendly_name: "Клімат", current_temperature: 20, temperature: 22 } },
  { entity_id: "cover.gate", state: "closed", attributes: { friendly_name: "Ворота" } },
  { entity_id: "automation.x", state: "on", attributes: { friendly_name: "Автоматизація" } },
];
const haDashboard = { _id: "default", containers: [
  { id: "c1", name: "⚡ Енергія", entities: ["light.kitchen", "switch.boiler", "sensor.dead"] },
  { id: "c2", name: "🌤 Погода", entities: ["sensor.temp", "binary_sensor.door", "climate.home"] },
  { id: "c3", name: "Камери", entities: ["camera.yard", "cover.gate", "sensor.missing"] },
] };

const kbEntries = [
  { path: "home/note.md", title: "Нотатка", type: "note", status: null, folder: "home" },
  { path: "rezume/cv.md", title: "Резюме", type: "doc", status: "active", folder: "rezume" },
  { path: "rezume/zaiavky.md", title: "Заявки", type: "doc", status: null, folder: "rezume" },
  { path: "projects/x.md", title: "Проєкт", type: "project", status: "done", folder: "projects" },
];
const kbDoc = (path) => ({ path, title: "Документ", type: "note", status: null, folder: "home",
  text: "# Заголовок\n\nТекст із **жирним**, `кодом` і [посиланням](https://example.com).\n\n- пункт 1\n- пункт 2\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n```\nкод\n```\n\n> цитата\n\n## Заявки\n\n| Компанія | Посада | Статус |\n|---|---|---|\n| Acme | Dev | подано |\n",
  meta: { tags: ["x"] } });

const fitSummary = {
  heightCm: 186, goals: { weight: 96, pushups: 50, pullups: 12, waist: 94, restingHr: 70 },
  baseline: { weight: 104.6, waist: 106, chest: 110, thigh: 67, biceps: 39, restingHr: 78, pullups: 4, pushups: 29 },
  tests: FIT.plan.tests, coachNote: "порада",
  current: { weight7: 104, weightPrev7: 104.6, waist: 105, bmi: 30.1, waistToHeight: 0.56, restingHr: 75 },
  progress: { weight: 0.07, waist: 0.08, pullups: 0, pushups: 0, restingHr: 0.38 },
  series: {
    weight: [{ date: "2026-12-23", v: 104.6 }, { date: "2026-12-24", v: 104.2 }], waist: [], restingHr: [{ date: "2026-12-23", v: 78 }],
    bpSys: [{ date: "2026-12-23", v: 139 }], bpDia: [{ date: "2026-12-23", v: 84 }], steps: [{ date: "2026-12-23", v: 700 }],
    sleepH: [{ date: "2026-12-23", v: 8 }], knee: [{ date: "2026-12-23", v: 0 }], back: [],
    pullups: [{ date: "2026-12-23", v: 4 }], pushups: [{ date: "2026-12-23", v: 29 }], plankSec: [{ date: "2026-12-23", v: 80 }], burpeesSec: [],
  },
  workoutsCount: 2,
};

// [метод, шлях (регулярка по pathname після /api), відповідь або функція (url, body) → відповідь]
const routes = [
  ["POST", /^\/auth\/(login|refresh)$/, () => ({ token: module.exports.makeToken(), user: { id: "u1", email: ME.email, role: "admin" } })],
  ["GET", /^\/auth\/me$/, ME],
  ["POST", /^\/auth\/(push-token|change-password)$/, { ok: true }],
  ["GET", /^\/status$/, { status: "ok", uptime: 100, lastSync: iso(60e3), totalSynced: 10, totalLogs: 100, lastError: null, lastErrorAt: null, syncCount: 3 }],
  ["GET", /^\/app\/latest$/, { versionCode: 99, versionName: "9.9.9", notes: "Нова версія", sha256: "a".repeat(64), size: 88000000, downloadUrl: "/api/app/download", uploadedAt: iso(DAY) }],
  ["GET", /^\/trackers$/, trackers],
  ["GET", /^\/logs\/latest$/, [{ tracker: trackers[0], log: log(9) }, { tracker: trackers[1], log: null }]],
  ["GET", /^\/logs$/, Array.from({ length: 10 }, (_, i) => log(i))],
  ["POST", /^\/logs\/phone$/, { ok: true }],
  ["GET", /^\/zones$/, [{ _id: "z1", name: "Дім", lat: 50.45, lng: 30.52, radius: 300, color: "#f59e0b" }]],
  ["POST", /^\/zones$/, { _id: "z2", name: "Нова", lat: 50, lng: 30, radius: 500 }],
  ["DELETE", /^\/zones\/\w+$/, { ok: true }],
  ["GET", /^\/tasks\/categories$/, ["Дім", "Робота"]],
  ["GET", /^\/tasks$/, tasks],
  ["POST", /^\/tasks$/, (u, b) => ({ ...tasks[0], ...b, _id: "t9" })],
  ["PUT", /^\/tasks\/\w+$/, (u, b) => ({ ...tasks[1], ...b })],
  ["DELETE", /^\/tasks\/\w+$/, { ok: true }],
  ["POST", /^\/tasks\/\w+\/comments$/, { ...tasks[1], comments: [...tasks[1].comments, { _id: "c2", text: "новий", createdAt: iso(0) }] }],
  ["GET", /^\/ha\/states$/, haStates],
  ["GET", /^\/ha\/dashboard$/, haDashboard],
  ["GET", /^\/ha\/camera-token$/, { token: "cam", expiresIn: 43200 }],
  ["POST", /^\/ha\/services\/\w+\/\w+$/, []],
  ["GET", /^\/chat\/users$/, [{ _id: "u1", email: ME.email }, OTHER]],
  ["GET", /^\/chat\/messages$/, chatMessages],
  ["POST", /^\/chat\/messages$/, (u, b) => ({ _id: "m9", senderId: "u1", senderEmail: ME.email, recipientId: b?.recipientId || null, text: b?.text || "", read: false, createdAt: iso(0) })],
  ["DELETE", /^\/chat\/messages\/\w+$/, { ok: true }],
  ["GET", /^\/chat\/unread$/, [{ _id: "u2", count: 2 }]],
  ["POST", /^\/agent\/chat$/, { reply: "Відповідь агента", toolsUsed: [] }],
  ["GET", /^\/kb\/list$/, { total: kbEntries.length, entries: kbEntries, filing_folders: ["home", "rezume"] }],
  ["GET", /^\/kb\/search$/, { query: "x", results: kbEntries.slice(0, 2).map((e) => ({ ...e, snip: "уривок", matched: ["x"], passage: "абзац тексту", score: 0.9 })), note: null }],
  ["GET", /^\/kb\/get$/, (u) => kbDoc(new URL(u).searchParams.get("path") || "home/note.md")],
  ["GET", /^\/kb\/stats$/, { writes: { total: 10, last_24h: 1, last_7d: 3, by_kind: { new: 5 }, by_device: { pc: 3 } }, llm: { total: 4, last_24h: 1, last_7d: 2, by_kind: { ask: 4 }, by_device: { pc: 4 }, failed: 0, avg_seconds: 12.5 }, pending: { inbox: 1, queued: 0, in_progress: 0, failed_24h: 0 }, pc: { online: true, last_seen: iso(60e3) }, devices: [] }],
  ["POST", /^\/kb\/ask$/, { answer: "Відповідь **моделі**", source: "llm", sources: [{ path: "home/note.md", title: "Нотатка" }] }],
  ["GET", /^\/fitness\/library$/, FIT.library],
  ["GET", /^\/fitness\/plan$/, (u) => (new URL(u).searchParams.get("date") > "2027-03-01" ? FIT.planEmpty : FIT.plan)],
  ["GET", /^\/fitness\/summary$/, fitSummary],
  ["GET", /^\/fitness\/workouts$/, FIT.workouts],
  ["POST", /^\/fitness\/workouts$/, (u, b) => ({ ...FIT.workouts[0], ...b, _id: "w9" })],
  ["PUT", /^\/fitness\/workouts\/\w+$/, (u, b) => ({ ...FIT.workouts[0], ...b })],
  ["DELETE", /^\/fitness\/workouts\/\w+$/, { ok: true }],
  ["PUT", /^\/fitness\/days\/[\d-]+$/, (u, b) => ({ ...FIT.day, ...b })],
  ["GET", /^\/fitness\/days$/, [FIT.day]],
  ["PUT", /^\/fitness\/checks\/[\d-]+$/, { date: FIT.plan.date, done: ["m:cat_cow"], day: FIT.day }],
  ["GET", /^\/fitness\/checks\/[\d-]+$/, { date: FIT.plan.date, done: ["m:cat_cow"] }],
  ["PUT", /^\/fitness\/overrides\/[\d-]+$/, FIT.plan],
  ["POST", /^\/fitness\/extras$/, FIT.plan.extras],
  ["POST", /^\/fitness\/coach\/draft$/, FIT.coachDraft],
  ["PUT", /^\/fitness\/profile$/, FIT.profileSaved],
  ["DELETE", /^\/fitness\/extras\/\w+$/, FIT.extrasAfter],
  ["GET", /^\/fitness\/extras\/[\d-]+$/, FIT.plan.extras],
];

function makeToken() {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const t = Math.floor(Date.now() / 1000);
  return `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ id: "u1", email: ME.email, role: "admin", iat: t, exp: t + 7 * 86400 })}.sig`;
}

module.exports = { routes, ME, makeToken };
