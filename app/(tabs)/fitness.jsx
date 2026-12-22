// 💪 Форма — план дня, запис тренування, показники, прогрес, таймер, вправи й інформація, нагадування.
// Дані — хмара (/api/fitness), ті самі, що й на сайті mytracking.com.ua/fitness.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, Switch,
  ActivityIndicator, Alert, Vibration, RefreshControl,
} from "react-native";
import { useFocusEffect } from "expo-router";
import { Image } from "expo-image"; // GIF анімацій вправ (у RN Image на Android GIF — лише з окремим модулем)
import { useSettingsStore } from "../../src/store/useSettingsStore";
import { api, CLOUD_BASE } from "../../src/services/api";
import { fs } from "../../src/utils/font";
import { loadReminders, saveReminders } from "../../src/services/fitnessReminders";

// ── утиліти ──────────────────────────────────────────────────────────────────
const kyivToday = () => {
  try { return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Kyiv" }).format(new Date()); }
  catch { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }
};
const shiftDate = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const DOW = ["Нд", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];
const fmtDate = (d) => { const x = new Date(d + "T12:00:00Z"); return `${DOW[x.getUTCDay()]} ${d.slice(8, 10)}.${d.slice(5, 7)}`; };
const parseList = (s) => String(s || "").split(/[-–,/\s]+/).map((x) => Number(x.replace(",", "."))).filter((x) => Number.isFinite(x) && x >= 0);
const numOrNull = (v) => (v === "" || v == null ? null : Number(String(v).replace(",", ".")));
const TAGS = { knee: "🦵 коліно ок", back: "🧍 поперек ок", quiet: "🤫 кімната", yard: "🌳 подвір'я" };
const TYPE_LABELS = {
  upperA: "Верх А", upperB: "Верх Б", legsA: "Ноги А", legsB: "Ноги Б", cardio: "Кардіо",
  testUpper: "Тести верху", testCardio: "Тест кардіо", active: "Активний відпочинок", walk: "Ходьба", other: "Інше",
};
// Верхній ряд — 4 рівні сегменти без прокрутки; рідше потрібне (таймер, довідка, нагадування) — у «Ще».
const SECTIONS = [["today", "Сьогодні"], ["log", "Журнал"], ["progress", "Прогрес"], ["more", "Ще"]];
const MORE_ITEMS = [
  ["timer", "⏱", "Таймер", "Кола, табата, драбина, підходи, EMOM"],
  ["library", "📚", "Вправи й поради", "Техніка, стоп-сигнали, пульсові зони"],
  ["remind", "🔔", "Нагадування", "Зарядка, тренування, заміри — на телефоні"],
];

function warnings(day) {
  if (!day) return [];
  const w = [];
  if (day.knee > 3 || day.kneeSwelling) w.push("Коліно: біль > 3/10 або набряк — ноги лише «стілець» і міст; 2 дні не минає → лікар.");
  if (day.backRadiates) w.push("Поперек віддає в ногу — стоп навантаженню на спину, до лікаря.");
  if (day.bpSys >= 160 || day.bpDia >= 100) w.push("Тиск ≥ 160/100 — без тренування, до лікаря.");
  else if (day.bpSys > 150 || day.bpDia > 95) w.push("Тиск > 150/95 — сьогодні лише ходьба.");
  if (day.doms > 6) w.push("Крепатура > 6/10 — замість тренування ходьба + зарядка.");
  if (day.stomach > 3) w.push("Шлунок болить — без інтенсиву, легка ходьба.");
  return w;
}

function makeStyles(k) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: "#111827" },
    segRow: { flexDirection: "row", margin: 10, marginBottom: 0, backgroundColor: "#1f2937", borderRadius: 10, padding: 3, borderWidth: 1, borderColor: "#374151" },
    seg: { flex: 1, minHeight: 40, paddingVertical: 7, paddingHorizontal: 2, borderRadius: 8, alignItems: "center", justifyContent: "center" },
    segOn: { backgroundColor: "#2563eb" },
    segText: { color: "#9ca3af", fontSize: fs(12, Math.min(k, 1.3)), fontWeight: "600" },
    segActive: { color: "#fff", fontWeight: "700" },
    fold: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 },
    foldTitle: { color: "#fff", fontSize: fs(14, k), fontWeight: "700" },
    foldSum: { color: "#9ca3af", fontSize: fs(12, k) },
    group: { borderTopWidth: 1, borderTopColor: "#374151", paddingTop: 6, gap: 6 },
    body: { padding: 12, gap: 12, paddingBottom: 40 },
    card: { backgroundColor: "#1f2937", borderRadius: 12, padding: 12, borderWidth: 1, borderColor: "#374151", gap: 6 },
    h: { color: "#fff", fontSize: fs(16, k), fontWeight: "700" },
    t: { color: "#d1d5db", fontSize: fs(13, k) },
    dim: { color: "#9ca3af", fontSize: fs(12, k) },
    blue: { color: "#93c5fd", fontSize: fs(13, k) },
    amber: { color: "#fcd34d", fontSize: fs(13, k) },
    warn: { backgroundColor: "#7f1d1d", borderRadius: 10, padding: 10 },
    warnText: { color: "#fee2e2", fontSize: fs(13, k) },
    coach: { backgroundColor: "#1e3a8a", borderRadius: 10, padding: 10 },
    row: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
    btn: { backgroundColor: "#2563eb", borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, alignItems: "center" },
    btnText: { color: "#fff", fontWeight: "700", fontSize: fs(14, k) },
    ghost: { backgroundColor: "#374151", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, justifyContent: "center" },
    ghostText: { color: "#e5e7eb", fontSize: fs(13, k) },
    chip: { backgroundColor: "#374151", borderRadius: 16, paddingHorizontal: 10, paddingVertical: 6 },
    chipOn: { backgroundColor: "#2563eb" },
    chipText: { color: "#d1d5db", fontSize: fs(12, k) },
    input: { backgroundColor: "#111827", color: "#fff", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 6, borderWidth: 1, borderColor: "#4b5563", fontSize: fs(14, k), minWidth: 64 },
    label: { color: "#9ca3af", fontSize: fs(11, k), marginBottom: 2 },
    grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    // з великим шрифтом поля в 2 колонки, щоб підписи не обрізались
    cell: { width: k > 1.2 ? "48%" : "31%" },
    bar: { height: 8, backgroundColor: "#374151", borderRadius: 4, overflow: "hidden" },
    barFill: { height: 8, backgroundColor: "#22c55e" },
    big: { color: "#fff", fontSize: fs(56, k), fontWeight: "800", textAlign: "center", fontVariant: ["tabular-nums"] },
  });
}

