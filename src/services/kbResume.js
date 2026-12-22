// PDF резюме з бази знань (GET /api/kb/resume?path=rezume/….pdf, лише власник):
// завантаження в кеш із заголовком Authorization → системний переглядач PDF
// через ACTION_VIEW з content:// і FLAG_GRANT_READ_URI_PERMISSION (як інсталятор APK).
import { Platform } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import * as IntentLauncher from "expo-intent-launcher";
import { api, refreshToken } from "./api";

const FLAG_GRANT_READ_URI_PERMISSION = 1;

function makeError(message, status) {
  const e = new Error(message);
  e.status = status;
  return e;
}

async function download(path, target) {
  const { url, headers } = await api.kbResumeRequest(path);
  let r;
  try {
    r = await FileSystem.downloadAsync(url, target, { headers });
  } catch {
    throw makeError("Немає зв'язку з домашнім сервером");
  }
  return { r, token: headers.Authorization?.slice(7) };
}

export async function openResume(path) {
  if (Platform.OS !== "android") throw makeError("Відкриття PDF зроблено лише для Android");
  const name = path.split("/").pop().replace(/[^\w.\-]+/g, "_");
  const target = `${FileSystem.cacheDirectory}kb-${name}`;
  await FileSystem.deleteAsync(target, { idempotent: true }).catch(() => {});

  let { r, token } = await download(path, target);
  if (r.status === 401 && token) {
    // прострочений токен — одна спроба оновити й повторити
    if ((await refreshToken(token)) === "ok") ({ r } = await download(path, target));
  }
  if (r.status !== 200) {
    await FileSystem.deleteAsync(target, { idempotent: true }).catch(() => {});
    if (r.status === 403) throw makeError("Доступно лише власнику бази знань", 403);
    if (r.status === 401) throw makeError("Сесія закінчилась — увійдіть знову", 401);
    if (r.status === 404) throw makeError("Файл не знайдено в базі знань", 404);
    throw makeError(`Сервер відповів ${r.status} — резюме не завантажено`, r.status);
  }

  const contentUri = await FileSystem.getContentUriAsync(target);
  // Проміс завершується, коли користувач повернеться з переглядача, — чекаємо лише
  // перші 1,5 с: за цей час приходить відмова «немає програми для PDF».
  const launch = IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
    data: contentUri,
    type: "application/pdf",
    flags: FLAG_GRANT_READ_URI_PERMISSION,
  });
  const failed = await Promise.race([
    launch.then(() => false, () => true),
    new Promise((res) => setTimeout(() => res(false), 1500)),
  ]);
  if (failed) throw makeError("На телефоні немає програми для перегляду PDF");
}
