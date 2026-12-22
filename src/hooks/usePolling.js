// Опитування сервера без спаму в журнал:
// - лише поки екран у фокусі й застосунок на передньому плані;
// - мережева помилка → пауза росте ×2 (до 2 хв), успіх — назад до звичайного інтервалу;
// - сесія закінчилась (401 після невдалого refresh) → опитування зупиняється;
// - у журнал пишеться лише перша помилка серії, а не кожна спроба;
// - resetKey: зміна (напр. інший діалог) перезапускає опитування одразу.
import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import { useIsFocused } from "expo-router";

const MAX_DELAY = 120000;

export function usePolling(fn, intervalMs, { enabled = true, label = "Опитування", resetKey = null } = {}) {
  const focused = useIsFocused();
  const fnRef = useRef(fn);
  fnRef.current = fn;

  useEffect(() => {
    if (!enabled || !focused) return;
    let stopped = false;
    let timer = null;
    let delay = intervalMs;
    let failures = 0;
    let appActive = AppState.currentState === "active";
    let running = false;

    async function tick() {
      timer = null;
      if (stopped) return;
      if (!appActive) return; // продовжимо, коли застосунок повернеться
      running = true;
      try {
        await fnRef.current();
        failures = 0;
        delay = intervalMs;
      } catch (err) {
        if (err?.sessionExpired) { stopped = true; return; }
        failures += 1;
        if (failures === 1 && !err?.silent) console.warn(`${label}: ${err?.message || err}`);
        delay = err?.network || err?.status >= 500 || err?.status === 401
          ? Math.min(MAX_DELAY, intervalMs * 2 ** failures)
          : Math.min(MAX_DELAY, intervalMs * 2);
      } finally {
        running = false;
      }
      if (!stopped && appActive) timer = setTimeout(tick, delay);
    }

    const sub = AppState.addEventListener("change", (st) => {
      const nowActive = st === "active";
      if (nowActive && !appActive) {
        appActive = true;
        if (!timer && !running && !stopped) tick();
      } else if (!nowActive) {
        appActive = false;
        if (timer) { clearTimeout(timer); timer = null; }
      }
    });

    tick();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      sub.remove();
    };
  }, [enabled, focused, intervalMs, label, resetKey]);
}