function Num({ s, label, value, onChange, width }) {
  return (
    <View style={width ? { width } : s.cell}>
      <Text style={s.label} numberOfLines={1}>{label}</Text>
      <TextInput style={s.input} value={value == null ? "" : String(value)} onChangeText={onChange} keyboardType="decimal-pad" />
    </View>
  );
}

// ── Сьогодні ────────────────────────────────────────────────────────────────
const F = {
  weight: "Вага, кг", bpSys: "Тиск верх.", bpDia: "Тиск ниж.", restingHr: "Пульс спокою",
  steps: "Кроки", sleepH: "Сон, год", waterL: "Вода, л", energy: "Енергія 1–5",
  knee: "Коліно 0–10", back: "Поперек 0–10", stomach: "Шлунок 0–10", doms: "Крепатура 0–10",
  waist: "Талія, см", chest: "Груди, см", thigh: "Стегно, см", biceps: "Біцепс, см",
};
const B = { morningDone: "Ранкова зарядка", kneeSwelling: "Набряк коліна", backRadiates: "Поперек віддає в ногу" };
// Групи форми дня: ранок відкрито, решта згорнута з підсумком заповненого.
const DAY_GROUPS = [
  { key: "morning", title: "🌅 Ранок", fields: ["weight", "bpSys", "bpDia", "restingHr"], bools: ["morningDone"], open: true },
  { key: "feel", title: "🙂 Самопочуття", fields: ["energy", "knee", "back", "stomach", "doms"], bools: ["kneeSwelling", "backRadiates"] },
  { key: "day", title: "🌙 День", fields: ["steps", "sleepH", "waterL"], bools: [] },
  { key: "girth", title: "📐 Обхвати", fields: ["waist", "chest", "thigh", "biceps"], bools: [] },
];
const DAY_FIELDS = DAY_GROUPS.flatMap((g) => g.fields);
const DAY_BOOLS = DAY_GROUPS.flatMap((g) => g.bools);
const shortLabel = (k) => F[k].replace(/,.*$|\s[\d–]+$/, "").toLowerCase();

function Fold({ s, title, summary, open, onToggle }) {
  return (
    <TouchableOpacity style={s.fold} onPress={onToggle} accessibilityRole="button">
      <View style={{ flex: 1 }}>
        <Text style={s.foldTitle}>{title}</Text>
        {!open && !!summary && <Text style={s.foldSum} numberOfLines={1}>{summary}</Text>}
      </View>
      <Text style={s.dim}>{open ? "▴" : "▾"}</Text>
    </TouchableOpacity>
  );
}

function DayForm({ s, date, day, onSaved }) {
  const [f, setF] = useState({});
  const [msg, setMsg] = useState(null);
  const [open, setOpen] = useState(() => Object.fromEntries(DAY_GROUPS.map((g) => [g.key, !!g.open])));
  useEffect(() => {
    const x = {};
    for (const k of DAY_FIELDS) x[k] = day?.[k] ?? "";
    for (const k of DAY_BOOLS) x[k] = !!day?.[k];
    setF(x); setMsg(null);
  }, [day, date]);
  async function save() {
    const body = {};
    for (const k of DAY_FIELDS) body[k] = numOrNull(f[k]);
    for (const k of DAY_BOOLS) body[k] = !!f[k];
    try { onSaved(await api.fitSaveDay(date, body)); setMsg({ ok: true, text: "Збережено ✓" }); }
    catch (e) { setMsg({ ok: false, text: e.message }); }
  }
  const summary = (g) => {
    const parts = g.fields.filter((k) => f[k] !== "" && f[k] != null).map((k) => `${shortLabel(k)} ${f[k]}`);
    for (const k of g.bools) if (f[k]) parts.push(k === "morningDone" ? "зарядка ✓" : `⚠ ${B[k].toLowerCase()}`);
    return parts.length ? parts.join(" · ") : "не заповнено";
  };
  return (
    <View style={s.card}>
      <Text style={s.h}>✍️ Запис дня</Text>
      {DAY_GROUPS.map((g) => (
        <View key={g.key} style={s.group}>
          <Fold s={s} title={g.title} summary={summary(g)} open={open[g.key]} onToggle={() => setOpen({ ...open, [g.key]: !open[g.key] })} />
          {open[g.key] && (
            <>
              <View style={s.grid}>
                {g.fields.map((k) => <Num key={k} s={s} label={F[k]} value={f[k]} onChange={(v) => setF({ ...f, [k]: v })} />)}
              </View>
              {g.bools.map((k) => (
                <View key={k} style={[s.row, { justifyContent: "space-between", flexWrap: "nowrap" }]}>
                  <Text style={[s.t, { flex: 1 }]}>{B[k]}</Text>
                  <Switch value={!!f[k]} onValueChange={(v) => setF({ ...f, [k]: v })} trackColor={{ false: "#4b5563", true: "#1d4ed8" }} thumbColor="#fff" />
                </View>
              ))}
            </>
          )}
        </View>
      ))}
      <TouchableOpacity style={s.btn} onPress={save}><Text style={s.btnText}>Зберегти</Text></TouchableOpacity>
      {msg && <Text style={{ color: msg.ok ? "#22c55e" : "#f87171" }}>{msg.text}</Text>}
    </View>
  );
}

