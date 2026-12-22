import { useMemo, useState } from "react";
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  Switch, TextInput, Alert,
} from "react-native";
import { router } from "expo-router";
import { ScreenHeader, SectionTitle, Button, ListRow } from "../../../src/components/ui";
import { colors, space, radius, TOUCH } from "../../../src/theme";
import { useAuthStore } from "../../../src/store/useAuthStore";
import { useSettingsStore } from "../../../src/store/useSettingsStore";
import { api } from "../../../src/services/api";
import { fs, FONT_SCALES } from "../../../src/utils/font";

const FEATURES = [
  { key: "tracking", icon: "🗺️", label: "Трекінг", desc: "GPS-трекери · нижня панель" },
  { key: "kanban",   icon: "📋", label: "Канбан",  desc: "Дошка задач · нижня панель" },
  { key: "chat",     icon: "💬", label: "Чат",     desc: "Сімейний чат і AI · нижня панель" },
  { key: "fitness",  icon: "💪", label: "Форма",   desc: "Тренування й показники · нижня панель" },
  { key: "ha",       icon: "🏡", label: "Дім",     desc: "Home Assistant · «Ще», лише вдома" },
  { key: "photos",   icon: "🖼️", label: "Фото",    desc: "Immich · «Ще», лише вдома" },
  { key: "files",    icon: "📁", label: "Файли",   desc: "Filebrowser · «Ще», лише вдома" },
  { key: "knowledge", icon: "📚", label: "Знання", desc: "База знань і «Марс» · «Ще», лише вдома" },
  { key: "job",      icon: "💼", label: "Робота",  desc: "Заявки й резюме · «Ще», лише власнику" },
];

