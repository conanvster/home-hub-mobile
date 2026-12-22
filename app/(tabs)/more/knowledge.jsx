// 📚 Знання — база знань домашнього хабу (лише вдома, через локальний сервер /api/kb/*):
// питання до «Марса», пошук за заголовком і змістом, перегляд за теками. Запис — екран kb-doc.
import { useEffect, useMemo, useRef, useState } from "react";
import {
  View, Text, TextInput, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, RefreshControl,
} from "react-native";
import { router } from "expo-router";
import { ScreenHeader, Card, Button, SectionTitle, Banner } from "../../../src/components/ui";
import { useSettingsStore } from "../../../src/store/useSettingsStore";
import { useKbStore } from "../../../src/store/useKbStore";
import { api } from "../../../src/services/api";
import { colors, space, radius, TOUCH } from "../../../src/theme";
import { fs } from "../../../src/utils/font";
import { folderName, folderOf } from "../../../src/utils/kb";

const SOURCE = {
  mars: { tone: "ok", text: "Відповів «Марс» на домашньому ПК" },
  kb: { tone: "warn", text: "ПК вимкнений — відповідь знайдено в базі без моделі" },
  timeout: { tone: "err", text: "«Марс» не встиг відповісти" },
  error: { tone: "err", text: "Помилка" },
};

function makeStyles(k) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.bg },
    body: { padding: space.lg, gap: space.md, paddingBottom: space.xl * 2 },
    input: {
      backgroundColor: colors.bg, color: colors.text, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border,
      paddingHorizontal: space.md, paddingVertical: space.sm, minHeight: TOUCH, fontSize: fs(15, k),
    },
    row: { flexDirection: "row", gap: space.sm, alignItems: "center" },
    muted: { color: colors.textMuted, fontSize: fs(13, k) },
    faint: { color: colors.textFaint, fontSize: fs(12, k) },
    answer: { color: colors.text, fontSize: fs(15, k), lineHeight: fs(22, k) },
    link: { color: colors.primary, fontSize: fs(14, k), fontWeight: "600" },
    err: { color: colors.danger, fontSize: fs(13, k) },
    folder: {
      flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: TOUCH,
      paddingHorizontal: space.md, backgroundColor: colors.surface, borderRadius: radius.sm,
      borderWidth: 1, borderColor: colors.border,
    },
    folderText: { color: colors.text, fontSize: fs(15, k), fontWeight: "600", flex: 1 },
    count: { color: colors.textMuted, fontSize: fs(12, k) },
    item: { minHeight: TOUCH - 4, justifyContent: "center", paddingLeft: space.xl, paddingRight: space.md, paddingVertical: 6 },
    itemText: { color: "#d1d5db", fontSize: fs(14, k) },
    hit: { backgroundColor: colors.surface, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, padding: space.md, gap: 2 },
    hitTitle: { color: colors.text, fontSize: fs(15, k), fontWeight: "600" },
    clear: { minWidth: TOUCH, minHeight: TOUCH, alignItems: "center", justifyContent: "center" },
  });
}

