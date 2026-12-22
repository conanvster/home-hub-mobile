// Заголовок підекрану розділу «Ще»: «‹» повертає до сітки сервісів.
import { View, Text, TouchableOpacity } from "react-native";
import { router } from "expo-router";

export default function BackTitle({ title, style }) {
  const back = () => (router.canGoBack() ? router.back() : router.navigate("/(tabs)/more"));
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 }}>
      <TouchableOpacity onPress={back} hitSlop={12} accessibilityLabel="Назад">
        <Text style={[style, { color: "#3b82f6", paddingRight: 4 }]}>‹</Text>
      </TouchableOpacity>
      <Text style={style} numberOfLines={1}>{title}</Text>
    </View>
  );
}
