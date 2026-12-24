import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAuthStore } from "../store/useAuthStore";
import { readAuth } from "./authStorage";

// Базова URL — хмарний сервер (авторизація, трекери, зони)
// Локальний сервер для HA, Kanban — задається в налаштуваннях
export const CLOUD_BASE = "https://mytracking.com.ua/api";

// ── Сесія ──────────────────────────────────────────────────────
// Хмара видає JWT на 7 днів. Відповідь 401 на запит із токеном → одна спроба
// POST /auth/refresh (паралельні 401 чекають той самий refresh) → повтор запиту.
// Не вдалося оновити → вихід і екран входу з повідомленням «Сесія закінчилась».

async function getToken() {
  return (await readAuth())?.token || null;
}

// Розбір JWT без бібліотеки: { exp, iat } у секундах або null.
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function b64urlDecode(str) {
  const clean = str.replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
  let bits = 0, value = 0, out = "";
  for (const ch of clean) {
    const idx = B64.indexOf(ch);
    if (idx < 0) continue;
    value = (value << 6) | idx;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out += String.fromCharCode((value >> bits) & 0xff);
    }
  }
  return out;
}
export function decodeJwt(token) {
  try {
    const part = String(token).split(".")[1];
    if (!part) return null;
    const json = decodeURIComponent(
      b64urlDecode(part).split("").map((c) => "%" + c.charCodeAt(0).toString(16).padStart(2, "0")).join("")
    );
    return JSON.parse(json);
  } catch {
    return null;
  }
}
function isExpired(token) {
  const exp = decodeJwt(token)?.exp;
  return typeof exp === "number" && exp * 1000 <= Date.now();
}

let refreshPromise = null; // спільний для всіх паралельних 401
let expiredHandled = false;

// Один запит POST /auth/refresh. Повертає "ok" | "expired" | "offline" | "unavailable".
async function doRefresh(oldToken) {
  let res;
  try {
    res = await fetch(`${CLOUD_BASE}/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${oldToken}` },
    });
  } catch {
    return "offline"; // немає мережі — сесію не чіпаємо
  }
  if (res.status === 401 || res.status === 403) return "expired";
  if (!res.ok) return "unavailable"; // 404 (ще не розгорнуто) / 5xx
  try {
    const data = await res.json();
    if (!data?.token) return "unavailable";
    const prev = await readAuth();
    await useAuthStore.getState().login(data.token, data.user || prev?.user || null);
    return "ok";
  } catch {
    return "unavailable";
  }
}

export function refreshToken(oldToken) {
  if (!refreshPromise) {
    refreshPromise = doRefresh(oldToken).finally(() => {
      // невелика пауза, щоб запити, які прийшли «на хвості», не робили другий refresh
      setTimeout(() => { refreshPromise = null; }, 2000);
    });
  }
  return refreshPromise;
}

// Сесія скінчилась: вихід один раз; макет вкладок сам переведе на екран входу.
export async function sessionExpired() {
  if (expiredHandled) return;
  expiredHandled = true;
  try {
    await useAuthStore.getState().logout("Сесія закінчилась — увійдіть знову");
  } finally {
    setTimeout(() => { expiredHandled = false; }, 3000);
  }
}

// Тихе оновлення при старті й поверненні з фону: токену більше доби → refresh;
// уже прострочений → refresh (сервер скаже 401) → вихід.
const DAY = 24 * 3600 * 1000;
export async function refreshIfStale() {
  const token = await getToken();
  if (!token) return;
  const p = decodeJwt(token);
  if (!p) return;
  const now = Date.now();
  const expired = typeof p.exp === "number" && p.exp * 1000 <= now;
  const old = typeof p.iat === "number" && now - p.iat * 1000 > DAY;
  if (!expired && !old) return;
  const r = await refreshToken(token);
  // "unavailable" (refresh ще не розгорнуто) + прострочений токен — теж вихід; без мережі — чекаємо
  if (r === "expired" || (r === "unavailable" && expired)) await sessionExpired();
}

