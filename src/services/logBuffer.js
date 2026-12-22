// Журнал застосунку в пам'яті (останні 200 записів) для екрана «Налаштування → Діагностика».
// Перехоплює console.log/warn/error один раз — імпортується в кореневому макеті, до будь-яких екранів.
const MAX_LOGS = 200;
const logs = [];
const listeners = new Set();

function format(a) {
  if (a instanceof Error) return `${a.message}\n${a.stack || ""}`;
  if (typeof a === "object" && a !== null) {
    try { return JSON.stringify(a, null, 2); } catch { return String(a); }
  }
  return String(a);
}

function add(level, args) {
  logs.unshift({
    id: `${Date.now()}-${Math.random()}`,
    level,
    msg: args.map(format).join(" "),
    time: new Date().toLocaleTimeString("uk-UA"),
  });
  if (logs.length > MAX_LOGS) logs.pop();
  listeners.forEach((fn) => fn());
}

if (!global.__homeHubLogPatched) {
  global.__homeHubLogPatched = true;
  for (const level of ["log", "warn", "error"]) {
    const orig = console[level];
    console[level] = (...a) => { orig(...a); add(level, a); };
  }
}

export function getLogs() { return [...logs]; }
export function clearLogs() { logs.length = 0; listeners.forEach((fn) => fn()); }
export function subscribeLogs(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function logsAsText() {
  return logs.map((l) => `[${l.time}][${l.level.toUpperCase()}] ${l.msg}`).join("\n");
}
