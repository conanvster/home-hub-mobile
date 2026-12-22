// Запис бази знань: повний текст (GET /api/kb/get?path=…) простим рендером Markdown.
// PDF із теки rezume/ — кнопка «Відкрити PDF» (системний переглядач, лише власник).
import { useEffect, useMemo, useState } from "react";
import { View, Text, StyleSheet, ScrollView, ActivityIndicator } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { ScreenHeader, Button, Banner } from "../../../src/components/ui";
import Markdown from "../../../src/components/Markdown";
import { useSettingsStore } from "../../../src/store/useSettingsStore";
import { api } from "../../../src/services/api";
import { openResume } from "../../../src/services/kbResume";
import { folderName, folderOf } from "../../../src/utils/kb";
import { colors, space } from "../../../src/theme";
import { fs } from "../../../src/utils/font";

export default function KbDocScreen() {
  const { path } = useLocalSearchParams();
  const k = useSettingsStore((x) => x.fontScale);
  const [doc, setDoc] = useState(null);
  const [error, setError] = useState(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfError, setPdfError] = useState(null);
  const s = useMemo(() => StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.bg },
    body: { padding: space.lg, gap: space.md, paddingBottom: space.xl * 2 },
    crumbs: { color: colors.textFaint, fontSize: fs(12, k) },
    title: { color: colors.text, fontSize: fs(22, k), fontWeight: "700" },
    err: { color: colors.danger, fontSize: fs(14, k) },
  }), [k]);

  const p = String(path || "");
  const isPdf = /^rezume\/.+\.pdf$/i.test(p);

  useEffect(() => {
    if (!p) return;
    let alive = true;
    setDoc(null);
    setError(null);
    api.kbGet(p)
      .then((d) => alive && setDoc(d))
      .catch((e) => alive && setError(e.message));
    return () => { alive = false; };
  }, [p]);

  async function pdf() {
    setPdfBusy(true);
    setPdfError(null);
    try {
      await openResume(p);
    } catch (e) {
      setPdfError(e.message);
    } finally {
      setPdfBusy(false);
    }
  }

  const name = p.split("/").pop();
  return (
    <View style={s.container}>
      <ScreenHeader title={doc?.title || name || "Запис"} back />
      <ScrollView contentContainerStyle={s.body}>
        <Text style={s.crumbs}>{folderName(folderOf(p))} · {name}</Text>
        {doc?.title ? <Text style={s.title} selectable>{doc.title}</Text> : null}
        {isPdf && (
          <>
            <Button title="📄 Відкрити PDF" onPress={pdf} loading={pdfBusy} />
            {pdfError ? <Banner tone="danger" text={pdfError} /> : null}
          </>
        )}
        {error ? <Text style={s.err}>Не вдалося відкрити запис: {error}</Text>
          : !doc ? <ActivityIndicator color={colors.primary} style={{ marginTop: space.xl }} />
          : doc.text ? <Markdown text={doc.text} />
          : <Text style={s.crumbs}>У записі немає тексту.</Text>}
      </ScrollView>
    </View>
  );
}
