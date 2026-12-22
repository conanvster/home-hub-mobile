// 💼 Робота — мобільна версія сторінки «Робота» сайту: план пошуку, заявки, скіли, напрями, резюме.
// Джерело — файли rezume/*.md у базі знань (лише власник бази знань, лише вдома); екран їх тільки показує.
import { useEffect, useMemo, useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, RefreshControl } from "react-native";
import { ScreenHeader, Card, Button, Banner } from "../../../src/components/ui";
import Markdown, { inline } from "../../../src/components/Markdown";
import { useSettingsStore } from "../../../src/store/useSettingsStore";
import { useKbStore } from "../../../src/store/useKbStore";
import { api } from "../../../src/services/api";
import { openResume } from "../../../src/services/kbResume";
import { colors, space, radius, TOUCH } from "../../../src/theme";
import { fs } from "../../../src/utils/font";

const TABS = [
  { key: "plan",   label: "План",    path: "rezume/план-пошуку.md" },
  { key: "apps",   label: "Заявки",  path: "rezume/заявки.md" },
  { key: "skills", label: "Скіли",   path: "rezume/скіли.md" },
  { key: "paths",  label: "Напрями", path: "rezume/напрями.md" },
  { key: "cv",     label: "Резюме" },
];

// [фон, текст] — ті самі відтінки, що на сайті
const STATE_COLOR = {
  "Подано": ["#1e3a8a", "#bfdbfe"], "Відповіли": ["#78350f", "#fde68a"],
  "Співбесіда": ["#581c87", "#e9d5ff"], "Офер": ["#064e3b", "#a7f3d0"],
  "Відмова": ["#7f1d1d", "#fecaca"], "Тиша": ["#374151", "#d1d5db"],
};
const LEVEL_COLOR = {
  "Комерційно": ["#064e3b", "#a7f3d0"], "Власні проєкти": ["#1e3a8a", "#bfdbfe"],
  "Знаю": ["#164e63", "#a5f3fc"], "Вчу": ["#78350f", "#fde68a"], "Немає": ["#374151", "#d1d5db"],
  "Уточнити": ["#7f1d1d", "#fecaca"], "Є": ["#064e3b", "#a7f3d0"],
};
const CLOSED = ["Відмова", "Тиша", "Офер"];

const CV_GROUP = [
  [/rozrobnyk\//, "Full-Stack розробник (нові)"],
  [/konstruktor\//, "Інженер-конструктор"], [/qa-hardware\//, "QA Hardware / Firmware"],
  [/telekom\//, "Інженер електрозв'язку"], [/ai-avtomatyzatsiia\//, "AI та автоматизація бізнесу"],
  [/^rezume\/[^/]+$/, "Full-Stack розробник (старі)"],
];

// Розбирає файл на розділи «## …»; таблицю розділу — у рядки { колонка: значення }.
function parseSections(text) {
  const body = text.replace(/^---\n[\s\S]*?\n---\n/, "");
  const [intro, ...parts] = body.split(/^## /m);
  return {
    intro: intro.replace(/^\s*# .*\n/, "").trim(),
    sections: parts.map((p) => {
      const nl = p.indexOf("\n");
      const title = (nl < 0 ? p : p.slice(0, nl)).trim();
      const rest = nl < 0 ? "" : p.slice(nl + 1).trim();
      const t = rest.split("\n").filter((l) => l.startsWith("|")).map((l) => l.trim().slice(1, -1).split("|").map((c) => c.trim()));
      const cols = t[0] || [];
      return { title, rest, cols, rows: t.slice(2).map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i] ?? ""]))) };
    }),
  };
}

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

