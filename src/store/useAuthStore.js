import { create } from "zustand";
import AsyncStorage from "@react-native-async-storage/async-storage";

export const useAuthStore = create((set, get) => ({
  token: null,
  user: null,
  isLoading: true,
  // Повідомлення для екрана входу (напр. «Сесія закінчилась — увійдіть знову»)
  notice: null,

  init: async () => {
    try {
      const raw = await AsyncStorage.getItem("auth");
      if (raw) {
        const { token, user } = JSON.parse(raw);
        set({ token, user });
      }
    } catch {}
    set({ isLoading: false });
  },

  login: async (token, user) => {
    await AsyncStorage.setItem("auth", JSON.stringify({ token, user }));
    set({ token, user, notice: null });
  },

  // reason — текст для екрана входу; без нього звичайний вихід
  logout: async (reason) => {
    await AsyncStorage.removeItem("auth");
    set({ token: null, user: null, notice: typeof reason === "string" ? reason : null });
  },

  clearNotice: () => set({ notice: null }),
}));
