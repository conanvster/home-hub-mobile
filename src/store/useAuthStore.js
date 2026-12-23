import { create } from "zustand";
import { readAuth, writeAuth, clearAuth } from "../services/authStorage";

export const useAuthStore = create((set, get) => ({
  token: null,
  user: null,
  isLoading: true,
  // Повідомлення для екрана входу (напр. «Сесія закінчилась — увійдіть знову»)
  notice: null,

  init: async () => {
    try {
      // токен — у SecureStore; старий запис з AsyncStorage переноситься там же
      const saved = await readAuth();
      if (saved) set({ token: saved.token, user: saved.user });
    } catch {}
    set({ isLoading: false });
  },

  login: async (token, user) => {
    await writeAuth(token, user);
    set({ token, user, notice: null });
  },

  // reason — текст для екрана входу; без нього звичайний вихід
  logout: async (reason) => {
    await clearAuth();
    set({ token: null, user: null, notice: typeof reason === "string" ? reason : null });
  },

  clearNotice: () => set({ notice: null }),
}));
