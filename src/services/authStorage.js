// Сховище сесії. JWT — у expo-secure-store (Android Keystore), профіль користувача —
// в AsyncStorage під ключем "auth" (без токена).
// Перенесення зі старих версій (≤1.4.1 тримали {token, user} в AsyncStorage): при першому
// читанні токен переїжджає в SecureStore, а з AsyncStorage видаляється.
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";

const USER_KEY = "auth";             // AsyncStorage: {"user": {...}}
const TOKEN_KEY = "homehub.jwt";     // SecureStore
// фонова задача геолокації читає токен і при заблокованому екрані (iOS; на Android ігнорується)
const SECURE_OPTS = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };

async function readUserRecord() {
  try {
    const raw = await AsyncStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

async function secureGet() {
  try {
    return await SecureStore.getItemAsync(TOKEN_KEY, SECURE_OPTS);
  } catch {
    return null; // ключ Keystore недоступний/скинутий — як «не увійшов»
  }
}

// Кеш у пам'яті: усі записи йдуть через цей модуль, тож SecureStore читаємо раз на запуск JS
let cache; // undefined — ще не читали; null — немає сесії
let gen = 0; // росте при вході/виході: читання, що почалось раніше, не перезапише кеш

// → { token, user } або null
export async function readAuth() {
  if (cache !== undefined) return cache;
  const myGen = gen;
  const rec = await readUserRecord();
  let token = await secureGet();
  if (!token && rec?.token) {
    // старий формат: переносимо токен у SecureStore і прибираємо з AsyncStorage
    token = rec.token;
    try {
      await SecureStore.setItemAsync(TOKEN_KEY, token, SECURE_OPTS);
      await AsyncStorage.setItem(USER_KEY, JSON.stringify({ user: rec.user || null }));
    } catch {}
  } else if (token && rec?.token) {
    // перенесення перервалось між кроками — дочищаємо
    await AsyncStorage.setItem(USER_KEY, JSON.stringify({ user: rec.user || null })).catch(() => {});
  }
  const result = token ? { token, user: rec?.user || null } : null;
  if (myGen === gen) cache = result;
  return result;
}

export async function readToken() {
  return (await readAuth())?.token || null;
}

export async function writeAuth(token, user) {
  gen++;
  cache = undefined;
  await SecureStore.setItemAsync(TOKEN_KEY, token, SECURE_OPTS);
  await AsyncStorage.setItem(USER_KEY, JSON.stringify({ user: user || null }));
  gen++;
  cache = { token, user: user || null };
}

export async function clearAuth() {
  gen++;
  cache = null;
  await SecureStore.deleteItemAsync(TOKEN_KEY, SECURE_OPTS).catch(() => {});
  await AsyncStorage.removeItem(USER_KEY).catch(() => {});
}
