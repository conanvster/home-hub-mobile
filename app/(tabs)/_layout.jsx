import { Redirect, Tabs } from "expo-router";
import { Text } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuthStore } from "../../src/store/useAuthStore";
import { useSettingsStore } from "../../src/store/useSettingsStore";
import { useUpdateStore } from "../../src/store/useUpdateStore";
import { fs } from "../../src/utils/font";

// Нижня панель: 4 щоденні хмарні розділи + «Ще» (сітка з рештою сервісів і налаштуваннями).
// Вимкнений у налаштуваннях розділ зникає з панелі. Локальні сервіси (Дім, Фото, Файли) — у «Ще».
const MAIN = [
  { name: "tracking", title: "Трекінг", icon: "🗺️" },
  { name: "kanban", title: "Канбан", icon: "📋" },
  { name: "chat", title: "Чат", icon: "💬" },
  { name: "fitness", title: "Форма", icon: "💪" },
];

export default function TabsLayout() {
  const token = useAuthStore((s) => s.token);
  const features = useSettingsStore((s) => s.features);
  const fontScale = useSettingsStore((s) => s.fontScale);
  const insets = useSafeAreaInsets();
  const updateAvailable = useUpdateStore((s) => s.available);

  if (!token) return <Redirect href="/(auth)/login" />;

  // На панелі 5 кнопок — підписи не ростуть понад 1.5×, щоб не обрізались.
  const k = Math.min(fontScale, 1.5);
  const labelSize = fs(11, k);
  const iconSize = fs(16, k);
  const labelLine = Math.round(labelSize * 1.3);
  // контейнер значка в bottom-tabs не нижчий за 28 px — інакше підпис стискається до нуля
  const barHeight = 6 + Math.max(28, Math.round(iconSize * 1.25)) + labelLine + 2 * 3 + 4 + 6 + 8 + insets.bottom;

  const icon = (emoji) => ({ focused, color }) => (
    <Text style={{ fontSize: iconSize, color, opacity: focused ? 1 : 0.55 }}>{emoji}</Text>
  );
  const label = (title) => ({ focused, color }) => (
    <Text numberOfLines={1} adjustsFontSizeToFit
      style={{ color, fontSize: labelSize, lineHeight: labelLine, flexShrink: 0, fontWeight: focused ? "700" : "500" }}>{title}</Text>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#111827" }} edges={["top"]}>
      <Tabs
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: "#111827" },
          tabBarStyle: {
            backgroundColor: "#1f2937",
            borderTopColor: "#374151",
            borderTopWidth: 1,
            height: barHeight,
            paddingTop: 6,
            paddingBottom: insets.bottom + 4,
          },
          tabBarItemStyle: { paddingVertical: 3 },
          tabBarActiveTintColor: "#60a5fa",
          tabBarInactiveTintColor: "#9ca3af",
          tabBarHideOnKeyboard: true,
        }}
      >
        {MAIN.map((t) => (
          <Tabs.Screen
            key={t.name}
            name={t.name}
            options={{
              title: t.title,
              href: features[t.name] ? undefined : null,
              tabBarIcon: icon(t.icon),
              tabBarLabel: label(t.title),
            }}
          />
        ))}
        <Tabs.Screen
          name="more"
          options={{
            title: "Ще", tabBarIcon: icon("☰"), tabBarLabel: label("Ще"),
            // нова версія застосунку на домашньому сервері — крапка на «Ще»
            tabBarBadge: updateAvailable ? "↑" : undefined,
            tabBarBadgeStyle: { backgroundColor: "#22c55e", color: "#052e16", fontWeight: "700" },
          }}
        />
      </Tabs>
    </SafeAreaView>
  );
}
