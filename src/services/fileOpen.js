// Відкриття файлу з сервера без браузера: завантаження в кеш із заголовком Authorization
// (одна спроба оновити прострочений токен) → системна програма через ACTION_VIEW з content://
// і FLAG_GRANT_READ_URI_PERMISSION. Так адреса з токеном не потрапляє в історію браузера.
// Використовують резюме бази знань (kbResume.js) і вкладення чату.
import * as FileSystem from "expo-file-system/legacy";
import * as IntentLauncher from "expo-intent-launcher";
import { refreshToken } from "./api";

const FLAG_GRANT_READ_URI_PERMISSION = 1;

export function makeError(message, status) {
  const e = new Error(message);
  e.status = status;
  return e;
}

// Безпечна назва файлу для кешу
export function safeName(name, fallback = "file") {
  const n = String(name || "").split("/").pop().replace(/[^\w.\-]+/g, "_").replace(/^\.+/, "");
  return (n || fallback).slice(-80);
}

// getRequest() → { url, headers } (викликається повторно після оновлення токена).
// Повертає відповідь downloadAsync ({ status, headers, … }); файл лишається лише при 200.
export async function downloadWithAuth(getRequest, target, offlineMessage = "Немає зв'язку з сервером") {
  await FileSystem.deleteAsync(target, { idempotent: true }).catch(() => {});
  const once = async () => {
    const { url, headers } = await getRequest();
    try {
      const r = await FileSystem.downloadAsync(url, target, { headers });
      return { r, token: headers?.Authorization?.slice(7) };
    } catch {
      throw makeError(offlineMessage);
    }
  };
  let { r, token } = await once();
  if (r.status === 401 && token) {
    // прострочений токен — одна спроба оновити й повторити
    if ((await refreshToken(token)) === "ok") ({ r } = await once());
  }
  if (r.status !== 200) await FileSystem.deleteAsync(target, { idempotent: true }).catch(() => {});
  return r;
}

// Відкрити завантажений файл системною програмою. Проміс startActivityAsync завершується,
// коли користувач повернеться, — чекаємо лише перші 1,5 с: за цей час приходить відмова
// «немає програми для цього типу».
export async function openWithSystem(fileUri, mime, noAppMessage) {
  const contentUri = await FileSystem.getContentUriAsync(fileUri);
  const launch = IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
    data: contentUri,
    type: /^[\w.+-]+\/[\w.+-]+$/.test(String(mime || "").split(";")[0].trim())
      ? String(mime).split(";")[0].trim()
      : "application/octet-stream",
    flags: FLAG_GRANT_READ_URI_PERMISSION,
  });
  const failed = await Promise.race([
    launch.then(() => false, () => true),
    new Promise((res) => setTimeout(() => res(false), 1500)),
  ]);
  if (failed) throw makeError(noAppMessage || "На телефоні немає програми для цього файлу");
}
