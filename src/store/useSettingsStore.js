import { create } from "zustand";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { startLocationTracking, stopLocationTracking } from "../tasks/locationTask";

const DEFAULTS = {
  localUrl: "http://192.168.1.34",
  phoneTracking: false,
  fontScale: 1.5,
  features: {
    tracking: true,
    ha: true,
    kanban: true,
    chat: true,
    photos: true,
    files: true,
    fitness: true,
    knowledge: true,
    job: true,
  },
};

export const useSettingsStore = create((set, get) => ({
  ...DEFAULTS,
  localOnline: null, // null = перевіряється, true = доступний, false = недоступний

  init: async () => {
    try {
      const raw = await AsyncStorage.getItem("settings");
      if (raw) {
        const saved = JSON.parse(raw);
        // нові вкладки (напр. «Форма») мають з'явитися й у тих, хто вже зберіг налаштування
        set({ ...saved, features: { ...DEFAULTS.features, ...(saved.features || {}) } });
      }
    } catch {}
  },

  setFontScale: async (scale) => {
    const next = { ...get(), fontScale: scale };
    set({ fontScale: scale });
    await AsyncStorage.setItem("settings", JSON.stringify(next));
  },

  setLocalUrl: async (url) => {
    const next = { ...get(), localUrl: url };
    set({ localUrl: url });
    await AsyncStorage.setItem("settings", JSON.stringify(next));
  },

  toggleFeature: async (key) => {
    const features = { ...get().features, [key]: !get().features[key] };
    const next = { ...get(), features };
    set({ features });
    await AsyncStorage.setItem("settings", JSON.stringify(next));
  },

  setPhoneTracking: async (enabled) => {
    try {
      if (enabled) {
        await startLocationTracking();
      } else {
        await stopLocationTracking();
      }
      set({ phoneTracking: enabled });
      const s = get();
      await AsyncStorage.setItem("settings", JSON.stringify({ ...s, phoneTracking: enabled }));
    } catch (err) {
      throw err;
    }
  },

  checkLocalServer: async () => {
    const { localUrl } = get();
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3000);
      const res = await fetch(`${localUrl}/api/status`, { signal: controller.signal });
      clearTimeout(timeout);
      const online = res.ok;
      set({ localOnline: online });
      return online;
    } catch {
      set({ localOnline: false });
      return false;
    }
  },
}));
