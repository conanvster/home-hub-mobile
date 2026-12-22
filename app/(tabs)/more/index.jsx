// «Ще» — усе, що не на нижній панелі: локальні сервіси дому й налаштування.
import { useMemo } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert } from "react-native";
import { router } from "expo-router";
import { useAuthStore } from "../../../src/store/useAuthStore";
import { useSettingsStore } from "../../../src/store/useSettingsStore";
import { fs } from "../../../src/utils/font";

const LOCAL = [
  { key: "ha", route: "/(tabs)/more/ha", icon: "🏡", title: "Дім", desc: "Home Assist." },
  { key: "photos", route: "/(tabs)/more/photos", icon: "🖼️", title: "Фото", desc: "Immich" },
  { key: "files", route: "/(tabs)/more/files", icon: "📁", title: "Файли", desc: "Filebrowser" },
];
const MAIN_LABELS = { tracking: "Трекінг", kanban: "Канбан", chat: "Чат", fitness: "Форма" };

function makeStyles(k) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: "#111827" },
    header: { paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: "#374151" },
    headerTitle: { fontSize: fs(18, k), fontWeight: "700", color: "#fff" },
    body: { padding: 16, gap: 12 },
    sectionRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 4 },
    sectionTitle: { color: "#9ca3af", fontSize: fs(12, k), fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.5 },
    pill: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#1f2937", borderRadius: 14, paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1, borderColor: "#374151" },
    pillText: { color: "#d1d5db", fontSize: fs(11, k) },
    dot: { width: 8, height: 8, borderRadius: 4 },
    grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
    tile: { width: "31%", flexGrow: 1, backgroundColor: "#1f2937", borderRadius: 14, paddingVertical: 14, paddingHorizontal: 8, alignItems: "center", gap: 4, borderWidth: 1, borderColor: "#374151" },
    tileOff: { opacity: 0.45 },
    tileIcon: { fontSize: fs(26, k) },
    tileTitle: { color: "#fff", fontSize: fs(13, k), fontWeight: "600" },
    tileDesc: { color: "#6b7280", fontSize: fs(10, k) },
    row: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: "#1f2937", borderRadius: 14, padding: 14, borderWidth: 1, borderColor: "#374151" },
    rowIcon: { fontSize: fs(22, k) },
    rowTitle: { color: "#fff", fontSize: fs(14, k), fontWeight: "600" },
    rowDesc: { color: "#6b7280", fontSize: fs(11, k), marginTop: 2 },
    chevron: { color: "#6b7280", fontSize: fs(20, k), marginLeft: "auto" },
    hint: { color: "#6b7280", fontSize: fs(12, k) },
  });
}

export default function MoreScreen() {
  const user = useAuthStore((x) => x.user);
  const { features, localOnline, fontScale, checkLocalServer, localUrl } = useSettingsStore();
  const s = useMemo(() => makeStyles(fontScale), [fontScale]);

  const local = LOCAL.filter((x) => features[x.key]);
  const hiddenMain = Object.keys(MAIN_LABELS).filter((k) => !features[k]).map((k) => MAIN_LABELS[k]);
  const status = localOnline === true
    ? { color: "#22c55e", text: "вдома, онлайн" }
    : localOnline === false ? { color: "#ef4444", text: "недоступний" } : { color: "#f59e0b", text: "перевірка…" };

  function open(item) {
    if (localOnline !== true) {
      Alert.alert(`${item.icon} ${item.title}`, `Доступно лише в домашній мережі (${localUrl}). Сервер зараз недоступний.`, [
        { text: "OK", style: "cancel" },
        { text: "Перевірити ще раз", onPress: () => checkLocalServer() },
      ]);
      return;
    }
    router.push(item.route);
  }

  return (
    <View style={s.container}>
      <View style={s.header}><Text style={s.headerTitle}>☰ Ще</Text></View>
      <ScrollView contentContainerStyle={s.body}>
        {local.length > 0 && (
          <>
            <View style={s.sectionRow}>
              <Text style={s.sectionTitle}>Вдома</Text>
              <TouchableOpacity style={s.pill} onPress={() => checkLocalServer()} accessibilityLabel="Перевірити сервер">
                <View style={[s.dot, { backgroundColor: status.color }]} />
                <Text style={s.pillText}>{status.text} ↻</Text>
              </TouchableOpacity>
            </View>
            <View style={s.grid}>
              {local.map((x) => (
                <TouchableOpacity key={x.key} style={[s.tile, localOnline !== true && s.tileOff]} onPress={() => open(x)}>
                  <Text style={s.tileIcon}>{x.icon}</Text>
                  <Text style={s.tileTitle} numberOfLines={1}>{x.title}</Text>
                  <Text style={s.tileDesc} numberOfLines={1}>{x.desc}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </>
        )}

        <Text style={[s.sectionTitle, { marginTop: 8 }]}>Застосунок</Text>
        <TouchableOpacity style={s.row} onPress={() => router.push("/(tabs)/more/settings")}>
          <Text style={s.rowIcon}>⚙️</Text>
          <View style={{ flexShrink: 1 }}>
            <Text style={s.rowTitle}>Налаштування</Text>
            <Text style={s.rowDesc} numberOfLines={2}>Розділи, шрифт, пароль, сервер{user?.email ? `\n${user.email}` : ""}</Text>
          </View>
          <Text style={s.chevron}>›</Text>
        </TouchableOpacity>

        {hiddenMain.length > 0 && (
          <Text style={s.hint}>Вимкнено: {hiddenMain.join(", ")}. Увімкнути можна в Налаштуваннях → Функції.</Text>
        )}
      </ScrollView>
    </View>
  );
}
