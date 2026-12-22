// «Ще» — усе, що не на нижній панелі: локальні сервіси дому, налаштування, версія й оновлення.
import { useEffect, useMemo } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert } from "react-native";
import { router } from "expo-router";
import { useSettingsStore } from "../../../src/store/useSettingsStore";
import { useUpdateStore, installedVersion } from "../../../src/store/useUpdateStore";
import { useKbStore } from "../../../src/store/useKbStore";
import { ScreenHeader, SectionTitle, ListRow, Banner } from "../../../src/components/ui";
import { colors, space, radius } from "../../../src/theme";
import { fs } from "../../../src/utils/font";

const LOCAL = [
  { key: "ha", route: "/(tabs)/more/ha", icon: "🏡", title: "Дім", desc: "Home Assist." },
  { key: "photos", route: "/(tabs)/more/photos", icon: "🖼️", title: "Фото", desc: "Immich" },
  { key: "files", route: "/(tabs)/more/files", icon: "📁", title: "Файли", desc: "Filebrowser" },
  { key: "knowledge", route: "/(tabs)/more/knowledge", icon: "📚", title: "Знання", desc: "База знань" },
  // «Робота» — лише власнику бази знань (у /api/kb/list є записи rezume/)
  { key: "job", route: "/(tabs)/more/job", icon: "💼", title: "Робота", desc: "Заявки, резюме", ownerOnly: true },
];
const MAIN_LABELS = { tracking: "Трекінг", kanban: "Канбан", chat: "Чат", fitness: "Форма" };

function makeStyles(k) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.bg },
    body: { padding: space.lg, gap: space.md, paddingBottom: space.xl },
    sectionRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: space.xs },
    pill: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: colors.surface, borderRadius: radius.pill, paddingHorizontal: 12, minHeight: 32, borderWidth: 1, borderColor: colors.border },
    pillText: { color: colors.textMuted, fontSize: fs(12, k) },
    dot: { width: 8, height: 8, borderRadius: 4 },
    grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
    tile: { width: "31%", flexGrow: 1, backgroundColor: colors.surface, borderRadius: radius.md, paddingVertical: space.lg, paddingHorizontal: space.sm, alignItems: "center", gap: 4, borderWidth: 1, borderColor: colors.border, minHeight: 96, justifyContent: "center" },
    tileOff: { opacity: 0.45 },
    tileIcon: { fontSize: fs(26, Math.min(k, 1.5)) },
    tileTitle: { color: colors.text, fontSize: fs(14, k), fontWeight: "600" },
    tileDesc: { color: colors.textMuted, fontSize: fs(11, k) },
    hint: { color: colors.textMuted, fontSize: fs(12, k) },
  });
}

export default function MoreScreen() {
  const { features, localOnline, fontScale, checkLocalServer, localUrl } = useSettingsStore();
  const update = useUpdateStore((x) => (x.available ? x.latest : null));
  const s = useMemo(() => makeStyles(fontScale), [fontScale]);
  const kbOwner = useKbStore((x) => x.isOwner);

  // вдома — оновити перелік бази знань (кешується на 5 хв): з нього видно, чи показувати «Роботу»
  useEffect(() => {
    if (localOnline === true && (features.knowledge || features.job)) useKbStore.getState().load();
  }, [localOnline, features.knowledge, features.job]);

  const local = LOCAL.filter((x) => features[x.key] && (!x.ownerOnly || kbOwner === true));
  const hiddenMain = Object.keys(MAIN_LABELS).filter((k) => !features[k]).map((k) => MAIN_LABELS[k]);
  const status = localOnline === true
    ? { color: colors.success, text: "вдома, онлайн" }
    : localOnline === false ? { color: colors.danger, text: "недоступний" } : { color: colors.warning, text: "перевірка…" };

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
      <ScreenHeader title="Ще" />
      <ScrollView contentContainerStyle={s.body}>
        {update && (
          <Banner tone="success" text={`Доступна версія ${update.versionName}`} action="Оновити"
            onPress={() => router.push("/(tabs)/more/about")} />
        )}

        {local.length > 0 && (
          <>
            <View style={s.sectionRow}>
              <SectionTitle style={{ marginTop: 0 }}>Вдома</SectionTitle>
              <TouchableOpacity style={s.pill} onPress={() => checkLocalServer()} accessibilityLabel="Перевірити сервер" hitSlop={8}>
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

        <SectionTitle>Застосунок</SectionTitle>
        <ListRow icon="⚙️" title="Налаштування" desc="Розділи, шрифт, сервер, акаунт"
          onPress={() => router.push("/(tabs)/more/settings")} />
        <ListRow icon="ℹ️" title="Про застосунок" desc={`Версія ${installedVersion.name} · оновлення`}
          badge={update ? "нова" : null}
          onPress={() => router.push("/(tabs)/more/about")} />

        {hiddenMain.length > 0 && (
          <Text style={s.hint}>Вимкнено: {hiddenMain.join(", ")}. Увімкнути можна в Налаштуваннях → Розділи.</Text>
        )}
      </ScrollView>
    </View>
  );
}
