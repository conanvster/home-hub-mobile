// PDF резюме з бази знань (GET /api/kb/resume?path=rezume/….pdf, лише власник):
// завантаження в кеш із заголовком Authorization → системний переглядач PDF
// через ACTION_VIEW з content:// і FLAG_GRANT_READ_URI_PERMISSION (як інсталятор APK).
import { Platform } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import { api } from "./api";
import { downloadWithAuth, openWithSystem, makeError, safeName } from "./fileOpen";

export async function openResume(path) {
  if (Platform.OS !== "android") throw makeError("Відкриття PDF зроблено лише для Android");
  const target = `${FileSystem.cacheDirectory}kb-${safeName(path, "resume.pdf")}`;
  const r = await downloadWithAuth(() => api.kbResumeRequest(path), target, "Немає зв'язку з домашнім сервером");
  if (r.status !== 200) {
    if (r.status === 403) throw makeError("Доступно лише власнику бази знань", 403);
    if (r.status === 401) throw makeError("Сесія закінчилась — увійдіть знову", 401);
    if (r.status === 404) throw makeError("Файл не знайдено в базі знань", 404);
    throw makeError(`Сервер відповів ${r.status} — резюме не завантажено`, r.status);
  }
  await openWithSystem(target, "application/pdf", "На телефоні немає програми для перегляду PDF");
}