// Компактна картка плану: назва, вправи по рядку; розминка/заминка — під «Деталі», техніка — дотиком до вправи.
function PlanCard({ s, w, onLog, onTimer }) {
  const [open, setOpen] = useState(null);
  const [details, setDetails] = useState(false);
  const meta = [w.minutes && `~${w.minutes} хв`, w.place, w.items.length && `вправ: ${w.items.length}`].filter(Boolean).join(" · ");
  return (
    <View style={s.card}>
      <Text style={s.h}>{w.title}</Text>
      {!!meta && <Text style={s.dim}>{meta}</Text>}
      {!!w.note && <Text style={s.amber}>{w.note}</Text>}
      {details && !!w.warmup && <Text style={s.dim}>🔥 {w.warmup}</Text>}
      {w.items.map((it, i) => (
        <TouchableOpacity key={i} onPress={() => setOpen(open === i ? null : i)} style={{ borderTopWidth: 1, borderTopColor: "#374151", paddingTop: 5 }}>
          <View style={[s.row, { flexWrap: "nowrap", justifyContent: "space-between" }]}>
            <Text style={[s.t, { color: "#fff", flex: 1 }]} numberOfLines={open === i ? undefined : 1}>{i + 1}. {it.name}</Text>
            <Text style={s.blue}>{it.dose}</Text>
          </View>
          {open !== i && !!it.anim && <Text style={[s.dim, { color: "#93c5fd" }]}>▶ як робити</Text>}
          {open === i && <ExAnim src={it.anim} />}
          {open === i && <Text style={s.dim}>{it.rest ? `відпочинок ${it.rest}\n` : ""}{it.how}{"\n"}{it.tags.map((t) => TAGS[t]).join(" · ")}</Text>}
        </TouchableOpacity>
      ))}
      {details && !!w.cooldown && <Text style={s.dim}>🧊 {w.cooldown}</Text>}
      <View style={s.row}>
        {w.key !== "rest" && <TouchableOpacity style={s.btn} onPress={() => onLog(w)}><Text style={s.btnText}>✍️ Записати</Text></TouchableOpacity>}
        {w.timer && <TouchableOpacity style={s.ghost} onPress={() => onTimer(w.timer)}><Text style={s.ghostText}>⏱ Таймер</Text></TouchableOpacity>}
        {(!!w.warmup || !!w.cooldown) && <TouchableOpacity style={s.ghost} onPress={() => setDetails(!details)}><Text style={s.ghostText}>{details ? "Сховати" : "Розминка"} {details ? "▴" : "▾"}</Text></TouchableOpacity>}
      </View>
    </View>
  );
}

// Анімація «як робити» — GIF з фігуркою на хмарному сайті (/fitness/anim/<id>.gif)
const ANIM_ORIGIN = CLOUD_BASE.replace(/\/api$/, "");
function ExAnim({ src }) {
  if (!src) return null;
  return (
    <Image source={{ uri: ANIM_ORIGIN + src }} contentFit="contain" autoplay cachePolicy="disk"
      style={{ width: "100%", maxWidth: 360, aspectRatio: 4 / 3, borderRadius: 10, backgroundColor: "#111827", marginVertical: 6 }} />
  );
}

function DailyMin({ s, plan }) {
  const [open, setOpen] = useState(false);
  const [show, setShow] = useState(null);
  const d = plan.day || {};
  const sum = `${d.morningDone ? "зарядка ✓" : "зарядка —"} · 👣 ${d.steps ?? "—"}/${plan.daily.stepsGoal}`;
  return (
    <View style={s.card}>
      <Fold s={s} title="☀️ Щоденний мінімум" summary={sum} open={open} onToggle={() => setOpen(!open)} />
      {open && (
        <>
          {plan.daily.morning.map((m, i) => {
            const id = plan.daily.morningEx?.[i];
            if (!id) return <Text key={m} style={s.t}>{i + 1}. {m}</Text>;
            return (
              <TouchableOpacity key={m} onPress={() => setShow(show === id ? null : id)} style={{ minHeight: 36, justifyContent: "center" }}>
                <Text style={s.t}>{i + 1}. {m} <Text style={s.blue}>{show === id ? "▴" : "▶ як робити"}</Text></Text>
                {show === id && <ExAnim src={`/fitness/anim/${id}.gif`} />}
              </TouchableOpacity>
            );
          })}
          <Text style={s.t}>👣 Кроки ≥ {plan.daily.stepsGoal}{d.steps != null ? ` · є ${d.steps}` : ""}</Text>
          <Text style={s.t}>📋 {plan.daily.measure.join("; ")}</Text>
        </>
      )}
    </View>
  );
}

function Today({ s, onLog, onTimer, reloadKey }) {
  const [date, setDate] = useState(kyivToday());
  const [plan, setPlan] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    setBusy(true); setErr("");
    return api.fitPlan(date).then(setPlan).catch((e) => setErr(e.message)).finally(() => setBusy(false));
  }, [date]);
  useEffect(() => { setPlan(null); load(); }, [load, reloadKey]);

  async function swap(keys, note) {
    try { setPlan(await api.fitSetOverride(date, keys, note)); } catch (e) { Alert.alert("Помилка", e.message); }
  }

  return (
    <ScrollView contentContainerStyle={s.body} refreshControl={<RefreshControl refreshing={busy} onRefresh={load} />} keyboardShouldPersistTaps="handled">
      <View style={[s.row, { flexWrap: "nowrap" }]}>
        <TouchableOpacity style={s.ghost} onPress={() => setDate(shiftDate(date, -1))}><Text style={s.ghostText}>←</Text></TouchableOpacity>
        <Text style={[s.h, { flex: 1, textAlign: "center" }]}>{fmtDate(date)}</Text>
        <TouchableOpacity style={s.ghost} onPress={() => setDate(shiftDate(date, 1))}><Text style={s.ghostText}>→</Text></TouchableOpacity>
        {date !== kyivToday() && <TouchableOpacity style={s.ghost} onPress={() => setDate(kyivToday())}><Text style={s.ghostText}>Сьогодні</Text></TouchableOpacity>}
      </View>
      {!!err && <Text style={{ color: "#f87171" }}>{err}</Text>}
      {!plan && !err && <ActivityIndicator color="#3b82f6" />}
      {plan && (
        <>
          <Text style={s.dim}>{date < plan.startsOn ? `до старту програми (${plan.startsOn.slice(8)}.${plan.startsOn.slice(5, 7)})` : `${plan.phase}, тиждень ${plan.week}`}</Text>
          {!!plan.coachNote && <View style={s.coach}><Text style={s.warnText}>🧑‍🏫 {plan.coachNote}</Text></View>}
          {warnings(plan.day).map((w) => <View key={w} style={s.warn}><Text style={s.warnText}>⛔ {w}</Text></View>)}
          {!plan.inPhase && !plan.overridden && <Text style={s.dim}>{date < plan.startsOn ? "Програма ще не почалась — сьогодні щоденний мінімум і заміри." : "На цю дату програми ще немає — попроси Claude в чаті скласти наступні тижні."}</Text>}
          {!!plan.note && <Text style={s.amber}>📌 {plan.note}{plan.overridden ? " (скориговано)" : ""}</Text>}
          {plan.workouts.map((w, i) => <PlanCard key={i} s={s} w={w} onLog={(x) => onLog(x, date)} onTimer={onTimer} />)}
          {plan.workouts.some((w) => w.key === "legsB") && (
            <TouchableOpacity style={s.ghost} onPress={() => swap(plan.workouts.map((w) => (w.key === "legsB" ? "legsA" : w.key)), "мокро / холодно — Ноги А в кімнаті")}>
              <Text style={s.ghostText}>🌧 Мокро — замінити на Ноги А (кімната)</Text>
            </TouchableOpacity>
          )}
          {plan.overridden && (
            <TouchableOpacity style={s.ghost} onPress={() => swap([], "")}><Text style={s.ghostText}>↩︎ Повернути як у програмі</Text></TouchableOpacity>
          )}
          <DailyMin s={s} plan={plan} />
          <DayForm s={s} date={date} day={plan.day} onSaved={(d) => setPlan({ ...plan, day: d })} />
          {plan.done.length > 0 && (
            <View style={s.card}>
              <Text style={s.h}>✅ Виконано</Text>
              {plan.done.map((w) => <WorkoutLine key={w._id} s={s} w={w} />)}
            </View>
          )}
        </>
      )}
    </ScrollView>
  );
}

