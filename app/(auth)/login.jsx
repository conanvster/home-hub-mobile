import { useState } from "react";
import {
  View, Text, TextInput, TouchableOpacity,
  StyleSheet, KeyboardAvoidingView, Platform, ActivityIndicator, ScrollView,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { api } from "../../src/services/api";
import { useAuthStore } from "../../src/store/useAuthStore";
import { colors, radius, space, TOUCH } from "../../src/theme";

export default function LoginScreen() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const login = useAuthStore((s) => s.login);
  // «Сесія закінчилась — увійдіть знову» після автоматичного виходу
  const notice = useAuthStore((s) => s.notice);

  async function handleLogin() {
    if (!email || !password) {
      setError("Введіть email і пароль");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await api.login(email.trim(), password);
      await login(data.token, data.user);
      router.replace("/(tabs)/tracking");
    } catch (err) {
      setError(err.network ? "Немає зв'язку з сервером. Перевірте інтернет." : err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <SafeAreaView style={s.container}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
          <View style={s.card}>
            <Text style={s.logo}>🏠</Text>
            <Text style={s.title}>Home Hub</Text>
            <Text style={s.subtitle}>Увійдіть у свій акаунт</Text>

            {notice && !error && <Text style={s.notice}>{notice}</Text>}
            {error && <Text style={s.error}>{error}</Text>}

            <TextInput
              style={s.input}
              placeholder="Email"
              placeholderTextColor={colors.textFaint}
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              keyboardType="email-address"
              returnKeyType="next"
            />
            <TextInput
              style={s.input}
              placeholder="Пароль"
              placeholderTextColor={colors.textFaint}
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoComplete="current-password"
              returnKeyType="go"
              onSubmitEditing={handleLogin}
            />

            <TouchableOpacity style={s.btn} onPress={handleLogin} disabled={loading} accessibilityRole="button">
              {loading
                ? <ActivityIndicator color="#fff" />
                : <Text style={s.btnText}>Увійти</Text>
              }
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  scroll: { flexGrow: 1, justifyContent: "center", padding: space.xl },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.xl },
  logo: { fontSize: 48, textAlign: "center", marginBottom: space.sm },
  title: { fontSize: 24, fontWeight: "700", color: colors.text, textAlign: "center" },
  subtitle: { fontSize: 15, color: colors.textMuted, textAlign: "center", marginBottom: space.xl, marginTop: 4 },
  notice: { backgroundColor: "#172554", color: "#bfdbfe", padding: space.md, borderRadius: radius.sm, marginBottom: space.lg, fontSize: 14, borderWidth: 1, borderColor: "#1e40af" },
  error: { backgroundColor: "#7f1d1d", color: "#fecaca", padding: space.md, borderRadius: radius.sm, marginBottom: space.lg, fontSize: 14 },
  input: {
    backgroundColor: "#374151", color: colors.text, borderRadius: radius.sm + 2, paddingHorizontal: 14,
    minHeight: 52, fontSize: 16, marginBottom: space.md, borderWidth: 1, borderColor: "#4b5563",
  },
  btn: { backgroundColor: colors.primary, borderRadius: radius.sm + 2, minHeight: 52, alignItems: "center", justifyContent: "center", marginTop: 4 },
  btnText: { color: "#fff", fontWeight: "600", fontSize: 16 },
});
