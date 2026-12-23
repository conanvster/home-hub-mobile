// Завантаження й встановлення APK з домашнього сервера.
// Крок 1: завантаження в кеш із прогресом (legacy API expo-file-system — він має колбек прогресу).
// Крок 2: перевірка розміру й sha256 (для файлів понад SHA_LIMIT — лише розмір, щоб не тримати
//         весь файл у пам'яті).
// Назву пакета APK (ua.com.mytracking.homehub) у JS не перевіряємо: AndroidManifest.xml у
// APK стиснутий, а розбір без нативного модуля (PackageManager) чи бібліотеки inflate ненадійний.
// Підмінити сам Home Hub не дасть Android (інший підпис → відмова інсталятора).
// Крок 3: системний інсталятор через ACTION_VIEW з content:// і FLAG_GRANT_READ_URI_PERMISSION.
import { Linking, Platform } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import { File } from "expo-file-system";
import * as Crypto from "expo-crypto";
import * as IntentLauncher from "expo-intent-launcher";
import * as Application from "expo-application";

const SHA_LIMIT = 200 * 1024 * 1024;
const FLAG_GRANT_READ_URI_PERMISSION = 1;
const APK_MIME = "application/vnd.android.package-archive";

function toHex(buf) {
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

// onProgress(0..1); повертає { uri, verified: "sha256" | "size" }
export async function downloadApk(url, latest, onProgress) {
  if (!url) throw new Error("Адреса файлу оновлення не на домашньому сервері — завантаження скасовано");
  // versionName приходить із сервера — у назві файлу лише безпечні символи
  const tag = String(latest?.versionName || "new").replace(/[^\w.\-]+/g, "_").replace(/^\.+/, "").slice(0, 40) || "new";
  const target = `${FileSystem.cacheDirectory}home-hub-${tag}.apk`;
  await FileSystem.deleteAsync(target, { idempotent: true }).catch(() => {});
  // старі завантаження не лишаємо в кеші
  try {
    const files = await FileSystem.readDirectoryAsync(FileSystem.cacheDirectory);
    await Promise.all(files.filter((f) => /^home-hub-.*\.apk$/.test(f))
      .map((f) => FileSystem.deleteAsync(FileSystem.cacheDirectory + f, { idempotent: true })));
  } catch {}

  const dl = FileSystem.createDownloadResumable(url, target, {}, (p) => {
    const total = p.totalBytesExpectedToWrite > 0 ? p.totalBytesExpectedToWrite : latest?.size || 0;
    if (total > 0) onProgress?.(Math.min(1, p.totalBytesWritten / total));
  });
  let result;
  try {
    result = await dl.downloadAsync();
  } catch (e) {
    throw new Error("Не вдалося завантажити: немає зв'язку з домашнім сервером");
  }
  if (!result || result.status !== 200) {
    throw new Error(`Сервер відповів ${result?.status ?? "помилкою"} — файл не завантажено`);
  }

  const info = await FileSystem.getInfoAsync(target);
  if (latest?.size && info.size !== latest.size) {
    throw new Error(`Файл завантажився не повністю (${info.size} з ${latest.size} байт). Спробуйте ще раз.`);
  }

  let verified = "size";
  if (latest?.sha256 && info.size <= SHA_LIMIT) {
    const bytes = await new File(target).bytes();
    const hash = toHex(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, bytes));
    if (hash.toLowerCase() !== String(latest.sha256).toLowerCase()) {
      await FileSystem.deleteAsync(target, { idempotent: true }).catch(() => {});
      throw new Error("Контрольна сума не збігається — файл пошкоджений. Спробуйте завантажити ще раз.");
    }
    verified = "sha256";
  }
  onProgress?.(1);
  return { uri: target, verified };
}

export async function openInstaller(fileUri) {
  if (Platform.OS !== "android") throw new Error("Встановлення APK можливе лише на Android");
  const contentUri = await FileSystem.getContentUriAsync(fileUri);
  // не чекаємо на результат: інсталятор живе своїм життям
  IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
    data: contentUri,
    type: APK_MIME,
    flags: FLAG_GRANT_READ_URI_PERMISSION,
  }).catch(() => {});
}

// Налаштування «Установка з невідомих джерел» саме для Home Hub
export async function openUnknownSourcesSettings() {
  try {
    await IntentLauncher.startActivityAsync(IntentLauncher.ActivityAction.MANAGE_UNKNOWN_APP_SOURCES, {
      data: `package:${Application.applicationId || "ua.com.mytracking.homehub"}`,
    });
  } catch {
    await Linking.openSettings();
  }
}

export function openInBrowser(url) {
  return Linking.openURL(url);
}