// ── Питання до бази ──
function Ask({ s, k }) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState(null);
  const [asking, setAsking] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const ctrl = useRef(null);

  useEffect(() => {
    if (!asking) return undefined;
    setSeconds(0);
    const t = setInterval(() => setSeconds((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [asking]);
  useEffect(() => () => ctrl.current?.abort(), []);

  async function ask() {
    const q = question.trim();
    if (!q || asking) return;
    const c = new AbortController();
    ctrl.current = c;
    setAsking(true);
    setAnswer(null);
    try {
      setAnswer(await api.kbAsk(q, c.signal));
    } catch (e) {
      if (c.signal.aborted) setAnswer({ answer: "Питання скасовано.", source: "cancelled" });
      else setAnswer({ answer: e.message || "Не вдалося отримати відповідь", source: "error" });
    } finally {
      if (ctrl.current === c) ctrl.current = null;
      setAsking(false);
    }
  }

  const src = answer && (SOURCE[answer.source] || { tone: "muted", text: answer.source === "cancelled" ? "" : answer.source });
  const toneColor = { ok: colors.success, warn: colors.warning, err: colors.danger }[src?.tone] || colors.textMuted;

  return (
    <Card>
      <Text style={{ color: colors.text, fontSize: fs(16, k), fontWeight: "700" }}>Запитати базу</Text>
      <TextInput
        style={[s.input, { minHeight: TOUCH + 12, textAlignVertical: "top" }]}
        value={question}
        onChangeText={setQuestion}
        placeholder="Що я вже знаю чи робив… (напр. «яка модель інвертора»)"
        placeholderTextColor={colors.textFaint}
        multiline
        editable={!asking}
        returnKeyType="send"
        blurOnSubmit
        onSubmitEditing={ask}
      />
      {asking ? (
        <View style={[s.row, { justifyContent: "space-between" }]}>
          <View style={[s.row, { flex: 1 }]}>
            <ActivityIndicator color={colors.primary} />
            <Text style={s.muted}>«Марс» думає… {seconds} с</Text>
          </View>
          <Button title="Скасувати" variant="secondary" small onPress={() => ctrl.current?.abort()} />
        </View>
      ) : (
        <Button title="Запитати" onPress={ask} disabled={!question.trim()} />
      )}
      {asking && seconds >= 10 && (
        <Text style={s.faint}>Модель на ПК може відповідати до 100 секунд.</Text>
      )}
      {answer && (
        <View style={{ gap: space.sm, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: space.sm }}>
          <Text selectable style={[s.answer, answer.source === "error" && { color: colors.danger }]}>{answer.answer}</Text>
          {src?.text ? <Text style={{ color: toneColor, fontSize: fs(12, k) }}>● {src.text}</Text> : null}
          {answer.pc_online === false && answer.source !== "error" && (
            <Text style={s.faint}>Увімкніть домашній ПК, щоб відповідала модель, а не простий пошук.</Text>
          )}
          {answer.path ? (
            <TouchableOpacity onPress={() => router.push({ pathname: "/(tabs)/more/kb-doc", params: { path: answer.path } })}
              style={{ minHeight: TOUCH - 8, justifyContent: "center" }}>
              <Text style={s.link}>Відкрити запис ›</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      )}
    </Card>
  );
}

export default function KnowledgeScreen() {
  const k = useSettingsStore((x) => x.fontScale);
  const localOnline = useSettingsStore((x) => x.localOnline);
  const s = useMemo(() => makeStyles(k), [k]);
  const { entries, error, loading, load } = useKbStore();
  const [filter, setFilter] = useState("");
  const [open, setOpen] = useState({});
  const [found, setFound] = useState(null); // null | [] | { error }
  const [searching, setSearching] = useState(false);

  useEffect(() => { load(); }, []);

  const folders = useMemo(() => {
    const f = filter.trim().toLowerCase();
    const groups = {};
    for (const e of entries || []) {
      if (f && !`${e.title || ""} ${e.path}`.toLowerCase().includes(f)) continue;
      (groups[e.folder ?? folderOf(e.path)] ||= []).push(e);
    }
    return Object.entries(groups).sort(([a], [b]) => folderName(a).localeCompare(folderName(b), "uk"));
  }, [entries, filter]);

  async function search() {
    const q = filter.trim();
    if (!q) return setFound(null);
    setSearching(true);
    try {
      setFound((await api.kbSearch(q)).results || []);
    } catch (e) {
      setFound({ error: e.message });
    } finally {
      setSearching(false);
    }
  }

  const openDoc = (path) => router.push({ pathname: "/(tabs)/more/kb-doc", params: { path } });
  const expanded = (f) => open[f] ?? Boolean(filter.trim());

  return (
    <View style={s.container}>
      <ScreenHeader title="📚 Знання" back />
      <ScrollView
        contentContainerStyle={s.body}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={loading && !!entries} onRefresh={() => load(true)} tintColor={colors.primary} colors={[colors.primary]} />}
      >
        {localOnline === false && (
          <Banner tone="warning" text="Домашній сервер недоступний — база знань працює лише вдома." />
        )}

        <Ask s={s} k={k} />

        <SectionTitle>Записи</SectionTitle>
        <View style={s.row}>
          <TextInput
            style={[s.input, { flex: 1 }]}
            value={filter}
            onChangeText={(t) => { setFilter(t); if (!t) setFound(null); }}
            placeholder="Фільтр за назвою"
            placeholderTextColor={colors.textFaint}
            returnKeyType="search"
            onSubmitEditing={search}
          />
          {filter ? (
            <TouchableOpacity style={s.clear} onPress={() => { setFilter(""); setFound(null); }} accessibilityLabel="Очистити">
              <Text style={{ color: colors.textMuted, fontSize: fs(18, k) }}>✕</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        {filter.trim() ? (
          <Button title="🔍 Шукати за змістом" variant="secondary" small loading={searching} onPress={search} />
        ) : null}

        {found && (
          <View style={{ gap: space.sm }}>
            <Text style={s.muted}>Знайдено за змістом</Text>
            {found.error ? <Text style={s.err}>{found.error}</Text>
              : found.length === 0 ? <Text style={s.faint}>Нічого не знайдено — спробуйте інші слова.</Text>
              : found.map((h) => (
                <TouchableOpacity key={h.path} style={s.hit} onPress={() => openDoc(h.path)}>
                  <Text style={s.hitTitle} numberOfLines={2}>{h.title || h.path.split("/").pop()}</Text>
                  <Text style={s.faint} numberOfLines={1}>{folderName(folderOf(h.path))}</Text>
                  {(h.snip || h.passage) ? (
                    <Text style={s.muted} numberOfLines={3}>{String(h.snip || h.passage).replace(/\s+/g, " ")}</Text>
                  ) : null}
                </TouchableOpacity>
              ))}
          </View>
        )}

        {error && !entries && <Text style={s.err}>База знань недоступна: {error}</Text>}
        {!entries && !error && <ActivityIndicator color={colors.primary} style={{ marginTop: space.lg }} />}

        {folders.map(([f, list]) => (
          <View key={f || "_root"}>
            <TouchableOpacity style={s.folder} onPress={() => setOpen({ ...open, [f]: !expanded(f) })}>
              <Text style={s.folderText} numberOfLines={1}>{expanded(f) ? "▾" : "▸"}  {folderName(f)}</Text>
              <Text style={s.count}>{list.length}</Text>
            </TouchableOpacity>
            {expanded(f) && list.map((e) => (
              <TouchableOpacity key={e.path} style={s.item} onPress={() => openDoc(e.path)}>
                <Text style={s.itemText} numberOfLines={2}>{e.title || e.path.split("/").pop()}</Text>
              </TouchableOpacity>
            ))}
          </View>
        ))}

        {entries && entries.length > 0 && folders.length === 0 && (
          <Text style={s.faint}>За назвою нічого — натисніть «Шукати за змістом».</Text>
        )}
        {entries && <Text style={s.faint}>{entries.length} записів у базі.</Text>}
      </ScrollView>
    </View>
  );
}