const CLOUD_ORIGIN = CLOUD_BASE.replace(/\/api$/, "");
const CHAT_FILE_RE = /^\/api\/chat\/files\/([A-Za-z0-9_-]{1,64})(?:\?[^#\s]*)?$/;
export function chatFileId(relUrl) {
  const m = typeof relUrl === "string" ? CHAT_FILE_RE.exec(relUrl) : null;
  return m ? m[1] : null;
}

async function getLocalBase() {
  try {
    const raw = await AsyncStorage.getItem("settings");
    const s = raw ? JSON.parse(raw) : {};
    return s.localUrl || "http://192.168.1.34";
  } catch {
    return "http://192.168.1.34";
  }
}

function makeError(message, extra) {
  const err = new Error(message);
  Object.assign(err, extra);
  return err;
}

async function rawRequest(url, options, token) {
  const { noRefresh, headers, ...rest } = options;
  try {
    return await fetch(url, {
      ...rest,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
    });
  } catch (e) {
    // мережева помилка: опитування мають робити паузу, а не спамити
    throw makeError("Немає зв'язку з сервером", { network: true, cause: e });
  }
}

async function request(base, path, options = {}) {
  const url = `${base}${path}`;
  const token = await getToken();
  let res = await rawRequest(url, options, token);

  if (res.status === 401 && token && !options.noRefresh) {
    // токен уже оновив інший запит, поки цей був у дорозі → просто повторити з новим
    const current = await getToken();
    const r = current && current !== token ? "ok" : await refreshToken(token);
    if (r === "ok") {
      res = await rawRequest(url, options, await getToken()); // одна повторна спроба
    } else if (r === "expired" || (r === "unavailable" && isExpired(token))) {
      await sessionExpired();
      throw makeError("Сесія закінчилась — увійдіть знову", { status: 401, sessionExpired: true, silent: true });
    }
    // токен ще дійсний (напр. 401 «невірний пароль») або немає мережі — віддаємо помилку як є
  } else if (res.status === 401 && !token) {
    // після виходу запити ще можуть «долітати» — тихо
    throw makeError("Не авторизовано", { status: 401, sessionExpired: true, silent: true });
  }

  if (!res.ok) {
    let message;
    try {
      const body = await res.json();
      message = body.error || `HTTP ${res.status}`;
    } catch {
      message = `HTTP ${res.status}`;
    }
    throw makeError(message, { status: res.status });
  }
  return res.json();
}

async function cloudReq(path, options) {
  return request(CLOUD_BASE, path, options);
}

async function localReq(path, options) {
  const base = await getLocalBase();
  return request(`${base}/api`, path, options);
}

export const api = {
  // ── Auth (cloud) ────────────────────────────────────────────
  login: (email, password) =>
    cloudReq("/auth/login", { method: "POST", noRefresh: true, body: JSON.stringify({ email, password }) }),

  getMe: () => cloudReq("/auth/me"),

  // ── Trackers / logs (cloud) ──────────────────────────────────
  getTrackers: () => cloudReq("/trackers"),
  getLatest: () => cloudReq("/logs/latest"),
  getLogs: (imei, from, to, limit = 300) => {
    const qs = new URLSearchParams({ imei, ...(from && { from }), ...(to && { to }), limit }).toString();
    return cloudReq(`/logs?${qs}`);
  },

  // ── Kanban (cloud) ───────────────────────────────────────────
  getTasks: () => cloudReq("/tasks"),
  createTask: (data) => cloudReq("/tasks", { method: "POST", body: JSON.stringify(data) }),
  updateTask: (id, data) => cloudReq(`/tasks/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteTask: (id) => cloudReq(`/tasks/${id}`, { method: "DELETE" }),
  getCategories: () => cloudReq("/tasks/categories"),
  addComment: (taskId, text) =>
    cloudReq(`/tasks/${taskId}/comments`, { method: "POST", body: JSON.stringify({ text }) }),

  // ── Home Assistant (local) ───────────────────────────────────
  haStates: () => localReq("/ha/states"),
  haDashboard: () => localReq("/ha/dashboard"), // той самий набір, що на сайті (/ha)
  // <Image> не надсилає заголовок Authorization — знімки камер ідуть з окремим токеном ?ct=
  haCameraToken: () => localReq("/ha/camera-token"),
  haService: (domain, service, data) =>
    localReq(`/ha/services/${domain}/${service}`, { method: "POST", body: JSON.stringify(data) }),

  // ── Phone location (cloud) ───────────────────────────────────
  sendPhoneLocation: (latitude, longitude, speed, accuracy) =>
    cloudReq("/logs/phone", { method: "POST", body: JSON.stringify({ latitude, longitude, speed, accuracy }) }),

  // ── Chat (cloud) ─────────────────────────────────────────────
  getChatUsers: (q) => cloudReq(`/chat/users${q ? `?q=${encodeURIComponent(q)}` : ""}`),
  getChatMessages: (recipientId, limit = 50) =>
    cloudReq(`/chat/messages?limit=${limit}${recipientId ? `&recipientId=${recipientId}` : ""}`),
  sendChatMessage: (text, recipientId) =>
    cloudReq("/chat/messages", { method: "POST", body: JSON.stringify({ text, recipientId: recipientId || null }) }),
  getChatUnread: () => cloudReq("/chat/unread"),
  deleteChatMessage: (id) => cloudReq(`/chat/messages/${id}`, { method: "DELETE" }),
  // Вкладення: сервер дає відносну адресу /api/chat/files/…?ct=… (токен саме цього файлу)
  // Лише /api/chat/files/<id>[?…] на хмарі: інший шлях (напр. «@host…») не приймаємо.
  // Ця адреса з ?ct= — тільки для прев'ю картинок у застосунку, не для браузера.
  chatFileUrl: (relUrl) => (chatFileId(relUrl) ? `${CLOUD_ORIGIN}${relUrl}` : null),
  // Завантаження вкладення файлом (expo-file-system): без ?ct=, із заголовком Authorization
  chatFileRequest: async (relUrl) => {
    const id = chatFileId(relUrl);
    if (!id) throw makeError("Некоректне посилання на файл");
    const token = await getToken();
    return {
      url: `${CLOUD_ORIGIN}/api/chat/files/${id}?download=1`,
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    };
  },
  // Завантаження файлу (expo-file-system uploadAsync) — потрібні адреса й заголовки
  chatUploadRequest: async ({ name, mime, recipientId, text }) => {
    const token = await getToken();
    const qs = new URLSearchParams();
    if (recipientId) qs.set("recipientId", recipientId);
    if (text) qs.set("text", text);
    return {
      url: `${CLOUD_BASE}/chat/files?${qs}`,
      headers: {
        "Content-Type": "application/octet-stream",
        "X-File-Name": encodeURIComponent(name || "файл"),
        "X-File-Type": mime || "application/octet-stream",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    };
  },

  // ── Chat (local) ─────────────────────────────────────────────
  getChatUsersLocal: (q) => localReq(`/chat/users${q ? `?q=${encodeURIComponent(q)}` : ""}`),
  getChatMessagesLocal: (recipientId, limit = 50) =>
    localReq(`/chat/messages?limit=${limit}${recipientId ? `&recipientId=${recipientId}` : ""}`),
  sendChatMessageLocal: (text, recipientId) =>
    localReq("/chat/messages", { method: "POST", body: JSON.stringify({ text, recipientId: recipientId || null }) }),
  getChatUnreadLocal: () => localReq("/chat/unread"),

  // ── Profile (cloud) ──────────────────────────────────────────
  changePassword: (currentPassword, newPassword) =>
    cloudReq("/auth/change-password", { method: "POST", body: JSON.stringify({ currentPassword, newPassword }) }),

  // ── Zones (cloud) ────────────────────────────────────────────
  getZones: () => cloudReq("/zones"),
  createZone: (data) => cloudReq("/zones", { method: "POST", body: JSON.stringify(data) }),
  deleteZone: (id) => cloudReq(`/zones/${id}`, { method: "DELETE" }),

  // ── 💪 Форма (cloud) ─────────────────────────────────────────
  fitLibrary: () => cloudReq("/fitness/library"),
  fitPlan: (date) => cloudReq(`/fitness/plan${date ? `?date=${date}` : ""}`),
  fitSaveDay: (date, data) => cloudReq(`/fitness/days/${date}`, { method: "PUT", body: JSON.stringify(data) }),
  fitWorkouts: (from, to) => cloudReq(`/fitness/workouts${from ? `?from=${from}&to=${to || from}` : ""}`),
  fitUpdateWorkout: (id, data) => cloudReq(`/fitness/workouts/${id}`, { method: "PUT", body: JSON.stringify(data) }),
  fitSetCheck: (date, key, done) => cloudReq(`/fitness/checks/${date}`, { method: "PUT", body: JSON.stringify({ key, done }) }),
  fitSaveProfile: (data) => cloudReq("/fitness/profile", { method: "PUT", body: JSON.stringify(data) }),
  fitCoachDraft: (date, wish) => cloudReq("/fitness/coach/draft", { method: "POST", body: JSON.stringify({ date, wish }) }),
  fitAddExtra: (data) => cloudReq("/fitness/extras", { method: "POST", body: JSON.stringify(data) }),
  fitDeleteExtra: (id) => cloudReq(`/fitness/extras/${id}`, { method: "DELETE" }),
  fitCreateWorkout: (data) => cloudReq("/fitness/workouts", { method: "POST", body: JSON.stringify(data) }),
  fitDeleteWorkout: (id) => cloudReq(`/fitness/workouts/${id}`, { method: "DELETE" }),
  fitSetOverride: (date, workouts, note) =>
    cloudReq(`/fitness/overrides/${date}`, { method: "PUT", body: JSON.stringify({ workouts, note }) }),
  fitSummary: () => cloudReq("/fitness/summary"),

  // ── AI Agent (cloud) ─────────────────────────────────────────
  agentChat: (message, history) =>
    cloudReq("/agent/chat", { method: "POST", body: JSON.stringify({ message, history }) }),

  // Camera URL — повертає URL (не робить fetch, використовується в Image)
  haCameraUrl: async (entityId) => {
    const base = await getLocalBase();
    return `${base}/api/ha/camera/${entityId}`;
  },
  haCameraStreamUrl: async (entityId) => {
    const base = await getLocalBase();
    return `${base}/api/ha/camera-stream/${entityId}`;
  },

  // ── 📚 База знань і 💼 Робота (local, /api/kb/*) ─────────────
  // Приватне (rezume/, private/) сервер віддає лише власнику — клієнт нічого не вирішує.
  kbList: () => localReq("/kb/list"),
  kbSearch: (q) => localReq(`/kb/search?q=${encodeURIComponent(q)}`),
  kbGet: (path) => localReq(`/kb/get?path=${encodeURIComponent(path)}`),
  kbStats: () => localReq("/kb/stats"),
  // «Марс» на ПК може думати до 100 с; signal — щоб користувач міг скасувати
  kbAsk: (question, signal) =>
    localReq("/kb/ask", { method: "POST", body: JSON.stringify({ question }), signal }),
  // PDF резюме завантажується файлом (expo-file-system), тож потрібні адреса й заголовок
  kbResumeRequest: async (path) => {
    const base = await getLocalBase();
    const token = await getToken();
    return {
      url: `${base}/api/kb/resume?path=${encodeURIComponent(path)}`,
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    };
  },
};
