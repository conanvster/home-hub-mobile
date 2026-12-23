// Оновлення застосунку з домашнього сервера (без авторизації):
//   GET {localUrl}/api/app/latest → {versionName, versionCode, notes, size, sha256, uploadedAt, downloadUrl}
//   GET {localUrl}{downloadUrl}   → сам APK
// Перевірка — при старті й не частіше ніж раз на CHECK_EVERY, лише коли сервер вдома доступний.
// Маніфест не підписаний, тож приймаємо лише правдоподібні дані: versionCode — ціле число,
// sha256 — 64 hex-символи, downloadUrl — лише відносний шлях (або та сама адреса, що localUrl).
import { create } from "zustand";
import * as Application from "expo-application";
import { useSettingsStore } from "./useSettingsStore";

const CHECK_EVERY = 3 * 3600 * 1000;

export const installedVersion = {
  name: Application.nativeApplicationVersion || "?",
  code: Number(Application.nativeBuildVersion) || 0,
};

export const useUpdateStore = create((set, get) => ({
  latest: null,       // відповідь /api/app/latest або null (на сервері немає APK)
  available: false,   // на сервері новіший versionCode
  checkedAt: 0,
  checking: false,
  error: null,        // текст помилки останньої перевірки

  check: async () => {
    if (get().checking) return get().available;
    const { localUrl } = useSettingsStore.getState();
    set({ checking: true, error: null });
    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(`${localUrl}/api/app/latest`, { signal: controller.signal });
      clearTimeout(t);
      if (res.status === 404) {
        set({ latest: null, available: false, checkedAt: Date.now() });
        return false;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const latest = sanitizeLatest(await res.json(), localUrl);
      const available = latest.versionCode > installedVersion.code;
      set({ latest, available, checkedAt: Date.now() });
      return available;
    } catch (e) {
      // наступна спроба за розкладом — через 10 хв, а не кожні 30 с
      set({
        checkedAt: Date.now() - CHECK_EVERY + 10 * 60 * 1000,
        error: e?.invalidManifest ? e.message : `Оновлення доступне лише вдома (сервер ${hostOf(localUrl)})`,
        ...(e?.invalidManifest ? { latest: null, available: false } : {}),
      });
      return get().available;
    } finally {
      set({ checking: false });
    }
  },

  // Тиха перевірка за розкладом: лише коли сервер онлайн і давно не перевіряли
  checkIfDue: async () => {
    if (useSettingsStore.getState().localOnline !== true) return;
    if (Date.now() - get().checkedAt < CHECK_EVERY) return;
    await get().check();
  },
}));

export function hostOf(url) {
  return String(url || "").replace(/^https?:\/\//, "").replace(/\/.*$/, "");
}

function originOf(url) {
  const m = /^(https?:\/\/[^/?#]+)/i.exec(String(url || ""));
  return m ? m[1].toLowerCase() : null;
}

// Адреса APK: відносний шлях "/…" від localUrl або абсолютна адреса того самого сервера.
// Інший хост, "//host", схеми на кшталт intent:/file: → null.
export function resolveDownloadUrl(downloadUrl, localUrl) {
  const base = String(localUrl || "").replace(/\/+$/, "");
  const path = downloadUrl || "/api/app/download";
  if (typeof path !== "string" || /[\s\\]/.test(path)) return null;
  if (path.startsWith("/") && !path.startsWith("//")) return `${base}${path}`;
  const origin = originOf(path);
  if (origin && origin === originOf(base)) return path;
  return null;
}

function invalid(msg) {
  const e = new Error(`Сервер оновлень повернув некоректні дані: ${msg}`);
  e.invalidManifest = true;
  return e;
}

// Перевірка відповіді /api/app/latest; повертає очищений об'єкт або кидає помилку
export function sanitizeLatest(raw, localUrl) {
  if (!raw || typeof raw !== "object") throw invalid("не JSON-об'єкт");
  const versionCode = raw.versionCode;
  if (!Number.isInteger(versionCode) || versionCode <= 0 || versionCode > 2100000000) throw invalid("versionCode");
  if (raw.sha256 != null && !/^[0-9a-f]{64}$/i.test(String(raw.sha256))) throw invalid("sha256");
  if (raw.size != null && !(Number.isInteger(raw.size) && raw.size > 0)) throw invalid("size");
  if (!resolveDownloadUrl(raw.downloadUrl, localUrl)) throw invalid("адреса файлу не на домашньому сервері");
  return {
    versionCode,
    versionName: String(raw.versionName ?? versionCode).slice(0, 40),
    notes: typeof raw.notes === "string" ? raw.notes.slice(0, 4000) : "",
    size: raw.size ?? null,
    sha256: raw.sha256 ? String(raw.sha256).toLowerCase() : null,
    uploadedAt: raw.uploadedAt ?? null,
    downloadUrl: raw.downloadUrl || "/api/app/download",
  };
}

export function downloadUrlOf(latest) {
  const { localUrl } = useSettingsStore.getState();
  return resolveDownloadUrl(latest?.downloadUrl, localUrl);
}

export function formatSize(bytes) {
  if (!bytes) return "—";
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} МБ` : `${Math.round(bytes / 1024)} КБ`;
}
