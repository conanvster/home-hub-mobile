// «Ще» → «Про застосунок»: поточна версія й оновлення з домашнього сервера.
import { useEffect, useState } from "react";
import { View, Text, ScrollView, Alert } from "react-native";
import { ScreenHeader, Card, Button, Banner, SectionTitle } from "../../../src/components/ui";
import { useSettingsStore } from "../../../src/store/useSettingsStore";
import {
  useUpdateStore, installedVersion, downloadUrlOf, formatSize, hostOf,
} from "../../../src/store/useUpdateStore";
import {
  downloadApk, openInstaller, openUnknownSourcesSettings, openInBrowser,
} from "../../../src/services/appUpdate";
import { colors, space } from "../../../src/theme";
import { fs } from "../../../src/utils/font";

function Row({ label, value, k }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space.md }}>
      <Text style={{ color: colors.textMuted, fontSize: fs(14, k) }}>{label}</Text>
      <Text style={{ color: colors.text, fontSize: fs(14, k), fontWeight: "600", flexShrink: 1, textAlign: "right" }}>{value}</Text>
    </View>
  );
}

function formatDate(iso) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("uk-UA", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  } catch {
    return String(iso);
  }
}

export default function AboutScreen() {
  const k = useSettingsStore((s) => s.fontScale);
  const localUrl = useSettingsStore((s) => s.localUrl);
  const localOnline = useSettingsStore((s) => s.localOnline);
  const { latest, available, checking, error, check } = useUpdateStore();

  // stage: idle | downloading | installing
  const [stage, setStage] = useState("idle");
  const [progress, setProgress] = useState(0);
  const [fileUri, setFileUri] = useState(null);
  const [verified, setVerified] = useState(null);
  const [dlError, setDlError] = useState(null);

  useEffect(() => { check(); }, []);

  const host = hostOf(localUrl);
  const url = latest ? downloadUrlOf(latest) : null;
  const sameOrOlder = latest && !available;

  async function install() {
    if (!latest) return;
    setDlError(null);
    if (!url) {
      setDlError("Адреса файлу оновлення не на домашньому сервері — завантаження скасовано.");
      return;
    }
    try {
      let uri = fileUri;
      if (!uri) {
        setStage("downloading");
        setProgress(0);
        const r = await downloadApk(url, latest, setProgress);
        uri = r.uri;
        setFileUri(uri);
        setVerified(r.verified);
      }
      setStage("installing");
      await openInstaller(uri);
    } catch (e) {
      setDlError(e.message || String(e));
    } finally {
      setStage("idle");
    }
  }

  function browser() {
    if (!url) return;
    openInBrowser(url).catch(() => Alert.alert("Не вдалося відкрити браузер", url));
  }

  const statusBanner = (() => {
    if (checking && !latest) return { tone: "info", text: "Перевіряю наявність оновлень…" };
    if (error && !latest) return { tone: "warning", text: error };
    if (!latest && !checking) return { tone: "info", text: `На домашньому сервері (${host}) ще немає завантаженої версії` };
    if (available) return { tone: "success", text: `Доступна версія ${latest.versionName}` };
    if (sameOrOlder) return { tone: "info", text: "У вас найновіша версія ✓" };
    return null;
  })();

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHeader title="Про застосунок" back />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: space.xl }}>
        {statusBanner && <Banner tone={statusBanner.tone} text={statusBanner.text} />}

        <Card>
          <Row k={k} label="Встановлено" value={`${installedVersion.name} (збірка ${installedVersion.code})`} />
          {latest && <Row k={k} label="На сервері" value={`${latest.versionName} (збірка ${latest.versionCode})`} />}
          {latest && <Row k={k} label="Розмір" value={formatSize(latest.size)} />}
          {latest && <Row k={k} label="Завантажено" value={formatDate(latest.uploadedAt)} />}
        </Card>

        {latest?.notes ? (
          <>
            <SectionTitle>Що нового</SectionTitle>
            <Card><Text style={{ color: colors.text, fontSize: fs(14, k), lineHeight: fs(21, k) }}>{latest.notes}</Text></Card>
          </>
        ) : null}

        {latest && (
          <View style={{ gap: space.sm }}>
            {stage === "downloading" && (
              <View style={{ gap: space.xs }}>
                <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.surfaceAlt, overflow: "hidden" }}>
                  <View style={{ width: `${Math.round(progress * 100)}%`, height: 8, backgroundColor: colors.primary }} />
                </View>
                <Text style={{ color: colors.textMuted, fontSize: fs(12, k) }}>
                  Завантаження… {Math.round(progress * 100)}%{latest.size ? ` з ${formatSize(latest.size)}` : ""}
                </Text>
              </View>
            )}
            <Button
              title={fileUri ? "Встановити" : available ? "Завантажити й встановити" : "Перевстановити цю версію"}
              variant={available || fileUri ? "primary" : "secondary"}
              loading={stage !== "idle"}
              onPress={install}
            />
            {verified && (
              <Text style={{ color: colors.textFaint, fontSize: fs(12, k) }}>
                {verified === "sha256" ? "Файл перевірено (контрольна сума SHA-256 збігається)." : "Перевірено розмір файлу (великий файл — без SHA-256, щоб не перевантажувати пам'ять)."}
              </Text>
            )}
            {dlError && <Banner tone="danger" text={dlError} />}
          </View>
        )}

        <SectionTitle>Якщо встановлення не почалося</SectionTitle>
        <Card>
          <Text style={{ color: colors.textMuted, fontSize: fs(13, k), lineHeight: fs(20, k) }}>
            Android може попросити дозволу «Установка невідомих застосунків» для Home Hub. Натисніть «Налаштування» у вікні, що з'явиться, увімкніть «Дозволити з цього джерела» і поверніться назад — встановлення продовжиться. Дані й вхід зберігаються.
          </Text>
          <View style={{ flexDirection: "row", gap: space.sm, flexWrap: "wrap" }}>
            <Button small variant="secondary" title="Відкрити дозвіл" onPress={() => openUnknownSourcesSettings()} />
            {url && <Button small variant="secondary" title="Завантажити в браузері" onPress={browser} />}
          </View>
        </Card>

        <Button
          variant="ghost"
          title={checking ? "Перевіряю…" : "Перевірити ще раз"}
          disabled={checking}
          onPress={async () => {
            if (localOnline === false) await useSettingsStore.getState().checkLocalServer();
            check();
          }}
        />
      </ScrollView>
    </View>
  );
}