// ── Запис тренування ─────────────────────────────────────────────────────────
function WorkoutLine({ s, w, onDelete }) {
  const t = w.test || {};
  const testText = [t.pullups != null && `підтяг. ${t.pullups}`, t.pushups != null && `відтиск. ${t.pushups}`, t.plankSec != null && `планка ${t.plankSec} с`, t.burpeesSec != null && `бурпі ${t.burpeesSec} с`].filter(Boolean).join(" · ");
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: "#374151", paddingTop: 6 }}>
      <View style={[s.row, { justifyContent: "space-between" }]}>
        <Text style={s.t}><Text style={{ color: "#fff", fontWeight: "700" }}>{fmtDate(w.date)} {TYPE_LABELS[w.type] || w.type}</Text>{w.durationMin ? ` · ${w.durationMin} хв` : ""}{w.hrAvg || w.hrMax ? ` · ♥ ${w.hrAvg ?? "—"}/${w.hrMax ?? "—"}` : ""}</Text>
        {onDelete && <TouchableOpacity onPress={() => onDelete(w)}><Text style={{ color: "#f87171" }}>✕</Text></TouchableOpacity>}
      </View>
      {!!testText && <Text style={s.amber}>Тест: {testText}</Text>}
      {w.exercises?.length > 0 && <Text style={s.dim}>{w.exercises.map((e) => `${e.name}${e.sets?.length ? " " + e.sets.join("-") : ""}${e.holdSec?.length ? " (" + e.holdSec.join("/") + " с)" : ""}`).join(" · ")}</Text>}
      {!!w.comment && <Text style={s.dim}>{w.comment}</Text>}
    </View>
  );
}