function makeStyles(scale) {
  return StyleSheet.create({
    container:    { flex: 1, backgroundColor: colors.bg },
    hint:         { color: colors.textMuted, fontSize: fs(12, scale) },
    input:        { backgroundColor: colors.surface, color: colors.text, borderRadius: radius.sm + 2, paddingHorizontal: space.md, minHeight: TOUCH, fontSize: fs(15, scale), borderWidth: 1, borderColor: colors.border },
    urlRow:       { flexDirection: "row", gap: space.sm, alignItems: "stretch" },
    // Згруповані рядки в одній картці (як у системних налаштуваннях) — менше рамок і шуму
    group:        { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, overflow: "hidden" },
    groupRow:     { flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md, minHeight: 56 },
    groupDivider: { borderTopWidth: 1, borderTopColor: colors.border },
    rowIcon:      { fontSize: fs(18, Math.min(scale, 1.5)), width: fs(24, Math.min(scale, 1.5)), textAlign: "center" },
    featureLabel: { color: colors.text, fontSize: fs(15, scale), fontWeight: "500" },
    featureDesc:  { color: colors.textMuted, fontSize: fs(12, scale), marginTop: 2 },
    chevron:      { color: colors.textFaint, fontSize: fs(20, scale) },
    passMsg:      { fontSize: fs(13, scale) },
    segment:      { flexDirection: "row", backgroundColor: colors.surface, borderRadius: radius.md, padding: 4, gap: 4, borderWidth: 1, borderColor: colors.border },
    segBtn:       { flex: 1, minHeight: 40, borderRadius: radius.sm, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
    segBtnActive: { backgroundColor: colors.primaryStrong },
    segText:      { color: colors.textMuted, fontSize: fs(14, scale) },
    segTextActive:{ color: "#fff", fontWeight: "700" },
  });
}

export default function SettingsScreen() {
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const { localUrl, features, localOnline, phoneTracking, fontScale,
          setLocalUrl, toggleFeature, setPhoneTracking, checkLocalServer, setFontScale } = useSettingsStore();
  const [urlInput, setUrlInput] = useState(localUrl);

  const [curPass,  setCurPass]  = useState("");
  const [newPass,  setNewPass]  = useState("");
  const [confPass, setConfPass] = useState("");
  const [passMsg,  setPassMsg]  = useState(null);
  const [passSaving, setPassSaving] = useState(false);
  const [passOpen, setPassOpen] = useState(false);

  const s = useMemo(() => makeStyles(fontScale), [fontScale]);

  async function handleChangePassword() {
    if (!curPass || !newPass || !confPass) {
      setPassMsg({ ok: false, text: "Заповніть всі поля" }); return;
    }
    if (newPass !== confPass) {
      setPassMsg({ ok: false, text: "Паролі не збігаються" }); return;
    }
    if (newPass.length < 6) {
      setPassMsg({ ok: false, text: "Мінімум 6 символів" }); return;
    }
    setPassSaving(true);
    setPassMsg(null);
    try {
      await api.changePassword(curPass, newPass);
      setPassMsg({ ok: true, text: "Пароль змінено ✓" });
      setCurPass(""); setNewPass(""); setConfPass("");
    } catch (err) {
      setPassMsg({ ok: false, text: err.message });
    } finally {
      setPassSaving(false);
    }
  }

  async function handlePhoneTracking(val) {
    try {
      await setPhoneTracking(val);
    } catch (err) {
      Alert.alert("Помилка", err.message || "Не вдалося увімкнути трекінг");
    }
  }

  async function handleLogout() {
    Alert.alert("Вийти", "Ви впевнені?", [
      { text: "Скасувати", style: "cancel" },
      {
        text: "Вийти",
        style: "destructive",
        onPress: async () => {
          await logout();
          router.replace("/(auth)/login");
        },
      },
    ]);
  }

  function saveUrl() {
    const url = urlInput.trim().replace(/\/$/, "");
    setLocalUrl(url);
    setUrlInput(url);
    setTimeout(() => checkLocalServer(), 300);
  }

  const serverStatus = localOnline === null ? { c: colors.textFaint, t: "Перевірка…" }
    : localOnline ? { c: colors.success, t: "Сервер доступний" } : { c: colors.danger, t: "Сервер недоступний" };

  return (
    <View style={s.container}>
      <ScreenHeader title="Налаштування" back />

      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: space.xl }} keyboardShouldPersistTaps="handled">
        {/* Розмір шрифту — сегментований перемикач в один рядок */}
        <SectionTitle style={{ marginTop: 0 }}>Розмір шрифту</SectionTitle>
        <View style={s.segment}>
          {FONT_SCALES.map((f) => {
            const active = fontScale === f.value;
            return (
              <TouchableOpacity key={f.value} style={[s.segBtn, active && s.segBtnActive]} onPress={() => setFontScale(f.value)}
                accessibilityRole="button" accessibilityState={{ selected: active }}>
                <Text style={[s.segText, active && s.segTextActive]} numberOfLines={1} adjustsFontSizeToFit>{f.short}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Розділи */}
        <SectionTitle>Розділи</SectionTitle>
        <View style={s.group}>
          {FEATURES.map((f, i) => (
            <View key={f.key} style={[s.groupRow, i > 0 && s.groupDivider]}>
              <Text style={s.rowIcon}>{f.icon}</Text>
              <View style={{ flex: 1 }}>
                <Text style={s.featureLabel}>{f.label}</Text>
                <Text style={s.featureDesc}>{f.desc}</Text>
              </View>
              <Switch
                value={!!features[f.key]}
                onValueChange={() => toggleFeature(f.key)}
                trackColor={{ false: "#4b5563", true: colors.primaryStrong }}
                thumbColor="#fff"
              />
            </View>
          ))}
        </View>

        {/* Домашній сервер */}
        <SectionTitle>Домашній сервер</SectionTitle>
        <View style={s.urlRow}>
          <TextInput
            style={[s.input, { flex: 1 }]}
            value={urlInput}
            onChangeText={setUrlInput}
            placeholder="http://192.168.1.34"
            placeholderTextColor={colors.textFaint}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            onSubmitEditing={saveUrl}
          />
          <Button title="Зберегти" onPress={saveUrl} disabled={urlInput.trim().replace(/\/$/, "") === localUrl} />
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: serverStatus.c }} />
          <Text style={s.hint}>{serverStatus.t} · {localUrl}</Text>
        </View>

        {/* GPS трекінг телефону */}
        <SectionTitle>Геолокація телефону</SectionTitle>
        <View style={s.group}>
          <View style={s.groupRow}>
            <Text style={s.rowIcon}>📍</Text>
            <View style={{ flex: 1 }}>
              <Text style={s.featureLabel}>Фоновий трекінг</Text>
              <Text style={s.featureDesc}>
                {phoneTracking ? "Увімкнено — телефон видно на карті як 📱" : "Координати раз на хвилину на карту «Трекінгу»"}
              </Text>
            </View>
            <Switch
              value={phoneTracking}
              onValueChange={handlePhoneTracking}
              trackColor={{ false: "#4b5563", true: colors.primaryStrong }}
              thumbColor="#fff"
            />
          </View>
        </View>

        {/* Акаунт */}
        <SectionTitle>Акаунт</SectionTitle>
        <View style={s.group}>
          <View style={s.groupRow}>
            <Text style={s.rowIcon}>👤</Text>
            <View style={{ flex: 1 }}>
              <Text style={s.featureDesc}>Ви увійшли як</Text>
              <Text style={s.featureLabel} numberOfLines={1}>{user?.email || "—"}</Text>
            </View>
          </View>
          <TouchableOpacity style={[s.groupRow, s.groupDivider]} onPress={() => { setPassOpen((v) => !v); setPassMsg(null); }}>
            <Text style={s.rowIcon}>🔑</Text>
            <Text style={[s.featureLabel, { flex: 1 }]}>Змінити пароль</Text>
            <Text style={s.chevron}>{passOpen ? "⌃" : "›"}</Text>
          </TouchableOpacity>
          {passOpen && (
            <View style={[s.groupDivider, { padding: space.lg, gap: space.sm }]}>
              <TextInput style={s.input} value={curPass} onChangeText={setCurPass}
                placeholder="Поточний пароль" placeholderTextColor={colors.textFaint} secureTextEntry autoComplete="current-password" />
              <TextInput style={s.input} value={newPass} onChangeText={setNewPass}
                placeholder="Новий пароль (мін. 6 символів)" placeholderTextColor={colors.textFaint} secureTextEntry autoComplete="new-password" />
              <TextInput style={s.input} value={confPass} onChangeText={setConfPass}
                placeholder="Повторіть новий пароль" placeholderTextColor={colors.textFaint} secureTextEntry autoComplete="new-password" />
              {passMsg && (
                <Text style={[s.passMsg, { color: passMsg.ok ? colors.success : colors.danger }]}>{passMsg.text}</Text>
              )}
              <Button title="Зберегти пароль" onPress={handleChangePassword} loading={passSaving} />
            </View>
          )}
        </View>
        <Button title="Вийти з акаунту" variant="danger" onPress={handleLogout} />

        {/* Діагностика — журнал не на видноті, але під рукою */}
        <SectionTitle>Додатково</SectionTitle>
        <ListRow icon="🩺" title="Діагностика" desc="Журнал помилок для розбору проблем"
          onPress={() => router.push("/(tabs)/more/diagnostics")} />
      </ScrollView>
    </View>
  );
}
