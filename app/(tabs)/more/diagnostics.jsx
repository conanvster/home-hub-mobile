// Налаштування → Діагностика: журнал застосунку (для розбору проблем, звичайному користувачу не заважає).
import { useEffect, useMemo, useState } from "react";
import { View, Text, FlatList, Share, Platform } from "react-native";
import { ScreenHeader, Button } from "../../../src/components/ui";
import { getLogs, clearLogs, subscribeLogs, logsAsText } from "../../../src/services/logBuffer";
import { useSettingsStore } from "../../../src/store/useSettingsStore";
import { installedVersion } from "../../../src/store/useUpdateStore";
import { colors, space } from "../../../src/theme";
import { fs } from "../../../src/utils/font";

const LEVEL_COLOR = { log: colors.textMuted, warn: "#facc15", error: colors.danger };
const MONO = Platform.OS === "ios" ? "Menlo" : "monospace";
const FILTERS = [
  { key: "all", label: "Усе" },
  { key: "problems", label: "Помилки" },
];

export default function DiagnosticsScreen() {
  const k = useSettingsStore((s) => s.fontScale);
  const [logs, setLogs] = useState(getLogs());
  const [filter, setFilter] = useState("problems");

  useEffect(() => subscribeLogs(() => setLogs(getLogs())), []);
  const shown = useMemo(
    () => (filter === "all" ? logs : logs.filter((l) => l.level !== "log")),
    [logs, filter]
  );

  function share() {
    Share.share({ message: `Home Hub ${installedVersion.name} (${installedVersion.code})\n\n${logsAsText()}` });
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHeader title="Діагностика" back />
      <View style={{ flexDirection: "row", gap: space.sm, padding: space.md, flexWrap: "wrap" }}>
        {FILTERS.map((f) => (
          <Button key={f.key} small title={f.label} variant={filter === f.key ? "primary" : "secondary"} onPress={() => setFilter(f.key)} />
        ))}
        <View style={{ flex: 1 }} />
        <Button small title="Поділитися" variant="secondary" onPress={share} />
        <Button small title="Очистити" variant="ghost" onPress={clearLogs} />
      </View>
      <FlatList
        data={shown}
        keyExtractor={(l) => l.id}
        contentContainerStyle={{ padding: space.md, gap: space.sm }}
        ListEmptyComponent={
          <Text style={{ color: colors.textMuted, textAlign: "center", marginTop: 40, fontSize: fs(14, k) }}>
            {filter === "all" ? "Журнал порожній" : "Помилок немає 👍"}
          </Text>
        }
        renderItem={({ item: l }) => (
          <View style={{ borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: space.sm }}>
            <Text style={{ color: LEVEL_COLOR[l.level], fontSize: fs(11, k), fontFamily: MONO }}>
              {l.time} · {l.level.toUpperCase()}
            </Text>
            <Text selectable style={{ color: "#e5e7eb", fontSize: fs(12, k), fontFamily: MONO }}>{l.msg}</Text>
          </View>
        )}
      />
    </View>
  );
}
