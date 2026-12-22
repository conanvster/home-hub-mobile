// Локальні нагадування модуля «💪 Форма»: заміри, їжа (дробово), вода, тренування, сон.
// Плануються на телефоні (expo-notifications), сервер не потрібен. Ідентифікатори — "fit-<id>[-<день>]".
import * as Notifications from "expo-notifications";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";

const KEY = "fitReminders";
const CHANNEL = "fitness";

// weekdays: 1 = неділя … 7 = субота (як в expo-notifications); порожньо = щодня
export const DEFAULT_REMINDERS = [
  { id: "weigh",   title: "⚖️ Вага й зарядка",   body: "Зважся натщесерце після туалету й зроби ранкову зарядку «спина + коліна» (10 хв).", hour: 7,  minute: 30, weekdays: [], enabled: true },
  { id: "bp",      title: "🩺 Тиск і пульс",      body: "Сидячи, після 5 хв спокою. Запиши у «Форма → Сьогодні».",                         hour: 7,  minute: 45, weekdays: [2, 4, 6], enabled: true },
  { id: "girth",   title: "📏 Обхвати",           body: "Талія, груди, стегно, біцепс — зранку.",                                          hour: 8,  minute: 0,  weekdays: [1], enabled: true },
  { id: "snack1",  title: "🍎 Перекус",           body: "Дробово, без пауз > 4 год (шлунок). Білок + без борошняного.",                     hour: 11, minute: 0,  weekdays: [], enabled: true },
  { id: "workout", title: "💪 Тренування",        body: "План дня — у вкладці «Форма». Через 1,5–2 год після їди, не натщесерце.",         hour: 11, minute: 30, weekdays: [], enabled: true },
  { id: "water1",  title: "💧 Вода",              body: "Склянка води. Ціль 2–2,5 л на день.",                                             hour: 13, minute: 0,  weekdays: [], enabled: true },
  { id: "snack2",  title: "🥚 Перекус",           body: "Невелика порція з білком.",                                                       hour: 16, minute: 0,  weekdays: [], enabled: true },
  { id: "water2",  title: "💧 Вода",              body: "Склянка води.",                                                                    hour: 17, minute: 0,  weekdays: [], enabled: true },
  { id: "dinner",  title: "🍲 Легка вечеря",      body: "За 2–3 год до сну: білок + тушковані / варені овочі.",                            hour: 19, minute: 0,  weekdays: [], enabled: true },
  { id: "log",     title: "✍️ Журнал",            body: "Самопочуття дня: коліно, поперек, крепатура, кроки, сон.",                        hour: 21, minute: 0,  weekdays: [], enabled: true },
  { id: "sleep",   title: "😴 Сон",               body: "Час лягати — відновлення важливіше за ще одне тренування.",                       hour: 22, minute: 30, weekdays: [], enabled: true },
];

export async function loadReminders() {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return { enabled: false, list: DEFAULT_REMINDERS };
    const saved = JSON.parse(raw);
    // нові типові нагадування додаються до збережених
    const ids = new Set(saved.list.map((r) => r.id));
    return { ...saved, list: [...saved.list, ...DEFAULT_REMINDERS.filter((r) => !ids.has(r.id))] };
  } catch {
    return { enabled: false, list: DEFAULT_REMINDERS };
  }
}

async function cancelAll() {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(all.filter((n) => n.identifier.startsWith("fit-")).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)));
}

// Зберігає й перепланує. Повертає кількість запланованих або кидає помилку (немає дозволу тощо).
export async function saveReminders(state) {
  await AsyncStorage.setItem(KEY, JSON.stringify(state));
  await cancelAll();
  if (!state.enabled) return 0;

  const { status } = await Notifications.requestPermissionsAsync();
  if (status !== "granted") throw new Error("Немає дозволу на сповіщення — увімкни його в налаштуваннях Android");

  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: "Форма: нагадування",
      importance: Notifications.AndroidImportance.HIGH,
    });
  }

  let n = 0;
  for (const r of state.list.filter((x) => x.enabled)) {
    const content = { title: r.title, body: r.body, data: { screen: "fitness" } };
    if (!r.weekdays?.length) {
      await Notifications.scheduleNotificationAsync({
        identifier: `fit-${r.id}`, content,
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: r.hour, minute: r.minute, channelId: CHANNEL },
      });
      n++;
    } else {
      for (const weekday of r.weekdays) {
        await Notifications.scheduleNotificationAsync({
          identifier: `fit-${r.id}-${weekday}`, content,
          trigger: { type: Notifications.SchedulableTriggerInputTypes.WEEKLY, weekday, hour: r.hour, minute: r.minute, channelId: CHANNEL },
        });
        n++;
      }
    }
  }
  return n;
}
