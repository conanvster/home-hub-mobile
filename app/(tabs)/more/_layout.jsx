import { Stack } from "expo-router";

// «Ще»: сітка сервісів (index) і підекрани зі своїми заголовками «‹ Назва».
export default function MoreLayout() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: "#111827" }, animation: "slide_from_right" }} />;
}