function makeStyles(k) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.bg },
    tabs: { flexGrow: 0, borderBottomWidth: 1, borderBottomColor: colors.border },
    tabsInner: { paddingHorizontal: space.md, gap: 2 },
    tab: { minHeight: TOUCH, justifyContent: "center", paddingHorizontal: space.md, borderBottomWidth: 2, borderBottomColor: "transparent" },
    tabOn: { borderBottomColor: colors.primary },
    tabText: { color: colors.textMuted, fontSize: fs(14, k), fontWeight: "600" },
    tabTextOn: { color: colors.text },
    body: { padding: space.lg, gap: space.md, paddingBottom: space.xl * 2 },
    h2: { color: colors.text, fontSize: fs(17, k), fontWeight: "700", marginTop: space.sm },
    muted: { color: colors.textMuted, fontSize: fs(12, k) },
    text: { color: "#e5e7eb", fontSize: fs(14, k), lineHeight: fs(20, k) },
    err: { color: colors.danger, fontSize: fs(14, k) },
    tiles: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
    tile: { width: "48%", flexGrow: 1, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: space.md },
    tileValue: { color: colors.text, fontSize: fs(22, k), fontWeight: "700", marginTop: 2 },
    pills: { gap: space.sm, paddingVertical: 2 },
    pill: { minHeight: 34, justifyContent: "center", paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border },
    pillOn: { backgroundColor: colors.primaryStrong, borderColor: colors.primary },
    pillText: { color: "#d1d5db", fontSize: fs(13, k) },
    badge: { borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2, alignSelf: "flex-start" },
    badgeText: { fontSize: fs(11, k), fontWeight: "600" },
    cardHead: { flexDirection: "row", alignItems: "flex-start", gap: space.sm },
    company: { color: colors.text, fontSize: fs(15, k), fontWeight: "700", flex: 1 },
    num: { color: colors.textFaint, fontSize: fs(12, k), marginTop: 2 },
    questions: { backgroundColor: "#2a1a05", borderColor: "#92400e", borderWidth: 1, borderRadius: radius.md, padding: space.md, gap: space.xs },
    skillRow: { paddingVertical: space.sm, gap: 3, borderTopWidth: 1, borderTopColor: colors.border },
  });
}

const Badge = ({ s, text, map }) => {
  const [bg, fg] = map[text] || ["#374151", "#e5e7eb"];
  return <View style={[s.badge, { backgroundColor: bg }]}><Text style={[s.badgeText, { color: fg }]}>{text}</Text></View>;
};

