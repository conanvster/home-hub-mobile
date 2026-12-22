// Оновлення застосунку з домашнього сервера (без авторизації):
//   GET {localUrl}/api/app/latest → {versionName, versionCode, notes, size, sha256, uploadedAt, downloadUrl}
//   GET {localUrl}{downloadUrl}   → сам APK
// Перевірка — при старті й не частіше ніж раз на CHECK_EVERY, лише коли сервер вдома доступний.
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
      const latest = await res.json();
      const available = Number(latest?.versionCode) > installedVersion.code;
      set({ latest, available, checkedAt: Date.now() });
      return available;
    } catch (e) {
      // наступна спроба за розкладом — через 10 хв, а не кожні 30 с
      set({ checkedAt: Date.now() - CHECK_EVERY + 10 * 60 * 1000, error: `Оновлення доступне лише вдома (сервер ${hostOf(localUrl)})` });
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

export function downloadUrlOf(latest) {
  const { localUrl } = useSettingsStore.getState();
  const path = latest?.downloadUrl || "/api/app/download";
  return /^https?:\/\//.test(path) ? path : `${localUrl}${path}`;
}

export function formatSize(bytes) {
  if (!bytes) return "—";
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} МБ` : `${Math.round(bytes / 1024)} КБ`;
}