function LogForm({ s, preset, library, onSaved }) {
  const blank = () => ({
    date: kyivToday(), type: "other", place: "", exercises: [], durationMin: "", hrAvg: "", hrMax: "",
    knee: "", back: "", doms: "", feeling: "", comment: "",
    test: { pullups: "", pushups: "", plankSec: "", burpeesSec: "", burpeesHrAvg: "", burpeesHrMax: "", hrAfter1min: "" },
  });
  const [f, setF] = useState(blank);
  const [formOpen, setFormOpen] = useState(!!preset);
  const [list, setList] = useState([]);
  const [saving, setSaving] = useState(false);
  const loadList = () => api.fitWorkouts().then((l) => setList(l.slice(0, 15))).catch(() => {});
  useEffect(() => { loadList(); }, []);
  useEffect(() => {
    if (preset) { setF({ ...blank(), ...preset, exercises: preset.exercises.map((e) => ({ name: e.name, hint: e.hint || "", sets: "", holdSec: "", weightKg: "" })) }); setFormOpen(true); }
  }, [preset]);

  const isTest = f.type === "testUpper" || f.type === "testCardio";
  const setEx = (i, k, v) => setF({ ...f, exercises: f.exercises.map((x, j) => (j === i ? { ...x, [k]: v } : x)) });

  async function save() {
    setSaving(true);
    const body = {
      date: f.date, type: f.type, place: f.place, comment: f.comment,
      exercises: f.exercises.filter((e) => e.name.trim()).map((e) => ({ name: e.name.trim(), sets: parseList(e.sets), holdSec: parseList(e.holdSec), weightKg: numOrNull(e.weightKg) })),
    };
    for (const k of ["durationMin", "hrAvg", "hrMax", "knee", "back", "doms", "feeling"]) body[k] = numOrNull(f[k]);
    const tv = Object.entries(f.test).filter(([, v]) => v !== "");
    if (tv.length) body.test = Object.fromEntries(tv.map(([k, v]) => [k, k === "burpeesSec" && String(v).includes(":") ? String(v).split(":").reduce((a, b) => a * 60 + Number(b), 0) : numOrNull(v)]));
    try {
      await api.fitCreateWorkout(body);
      setF(blank()); setFormOpen(false); loadList(); onSaved();
      Alert.alert("✅ Записано", "Тренування збережено в журналі.");
    } catch (e) { Alert.alert("Помилка", e.message); } finally { setSaving(false); }
  }
  function del(w) {
    Alert.alert("Видалити?", `${fmtDate(w.date)} ${TYPE_LABELS[w.type] || w.type}`, [
      { text: "Скасувати", style: "cancel" },
      { text: "Видалити", style: "destructive", onPress: async () => { try { await api.fitDeleteWorkout(w._id); loadList(); onSaved(); } catch (e) { Alert.alert("Помилка", e.message); } } },
    ]);
  }

  return (
    <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
      {!formOpen && (
        <>
          <TouchableOpacity style={[s.btn, { paddingVertical: 14 }]} onPress={() => setFormOpen(true)}><Text style={s.btnText}>+ Записати тренування</Text></TouchableOpacity>
          <Text style={s.dim}>Найшвидше — кнопка «✍️ Записати» на картці плану в «Сьогодні»: вправи підставляться самі.</Text>
        </>
      )}
      {formOpen && (<>
      <View style={s.card}>
        <View style={[s.row, { justifyContent: "space-between" }]}>
          <Text style={s.h}>Тренування</Text>
          <TouchableOpacity onPress={() => { setFormOpen(false); setF(blank()); }}><Text style={s.dim}>✕ скасувати</Text></TouchableOpacity>
        </View>
        <View style={s.row}>
          <View style={{ width: "45%" }}><Text style={s.label} numberOfLines={1}>Дата</Text><TextInput style={s.input} value={f.date} onChangeText={(v) => setF({ ...f, date: v })} /></View>
          <Num s={s} label="Тривалість, хв" value={f.durationMin} onChange={(v) => setF({ ...f, durationMin: v })} width="45%" />
        </View>
        <View style={s.row}>
          {Object.entries(TYPE_LABELS).map(([k, l]) => (
            <TouchableOpacity key={k} style={[s.chip, f.type === k && s.chipOn]} onPress={() => setF({ ...f, type: k })}><Text style={s.chipText}>{l}</Text></TouchableOpacity>
          ))}
        </View>
        <View style={s.row}>
          {["подвір'я", "кімната", "надворі"].map((p) => (
            <TouchableOpacity key={p} style={[s.chip, f.place === p && s.chipOn]} onPress={() => setF({ ...f, place: f.place === p ? "" : p })}><Text style={s.chipText}>{p}</Text></TouchableOpacity>
          ))}
        </View>
      </View>

      {isTest && (
        <View style={s.card}>
          <Text style={s.amber}>Результати тестів (з них рахуються робочі повтори)</Text>
          <View style={s.grid}>
            {[["pullups", "Підтягування"], ["pushups", "Відтискання"], ["plankSec", "Планка, с"], ["burpeesSec", "50 бурпі, с / хв:с"], ["burpeesHrAvg", "Бурпі ♥ сер."], ["burpeesHrMax", "Бурпі ♥ макс"], ["hrAfter1min", "♥ через 1 хв"]].map(([k, l]) => (
              <Num key={k} s={s} label={l} value={f.test[k]} onChange={(v) => setF({ ...f, test: { ...f.test, [k]: v } })} />
            ))}
          </View>
        </View>
      )}

      <View style={s.card}>
        <Text style={s.h}>Вправи</Text>
        <Text style={s.dim}>Повтори по підходах: 8-6-4-4-3 · утримання: 45/45/45</Text>
        {f.exercises.map((e, i) => (
          <View key={i} style={{ gap: 4, borderTopWidth: 1, borderTopColor: "#374151", paddingTop: 6 }}>
            <View style={s.row}>
              <TextInput style={[s.input, { flex: 1 }]} value={e.name} onChangeText={(v) => setEx(i, "name", v)} placeholder="Вправа" placeholderTextColor="#6b7280" />
              <TouchableOpacity onPress={() => setF({ ...f, exercises: f.exercises.filter((_, j) => j !== i) })}><Text style={{ color: "#f87171", fontSize: 18 }}>✕</Text></TouchableOpacity>
            </View>
            {!!e.hint && <Text style={s.dim}>план: {e.hint}</Text>}
            <View style={s.row}>
              <TextInput style={[s.input, { flex: 2 }]} value={e.sets} onChangeText={(v) => setEx(i, "sets", v)} placeholder="повтори" placeholderTextColor="#6b7280" keyboardType="numbers-and-punctuation" />
              <TextInput style={[s.input, { flex: 1 }]} value={e.holdSec} onChangeText={(v) => setEx(i, "holdSec", v)} placeholder="утрим. с" placeholderTextColor="#6b7280" keyboardType="numbers-and-punctuation" />
              <TextInput style={[s.input, { flex: 1 }]} value={String(e.weightKg ?? "")} onChangeText={(v) => setEx(i, "weightKg", v)} placeholder="кг" placeholderTextColor="#6b7280" keyboardType="decimal-pad" />
            </View>
          </View>
        ))}
        <View style={s.row}>
          <TouchableOpacity style={s.ghost} onPress={() => setF({ ...f, exercises: [...f.exercises, { name: "", sets: "", holdSec: "", weightKg: "" }] })}><Text style={s.ghostText}>+ вправа</Text></TouchableOpacity>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={[s.row, { flexWrap: "nowrap" }]}>
            {library?.exercises.slice(0, 32).map((e) => (
              <TouchableOpacity key={e.id} style={s.chip} onPress={() => setF({ ...f, exercises: [...f.exercises, { name: e.name, sets: "", holdSec: "", weightKg: "" }] })}><Text style={s.chipText}>+ {e.name}</Text></TouchableOpacity>
            ))}
          </View>
        </ScrollView>
      </View>

      <View style={s.card}>
        <Text style={s.h}>Пульс і відчуття</Text>
        <View style={s.grid}>
          {[["hrAvg", "Пульс сер."], ["hrMax", "Пульс макс"], ["feeling", "Відчуття 1–5"], ["knee", "Коліно 0–10"], ["back", "Поперек 0–10"], ["doms", "Крепатура 0–10"]].map(([k, l]) => (
            <Num key={k} s={s} label={l} value={f[k]} onChange={(v) => setF({ ...f, [k]: v })} />
          ))}
        </View>
        <Text style={s.label}>Коментар (що було важко / легко)</Text>
        <TextInput style={[s.input, { minHeight: 60 }]} value={f.comment} onChangeText={(v) => setF({ ...f, comment: v })} multiline />
        <TouchableOpacity style={s.btn} onPress={save} disabled={saving}>{saving ? <ActivityIndicator color="#fff" /> : <Text style={s.btnText}>Зберегти</Text>}</TouchableOpacity>
      </View>
      </>)}

      <View style={s.card}>
        <Text style={s.h}>📒 Журнал</Text>
        {list.length === 0 && <Text style={s.dim}>Ще немає записів.</Text>}
        {list.map((w) => <WorkoutLine key={w._id} s={s} w={w} onDelete={del} />)}
      </View>
    </ScrollView>
  );
}

// ── Прогрес ──────────────────────────────────────────────────────────────────
function Spark({ s, title, series, unit = "", goal }) {
  if (!series?.length) return null;
  const pts = series.slice(-20);
  const vals = pts.map((p) => p.v).concat(goal != null ? [goal] : []);
  const lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1;
  return (
    <View style={s.card}>
      <Text style={s.t}><Text style={{ color: "#fff", fontWeight: "700" }}>{title}</Text>  {pts[pts.length - 1].v}{unit}{goal != null ? `  (ціль ${goal}${unit})` : ""}</Text>
      <View style={{ flexDirection: "row", alignItems: "flex-end", height: 60, gap: 2 }}>
        {pts.map((p) => <View key={p.date} style={{ flex: 1, height: 6 + (54 * (p.v - lo)) / span, backgroundColor: "#3b82f6", borderRadius: 2 }} />)}
      </View>
      <Text style={s.dim}>{pts[0].date.slice(5)} … {pts[pts.length - 1].date.slice(5)}</Text>
    </View>
  );
}

