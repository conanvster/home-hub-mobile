// Перелік записів бази знань (/api/kb/list) — спільний для «Знань», «Роботи» й плитки в «Ще».
// Власник бази знань (HUB_OWNER_EMAILS на сервері) отримує й приватні теки; родинний ключ — ні.
// Тому «я власник» = у переліку є записи rezume/. Висновок кешується в AsyncStorage,
// щоб плитка «Робота» не блимала при кожному відкритті «Ще».
import { create } from "zustand";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { api } from "../services/api";
import { useAuthStore } from "./useAuthStore";

// кеш окремо для кожного акаунта: після виходу й входу іншим не лишається чужий висновок
const ownerKey = () => `kbOwner:${String(useAuthStore.getState().user?.email || "").toLowerCase()}`;
const FRESH_MS = 5 * 60 * 1000;

export const isOwnerList = (entries) => (entries || []).some((e) => String(e.path || "").startsWith("rezume/"));

export const useKbStore = create((set, get) => ({
  entries: null,   // null — ще не завантажено
  error: null,
  loading: false,
  loadedAt: 0,
  isOwner: null,   // null — невідомо; true/false — з останнього переліку або кешу

  init: async () => {
    try {
      const v = await AsyncStorage.getItem(ownerKey());
      if (v != null && get().isOwner == null) set({ isOwner: v === "1" });
    } catch {}
  },

  // force=false — не частіше ніж раз на FRESH_MS
  load: async (force = false) => {
    const st = get();
    if (st.loading) return st.entries;
    if (!force && st.entries && Date.now() - st.loadedAt < FRESH_MS) return st.entries;
    set({ loading: true });
    try {
      const r = await api.kbList();
      const entries = r.entries || [];
      const isOwner = isOwnerList(entries);
      set({ entries, error: null, loadedAt: Date.now(), isOwner });
      AsyncStorage.setItem(ownerKey(), isOwner ? "1" : "0").catch(() => {});
      return entries;
    } catch (e) {
      if (!e.silent) set({ error: e.message });
      return get().entries;
    } finally {
      set({ loading: false });
    }
  },

  // 403 від /kb/resume або /kb/get rezume/… — точно не власник
  markNotOwner: () => {
    set({ isOwner: false });
    AsyncStorage.setItem(ownerKey(), "0").catch(() => {});
  },
}));

// Вихід або вхід іншим акаунтом — забути перелік і висновок про власника
useAuthStore.subscribe((st, prev) => {
  if (st.user?.email !== prev.user?.email) {
    useKbStore.setState({ entries: null, error: null, loadedAt: 0, isOwner: null });
    if (st.user) useKbStore.getState().init();
  }
});
