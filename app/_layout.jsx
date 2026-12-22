// Журнал — першим, щоб у «Діагностиці» було видно й помилки запуску
import "../src/services/logBuffer";
import { useEffect } from "react";
import { AppState } from "react-native";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useAuthStore } from "../src/store/useAuthStore";
import { useSettingsStore } from "../src/store/useSettingsStore";
import { useUpdateStore } from "../src/store/useUpdateStore";
import { refreshIfStale } from "../src/services/api";
// Визначення фонової задачі — має бути імпортовано до рендеру
import "../src/tasks/locationTask";
import { registerPushToken } from "../src/services/notifications";

// Сервер удома: перевірити доступність, і якщо онлайн — чи не з'явилась нова версія застосунку
async function checkHome() {
  const online = await useSettingsStore.getState().checkLocalServer();
  if (online) useUpdateStore.getState().checkIfDue();
}

export default function RootLayout() {
  const init = useAuthStore((s) => s.init);
  const initSettings = useSettingsStore((s) => s.init);

  useEffect(() => {
    // спершу токен: якщо йому понад добу — тихо оновити, прострочений — на екран входу
    init().then(() => refreshIfStale());
    initSettings().then(checkHome);
    registerPushToken();

    // Перевірка сервера вдома кожні 30 с, лише поки застосунок на екрані
    let interval = setInterval(checkHome, 30000);
    const sub = AppState.addEventListener("change", (st) => {
      if (st === "active") {
        refreshIfStale();
        checkHome();
        if (!interval) interval = setInterval(checkHome, 30000);
      } else if (interval) {
        clearInterval(interval);
        interval = null;
      }
    });

    return () => { if (interval) clearInterval(interval); sub.remove(); };
  }, []);

  return (
    <>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: "#111827" } }} />
    </>
  );
}