function Progress({ s, reloadKey }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const load = () => api.fitSummary().then(setD).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, [reloadKey]);
  if (err) return <Text style={{ color: "#f87171", padding: 12 }}>{err}</Text>;
  if (!d) return <ActivityIndicator color="#3b82f6" style={{ marginTop: 20 }} />;
  const { goals: g, baseline: b, current: c, tests: t, progress: p, series } = d;
  const bars = [
    ["Вага (7 днів)", c.weight7, g.weight, b.weight, p.weight, " кг"],
    ["Талія", c.waist, g.waist, b.waist, p.waist, " см"],
    ["Підтягування", t.pullups, g.pullups, b.pullups, p.pullups, ""],
    ["Відтискання", t.pushups, g.pushups, b.pushups, p.pushups, ""],
    ["Пульс у спокої", c.restingHr, g.restingHr, b.restingHr, p.restingHr, ""],
  ];
  return (
    <ScrollView contentContainerStyle={s.body}>
      <View style={s.card}>
        {bars.map(([l, cur, goal, start, pr, u]) => (
          <View key={l} style={{ gap: 3, marginBottom: 6 }}>
            <Text style={s.t}><Text style={{ color: "#fff", fontWeight: "700" }}>{l}: {cur ?? "—"}{u}</Text> → {goal}{u}  <Text style={s.dim}>(старт {start ?? "—"}, {Math.round((pr || 0) * 100)}%)</Text></Text>
            <View style={s.bar}><View style={[s.barFill, { width: `${Math.round((pr || 0) * 100)}%` }]} /></View>
          </View>
        ))}
        <Text style={s.t}>ІМТ {c.bmi ?? "—"} · талія/зріст {c.waistToHeight ?? "—"} (норма &lt; 0,5)</Text>
        {c.weightPrev7 != null && c.weight7 != null && <Text style={s.t}>За тиждень: {(c.weight7 - c.weightPrev7 > 0 ? "+" : "") + Math.round((c.weight7 - c.weightPrev7) * 10) / 10} кг</Text>}
        <Text style={s.dim}>Цілі й стартову точку можна змінити на сайті (Прогрес → «цілі й старт»).</Text>
      </View>
      <Spark s={s} title="Вага" series={series.weight} unit=" кг" goal={g.weight} />
      <Spark s={s} title="Талія" series={series.waist} unit=" см" goal={g.waist} />
      <Spark s={s} title="Пульс у спокої" series={series.restingHr} goal={g.restingHr} />
      <Spark s={s} title="Тиск верхній" series={series.bpSys} />
      <Spark s={s} title="Підтягування (тести)" series={series.pullups} goal={g.pullups} />
      <Spark s={s} title="Відтискання (тести)" series={series.pushups} goal={g.pushups} />
      <Spark s={s} title="Кроки" series={series.steps} />
      <Spark s={s} title="Сон" series={series.sleepH} unit=" год" />
    </ScrollView>
  );
}

// ── Таймер ───────────────────────────────────────────────────────────────────
function buildPhases(mode, o) {
  const ph = [];
  const push = (label, sec, work) => ph.push({ label, sec, work: !!work });
  if (mode === "intervals") {
    for (let r = 1; r <= o.rounds; r++) {
      for (let e = 1; e <= o.perRound; e++) { push(`Раунд ${r}/${o.rounds} · вправа ${e}/${o.perRound}`, o.work, true); if (e < o.perRound) push("Відпочинок", o.rest); }
      if (r < o.rounds) push("Відпочинок між раундами", o.roundRest);
    }
  } else if (mode === "tabata") {
    for (let r = 1; r <= 8; r++) { push(`Табата ${r}/8`, 20, true); if (r < 8) push("Відпочинок", 10); }
  } else if (mode === "emom") {
    for (let m = 1; m <= o.minutes; m++) push(`EMOM ${m}/${o.minutes}: ${o.reps} повторів`, 60, true);
  } else if (mode === "ladder") {
    const steps = [];
    for (let i = o.from; i <= o.top; i++) steps.push(i);
    if (o.down) for (let i = o.top - 1; i >= o.from; i--) steps.push(i);
    for (let l = 1; l <= o.ladders; l++) {
      steps.forEach((n, i) => { push(`Драбина ${l}/${o.ladders}: ${n} повт.`, null, true); if (i < steps.length - 1) push("Відпочинок", o.rest); });
      if (l < o.ladders) push("Відпочинок між драбинами", o.between);
    }
  } else if (mode === "hold") {
    for (let i = 1; i <= o.sets; i++) { push(`Утримання ${i}/${o.sets}`, o.hold, true); if (i < o.sets) push("Відпочинок", o.rest); }
  } else if (mode === "sets") {
    for (let i = 1; i <= o.sets; i++) { push(`Підхід ${i}/${o.sets}`, null, true); if (i < o.sets) push("Відпочинок", o.rest); }
  } else if (mode === "box") {
    for (let r = 1; r <= o.rounds; r++) { push(`Бокс з тінню ${r}/${o.rounds}`, o.work, true); if (r < o.rounds) push("Відпочинок", o.rest); }
  }
  return ph;
}
const MODES = {
  intervals: { label: "Кола 40/20", fields: { work: 40, rest: 20, perRound: 5, rounds: 3, roundRest: 90 } },
  ladder: { label: "Драбина", fields: { from: 1, top: 3, down: 0, ladders: 3, rest: 40, between: 120 } },
  sets: { label: "Підходи", fields: { sets: 5, rest: 150 } },
  hold: { label: "Ізометрія", fields: { hold: 45, sets: 3, rest: 60 } },
  box: { label: "Бокс", fields: { work: 120, rest: 60, rounds: 3 } },
  tabata: { label: "Табата", fields: {} },
  emom: { label: "EMOM", fields: { minutes: 10, reps: 5 } },
};
const FL = { work: "Робота, с", rest: "Відпочинок, с", perRound: "Вправ у раунді", rounds: "Раундів", roundRest: "Між раундами, с",
  from: "Від", top: "До (N)", down: "Назад 0/1", ladders: "Драбин", between: "Між драбинами, с", sets: "Підходів", hold: "Утримання, с", minutes: "Хвилин", reps: "Повторів" };