function Pills({ s, items, value, onChange }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.pills}>
      {items.map(({ key, label }) => (
        <TouchableOpacity key={key} style={[s.pill, value === key && s.pillOn]} onPress={() => onChange(key)}>
          <Text style={[s.pillText, value === key && { color: "#fff" }]}>{label}</Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
}

const Tile = ({ s, label, value, warn }) => (
  <View style={s.tile}>
    <Text style={s.muted} numberOfLines={2}>{label}</Text>
    <Text style={[s.tileValue, warn && { color: colors.warning }]}>{value}</Text>
  </View>
);

// «Уточнити» — питання до власника; завжди вгорі вкладки, щоб їх не пропустити.
function Questions({ s, sections }) {
  const q = sections.find((x) => x.title === "Уточнити");
  if (!q) return null;
  return (
    <View style={s.questions}>
      <Text style={{ color: "#fcd34d", fontWeight: "700" }}>Потрібна ваша відповідь</Text>
      <Markdown text={q.rest} />
    </View>
  );
}

const OtherSections = ({ s, sections, skip }) => sections.filter((x) => !skip.includes(x.title)).map((x) => (
  <View key={x.title} style={{ gap: space.sm }}>
    <Text style={s.h2}>{x.title}</Text>
    <Markdown text={x.rest} />
  </View>
));

function Applications({ s, k, sections }) {
  const [dir, setDir] = useState("Усі");
  const [showClosed, setShowClosed] = useState(false);
  const rows = sections.find((x) => x.title === "Подані")?.rows || [];
  const dirs = ["Усі", ...new Set(rows.map((r) => r["Напрям"]).filter(Boolean))];
  const open = rows.filter((r) => !CLOSED.includes(r["Стан"]));
  const late = (r) => !CLOSED.includes(r["Стан"]) && r["Дія до"] && r["Дія до"] <= today();
  const shown = rows
    .filter((r) => dir === "Усі" || r["Напрям"] === dir)
    .filter((r) => showClosed || !CLOSED.includes(r["Стан"]))
    .sort((a, b) => Number(b["№"]) - Number(a["№"]));
  const closedCount = rows.filter((r) => (dir === "Усі" || r["Напрям"] === dir) && CLOSED.includes(r["Стан"])).length;
  return (
    <>
      <View style={s.tiles}>
        <Tile s={s} label="Подано" value={rows.length} />
        <Tile s={s} label="Ще відкриті" value={open.length} />
        <Tile s={s} label="Відповіли / співбесіда" value={rows.filter((r) => ["Відповіли", "Співбесіда"].includes(r["Стан"])).length} />
        <Tile s={s} label="Нагадати чи закрити" value={rows.filter(late).length} warn={rows.some(late)} />
      </View>
      <Questions s={s} sections={sections} />
      <Pills s={s} items={dirs.map((d) => ({ key: d, label: d }))} value={dir} onChange={setDir} />
      {shown.map((r) => (
        <Card key={r["№"]} style={{ padding: space.md, gap: 4 }}>
          <View style={s.cardHead}>
            <Text style={s.num}>№{r["№"]}</Text>
            <Text style={s.company}>{r["Компанія"]}</Text>
            <Badge s={s} text={r["Стан"]} map={STATE_COLOR} />
          </View>
          <Text style={s.text}>{r["Роль"]}</Text>
          <Text style={s.muted}>{r["Напрям"]} · подано {r["Подано"]}</Text>
          {!CLOSED.includes(r["Стан"]) && (r["Дія до"] || r["Наступний крок"]) ? (
            <Text style={{ color: late(r) ? colors.warning : colors.textMuted, fontSize: fs(12, k) }}>
              {late(r) ? "⏰ " : ""}{r["Дія до"]}: {r["Наступний крок"]}
            </Text>
          ) : null}
          {r["Примітка"] ? <Text style={[s.muted, { color: "#d1d5db" }]}>{inline(r["Примітка"], r["№"], k)}</Text> : null}
        </Card>
      ))}
      {closedCount > 0 && (
        <Button variant="ghost" small title={showClosed ? "Сховати закриті" : `Показати закриті (${closedCount})`}
          onPress={() => setShowClosed(!showClosed)} />
      )}
      <OtherSections s={s} sections={sections} skip={["Подані", "Уточнити"]} />
    </>
  );
}

function Skills({ s, k, sections }) {
  const [level, setLevel] = useState("Усі");
  const groups = sections.filter((x) => x.cols.includes("Рівень"));
  const all = groups.flatMap((g) => g.rows);
  const count = (l) => all.filter((r) => l === "Усі" || r["Рівень"] === l).length;
  const levels = ["Усі", ...Object.keys(LEVEL_COLOR)].filter((l) => count(l) > 0);
  return (
    <>
      <Questions s={s} sections={sections} />
      <Pills s={s} items={levels.map((l) => ({ key: l, label: `${l} · ${count(l)}` }))} value={level} onChange={setLevel} />
      {groups.map((g) => {
        const rows = g.rows.filter((r) => level === "Усі" || r["Рівень"] === level);
        return rows.length > 0 && (
          <Card key={g.title} style={{ paddingVertical: space.sm, gap: 0 }}>
            <Text style={[s.h2, { marginTop: 0, marginBottom: space.xs }]}>{g.title}</Text>
            {rows.map((r) => (
              <View key={r["Скіл"]} style={s.skillRow}>
                <View style={s.cardHead}>
                  <Text style={[s.text, { flex: 1, fontWeight: "600", color: colors.text }]}>{r["Скіл"]}</Text>
                  <Badge s={s} text={r["Рівень"]} map={LEVEL_COLOR} />
                </View>
                {r["Доказ"] ? <Text style={[s.muted, { color: "#d1d5db" }]}>{inline(r["Доказ"], r["Скіл"], k)}</Text> : null}
                {r["Для напрямів"] ? <Text style={s.muted}>→ {r["Для напрямів"]}</Text> : null}
              </View>
            ))}
          </Card>
        );
      })}
    </>
  );
}

function Resumes({ s, entries, onForbidden }) {
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const files = (entries || []).map((e) => e.path).filter((p) => /^rezume\/.*\.pdf$/i.test(p) && !p.includes("cover-letters/"));

  async function open(path) {
    setBusy(path);
    setError(null);
    try {
      await openResume(path);
    } catch (e) {
      if (e.status === 403) onForbidden();
      setError(`Не вдалося відкрити резюме: ${e.message}`);
    } finally {
      setBusy(null);
    }
  }

  if (!entries) return <ActivityIndicator color={colors.primary} />;
  return (
    <>
      {error ? <Banner tone="danger" text={error} /> : null}
      {files.length === 0 && <Text style={s.muted}>У базі немає PDF резюме.</Text>}
      {CV_GROUP.map(([re, name]) => {
        const list = files.filter((p) => re.test(p));
        return list.length > 0 && (
          <Card key={name}>
            <Text style={[s.text, { fontWeight: "700", color: colors.text }]}>{name}</Text>
            <View style={{ flexDirection: "row", gap: space.sm }}>
              {[["🇺🇦 Українською", /UA_?\.pdf$/i], ["🇬🇧 Англійською", /EN_?\.pdf$/i]].map(([label, lre]) => {
                const p = list.find((x) => lre.test(x));
                return p ? (
                  <Button key={label} title={label} small style={{ flex: 1 }} loading={busy === p}
                    disabled={!!busy && busy !== p} onPress={() => open(p)} />
                ) : null;
              })}
            </View>
          </Card>
        );
      })}
      <Text style={s.muted}>PDF відкривається в переглядачі телефона; звідти можна поділитися файлом.</Text>
    </>
  );
}

export default function JobScreen() {
  const k = useSettingsStore((x) => x.fontScale);
  const localOnline = useSettingsStore((x) => x.localOnline);
  const s = useMemo(() => makeStyles(k), [k]);
  const { entries, load, markNotOwner, loading } = useKbStore();
  const [tab, setTab] = useState("plan");
  const [docs, setDocs] = useState({}); // шлях → { text } або { error, status }
  const path = TABS.find((t) => t.key === tab).path;

  function fetchDoc(p) {
    return api.kbGet(p)
      .then((d) => setDocs((x) => ({ ...x, [p]: { text: d.text || "" } })))
      .catch((e) => {
        if (e.status === 403) markNotOwner();
        setDocs((x) => ({ ...x, [p]: { error: e.message, status: e.status } }));
      });
  }

  useEffect(() => { load(); }, []);
  useEffect(() => {
    if (path && !docs[path]?.text) fetchDoc(path);
  }, [path]);

  const doc = path && docs[path];
  const parsed = useMemo(() => (doc?.text ? parseSections(doc.text) : null), [doc]);

  function refresh() {
    load(true);
    if (path) fetchDoc(path);
  }

  return (
    <View style={s.container}>
      <ScreenHeader title="💼 Робота" back />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.tabs} contentContainerStyle={s.tabsInner}>
        {TABS.map((t) => (
          <TouchableOpacity key={t.key} style={[s.tab, tab === t.key && s.tabOn]} onPress={() => setTab(t.key)}>
            <Text style={[s.tabText, tab === t.key && s.tabTextOn]}>{t.label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
      <ScrollView
        contentContainerStyle={s.body}
        refreshControl={<RefreshControl refreshing={false} onRefresh={refresh} tintColor={colors.primary} colors={[colors.primary]} />}
      >
        {localOnline === false && <Banner tone="warning" text="Домашній сервер недоступний — розділ працює лише вдома." />}
        {tab === "cv" ? <Resumes s={s} entries={entries} onForbidden={markNotOwner} />
          : doc?.error ? (
            <Text style={s.err}>
              Не вдалося завантажити: {doc.error}.{doc.status === 403 || doc.status === 404 ? " Розділ доступний лише власнику бази знань." : ""}
            </Text>
          )
          : !parsed ? <ActivityIndicator color={colors.primary} style={{ marginTop: space.xl }} />
          : (
            <>
              {parsed.intro ? <Markdown text={parsed.intro} /> : null}
              {tab === "apps" ? <Applications s={s} k={k} sections={parsed.sections} />
                : tab === "skills" ? <Skills s={s} k={k} sections={parsed.sections} />
                : (
                  <>
                    <Questions s={s} sections={parsed.sections} />
                    <OtherSections s={s} sections={parsed.sections} skip={["Уточнити"]} />
                  </>
                )}
            </>
          )}
        {loading && tab === "cv" && entries ? <ActivityIndicator color={colors.primary} /> : null}
      </ScrollView>
    </View>
  );
}