function Timer({ s, preset }) {
  const [mode, setMode] = useState("intervals");
  const [opts, setOpts] = useState(MODES.intervals.fields);
  const [phases, setPhases] = useState(null);
  const [idx, setIdx] = useState(0);
  const [left, setLeft] = useState(0);
  const [paused, setPaused] = useState(false);
  const endAt = useRef(0);
  const lastLeft = useRef(0);

  useEffect(() => { if (preset) { setMode("intervals"); setOpts({ ...MODES.intervals.fields, ...preset }); } }, [preset]);
  const cur = phases?.[idx];

  function startPhase(i, list) {
    if (i >= list.length) { Vibration.vibrate([0, 600, 200, 600]); setPhases(null); return; }
    setIdx(i);
    const sec = list[i].sec;
    endAt.current = sec != null ? Date.now() + sec * 1000 : 0;
    setLeft(sec ?? 0);
    lastLeft.current = sec ?? 0;
    Vibration.vibrate(list[i].work ? [0, 400] : [0, 150, 100, 150]);
  }
  // Відлік за годинником (не за кількістю тиків), тож не відстає, якщо JS пригальмував.
  useEffect(() => {
    if (!cur || paused || cur.sec == null) return;
    const t = setInterval(() => {
      const l = Math.max(0, Math.ceil((endAt.current - Date.now()) / 1000));
      if (l !== lastLeft.current) {
        if (l <= 3 && l > 0) Vibration.vibrate(80);
        lastLeft.current = l;
        setLeft(l);
      }
      if (l <= 0) { clearInterval(t); startPhase(idx + 1, phases); }
    }, 250);
    return () => clearInterval(t);
  }, [cur, paused, idx, phases]);

  function togglePause() {
    if (paused) endAt.current = Date.now() + left * 1000;
    setPaused(!paused);
  }
  function start() {
    const list = buildPhases(mode, opts);
    if (!list.length) return;
    setPaused(false); setPhases(list); startPhase(0, list);
  }

  if (phases && cur) {
    return (
      <View style={[s.body, { flex: 1, justifyContent: "center", backgroundColor: cur.work ? "#14532d" : "#1e3a8a" }]}>
        <Text style={[s.h, { textAlign: "center" }]}>{cur.label}</Text>
        {cur.sec != null
          ? <Text style={s.big}>{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</Text>
          : <TouchableOpacity style={[s.btn, { paddingVertical: 36, backgroundColor: "#16a34a" }]} onPress={() => startPhase(idx + 1, phases)}><Text style={[s.btnText, { fontSize: 28 }]}>Готово ✓</Text></TouchableOpacity>}
        <Text style={[s.t, { textAlign: "center" }]}>Далі: {phases[idx + 1]?.label || "кінець"}</Text>
        <View style={[s.row, { justifyContent: "center" }]}>
          {cur.sec != null && <TouchableOpacity style={s.ghost} onPress={togglePause}><Text style={s.ghostText}>{paused ? "▶ Далі" : "⏸ Пауза"}</Text></TouchableOpacity>}
          <TouchableOpacity style={s.ghost} onPress={() => startPhase(idx + 1, phases)}><Text style={s.ghostText}>⏭</Text></TouchableOpacity>
          <TouchableOpacity style={[s.ghost, { backgroundColor: "#b91c1c" }]} onPress={() => setPhases(null)}><Text style={s.ghostText}>⏹ Стоп</Text></TouchableOpacity>
        </View>
        <Text style={[s.dim, { textAlign: "center" }]}>{idx + 1} / {phases.length}</Text>
      </View>
    );
  }
  return (
    <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
      <View style={s.row}>
        {Object.entries(MODES).map(([k, m]) => (
          <TouchableOpacity key={k} style={[s.chip, mode === k && s.chipOn]} onPress={() => { setMode(k); setOpts(m.fields); }}><Text style={s.chipText}>{m.label}</Text></TouchableOpacity>
        ))}
      </View>
      <View style={s.grid}>
        {Object.keys(MODES[mode].fields).map((k) => (
          <Num key={k} s={s} label={FL[k]} value={opts[k]} onChange={(v) => setOpts({ ...opts, [k]: Number(v) || 0 })} />
        ))}
      </View>
      <TouchableOpacity style={[s.btn, { paddingVertical: 16 }]} onPress={start}><Text style={[s.btnText, { fontSize: 20 }]}>▶ Старт</Text></TouchableOpacity>
      <Text style={s.dim}>Вібрація на початку кожної фази й за 3 с до кінця. Не гаси екран під час таймера.</Text>
    </ScrollView>
  );
}

// ── Вправи й інформація ──────────────────────────────────────────────────────
function Library({ s, library }) {
  const [tags, setTags] = useState([]);
  const [show, setShow] = useState(null);
  if (!library) return <ActivityIndicator color="#3b82f6" style={{ marginTop: 20 }} />;
  const list = library.exercises.filter((e) => tags.every((t) => e.tags.includes(t)));
  return (
    <ScrollView contentContainerStyle={s.body}>
      <View style={s.row}>
        {Object.entries(TAGS).map(([k, v]) => (
          <TouchableOpacity key={k} style={[s.chip, tags.includes(k) && s.chipOn]} onPress={() => setTags(tags.includes(k) ? tags.filter((x) => x !== k) : [...tags, k])}><Text style={s.chipText}>{v}</Text></TouchableOpacity>
        ))}
      </View>
      {list.map((e) => (
        <View key={e.id} style={s.card}>
          <TouchableOpacity onPress={() => setShow(show === e.id ? null : e.id)} style={{ minHeight: 36, justifyContent: "center" }}>
            <Text style={[s.t, { color: "#fff", fontWeight: "700" }]}>{e.name} <Text style={s.blue}>{show === e.id ? "▴" : "▶"}</Text></Text>
          </TouchableOpacity>
          {show === e.id && <ExAnim src={e.anim} />}
          <Text style={s.dim}>{e.how}</Text>
          <Text style={s.dim}>{e.tags.map((t) => TAGS[t]).join(" · ")}{e.equip.length ? " · 🧰 " + e.equip.join(", ") : ""}</Text>
        </View>
      ))}
      <View style={s.card}>
        <Text style={s.h}>⛔ Стоп-сигнали</Text>
        {library.safety.map((x) => <Text key={x.signal} style={s.t}><Text style={{ color: "#fca5a5" }}>{x.signal}</Text> → {x.action}</Text>)}
      </View>
      <View style={s.card}>
        <Text style={s.h}>❤️ Пульсові зони</Text>
        {library.zones.map((z) => <Text key={z.name} style={s.t}>{z.name}: <Text style={s.blue}>{z.hr}</Text> — {z.use}</Text>)}
      </View>
      {library.info.map((b) => (
        <View key={b.title} style={s.card}>
          <Text style={s.h}>{b.title}</Text>
          {b.items.map((i) => <Text key={i} style={s.t}>• {i}</Text>)}
        </View>
      ))}
    </ScrollView>
  );
}

// ── Нагадування ──────────────────────────────────────────────────────────────
const WD = ["", "Нд", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];
function Reminders({ s }) {
  const [st, setSt] = useState(null);
  const [msg, setMsg] = useState(null);
  useEffect(() => { loadReminders().then(setSt); }, []);
  if (!st) return <ActivityIndicator color="#3b82f6" style={{ marginTop: 20 }} />;
  const setItem = (i, patch) => setSt({ ...st, list: st.list.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  async function apply(next = st) {
    try {
      const n = await saveReminders(next);
      setMsg({ ok: true, text: next.enabled ? `Заплановано сповіщень: ${n}` : "Нагадування вимкнено" });
    } catch (e) { setMsg({ ok: false, text: e.message }); }
  }
  return (
    <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
      <View style={[s.card, s.row, { justifyContent: "space-between" }]}>
        <Text style={s.h}>Нагадування</Text>
        <Switch value={st.enabled} onValueChange={(v) => { const n = { ...st, enabled: v }; setSt(n); apply(n); }} trackColor={{ false: "#4b5563", true: "#1d4ed8" }} thumbColor="#fff" />
      </View>
      <Text style={s.dim}>Сповіщення плануються на самому телефоні й приходять навіть без інтернету. Після змін натисни «Застосувати».</Text>
      {st.list.map((r, i) => (
        <View key={r.id} style={s.card}>
          <View style={[s.row, { justifyContent: "space-between" }]}>
            <Text style={[s.t, { color: "#fff", fontWeight: "700", flex: 1 }]}>{r.title}</Text>
            <Switch value={r.enabled} onValueChange={(v) => setItem(i, { enabled: v })} trackColor={{ false: "#4b5563", true: "#1d4ed8" }} thumbColor="#fff" />
          </View>
          <Text style={s.dim}>{r.body}</Text>
          <View style={s.row}>
            <TextInput style={[s.input, { width: 80 }]} value={`${String(r.hour).padStart(2, "0")}:${String(r.minute).padStart(2, "0")}`}
              onChangeText={(v) => { const m = /^(\d{1,2}):(\d{2})$/.exec(v.trim()); if (m && +m[1] < 24 && +m[2] < 60) setItem(i, { hour: +m[1], minute: +m[2] }); }}
              keyboardType="numbers-and-punctuation" />
            <Text style={s.dim}>{r.weekdays?.length ? r.weekdays.map((d) => WD[d]).join(", ") : "щодня"}</Text>
          </View>
        </View>
      ))}
      <TouchableOpacity style={s.btn} onPress={() => apply()}><Text style={s.btnText}>Застосувати</Text></TouchableOpacity>
      {msg && <Text style={{ color: msg.ok ? "#22c55e" : "#f87171" }}>{msg.text}</Text>}
    </ScrollView>
  );
}

// ── Екран ────────────────────────────────────────────────────────────────────
export default function FitnessScreen() {
  const fontScale = useSettingsStore((x) => x.fontScale);
  const s = useMemo(() => makeStyles(fontScale), [fontScale]);
  const [section, setSection] = useState("today");
  const [library, setLibrary] = useState(null);
  const [logPreset, setLogPreset] = useState(null);
  const [timerPreset, setTimerPreset] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  useFocusEffect(useCallback(() => {
    if (!library) api.fitLibrary().then(setLibrary).catch(() => {});
  }, [library]));

  function MoreMenu() {
    return (
      <ScrollView contentContainerStyle={s.body}>
        {MORE_ITEMS.map(([k, icon, title, desc]) => (
          <TouchableOpacity key={k} style={[s.card, s.row, { flexWrap: "nowrap" }]} onPress={() => setSection(k)}>
            <Text style={{ fontSize: fs(24, fontScale) }}>{icon}</Text>
            <View style={{ flex: 1 }}>
              <Text style={[s.t, { color: "#fff", fontWeight: "700" }]}>{title}</Text>
              <Text style={s.dim}>{desc}</Text>
            </View>
            <Text style={s.dim}>›</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    );
  }

  function logFromPlan(w, date) {
    const place = /подвір/.test(w.place) ? "подвір'я" : /кімнат/.test(w.place) ? "кімната" : "";
    setLogPreset({ date, type: w.key, place, exercises: w.items.filter((i) => i.ex !== "walk_z2").map((i) => ({ name: i.name, hint: i.dose })) });
    setSection("log");
  }

  const seg = SECTIONS.some(([k]) => k === section) ? section : "more";

  return (
    <View style={s.container}>
      <View style={s.segRow}>
        {SECTIONS.map(([k, l]) => {
          const on = k === seg;
          return (
            <TouchableOpacity key={k} style={[s.seg, on && s.segOn]} onPress={() => setSection(k)} accessibilityState={{ selected: on }}>
              <Text style={[s.segText, on && s.segActive]} numberOfLines={1} adjustsFontSizeToFit>{l}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      {section === "more" && MoreMenu()}
      {section === "today" && <Today s={s} reloadKey={reloadKey} onLog={logFromPlan} onTimer={(t) => { setTimerPreset({ ...t }); setSection("timer"); }} />}
      {section === "log" && <LogForm s={s} preset={logPreset} library={library} onSaved={() => { setLogPreset(null); setReloadKey((k) => k + 1); }} />}
      {section === "progress" && <Progress s={s} reloadKey={reloadKey} />}
      {section === "timer" && <Timer s={s} preset={timerPreset} />}
      {section === "library" && <Library s={s} library={library} />}
      {section === "remind" && <Reminders s={s} />}
    </View>
  );
}
