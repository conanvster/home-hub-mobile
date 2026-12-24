// 💪 Форма — план дня, запис тренування, показники, прогрес, таймер, вправи й інформація, нагадування.
// Дані — хмара (/api/fitness), ті самі, що й на сайті mytracking.com.ua/fitness.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, Switch,
  ActivityIndicator, Alert, Vibration, RefreshControl, Keyboard, KeyboardAvoidingView,
} from "react-native";
import { useFocusEffect } from "expo-router";
import { requireOptionalNativeModule } from "expo";
import { Image } from "expo-image"; // GIF анімацій вправ (у RN Image на Android GIF — лише з окремим модулем)
import { useSettingsStore } from "../../src/store/useSettingsStore";
import { api, CLOUD_BASE } from "../../src/services/api";
import { fs } from "../../src/utils/font";
import { keyboardTop } from "../../src/hooks/useKeyboardInset";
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
  ["timer", "⏱", "Таймер і секундомір", "Утримання, підходи з лічильником, секундомір, кола, драбина"],
  ["library", "📚", "Вправи й поради", "Техніка, стоп-сигнали, пульсові зони"],
  ["remind", "🔔", "Нагадування", "Зарядка, тренування, заміри — на телефоні"],
];

// Клавіатура не перекриває поле вводу (Android edge-to-edge не стискає вікно): екран обгорнуто в
// KeyboardAvoidingView, а ScrollView після появи клавіатури / фокусу поля докручує поле над нею.
const kbListeners = new Set();
const onInputFocus = () => setTimeout(() => kbListeners.forEach((f) => f()), 300);
function useKeyboardScroll() {
  const ref = useRef(null);
  const y = useRef(0);
  useEffect(() => {
    const fit = () => {
      const top = keyboardTop(Keyboard.metrics?.());
      const input = TextInput.State?.currentlyFocusedInput?.();
      if (top == null || !input?.measureInWindow || !ref.current) return;
      input.measureInWindow((x, iy, w, h) => {
        const over = iy + h + 24 - top;
        if (over > 0) ref.current?.scrollTo({ y: y.current + over, animated: true });
      });
    };
    kbListeners.add(fit);
    const sub = Keyboard.addListener("keyboardDidShow", () => setTimeout(fit, 120));
    return () => { kbListeners.delete(fit); sub.remove(); };
  }, []);
  return { ref, onScroll: (e) => { y.current = e.nativeEvent.contentOffset.y; }, scrollEventThrottle: 32, keyboardShouldPersistTaps: "handled" };
}
const confirmAsync = (title, msg, ok) => new Promise((res) => Alert.alert(title, msg, [
  { text: "Скасувати", style: "cancel", onPress: () => res(false) },
  { text: ok, onPress: () => res(true) },
], { cancelable: true, onDismiss: () => res(false) }));

// Шкали самопочуття з підписами країв (у даних: біль 0–10, де 0 — не болить; енергія 1–5, де 5 — повний сил).
// bad: "high" — що більше, то гірше (біль); "low" — що менше, то гірше (енергія, «як пройшло»).
const SCALES = {
  pain:    { min: 0, max: 10, lo: "0 — не болить", hi: "10 — дуже болить", bad: "high" },
  doms:    { min: 0, max: 10, lo: "0 — немає", hi: "10 — дуже сильна", bad: "high" },
  energy:  { min: 1, max: 5, lo: "1 — без сил", hi: "5 — повний енергії", bad: "low" },
  feeling: { min: 1, max: 5, lo: "1 — дуже важко", hi: "5 — легко, «міг би ще»", bad: "low" },
};
function scaleTone(sc, v) {
  const r = (v - sc.min) / (sc.max - sc.min);
  const worse = sc.bad === "high" ? r : 1 - r;
  return worse > 0.6 ? "#dc2626" : worse > 0.3 ? "#d97706" : "#16a34a";
}
// Ряд кнопок-значень; повторний дотик до вибраного — очистити.
function Scale({ s, label, scale, value, onChange }) {
  const sc = SCALES[scale];
  const cur = value === "" || value == null ? null : Number(value);
  const vals = [];
  for (let v = sc.min; v <= sc.max; v++) vals.push(v);
  return (
    <View style={{ gap: 3, marginBottom: 4 }}>
      <Text style={s.label}>{label}{cur != null ? <Text style={{ color: "#fff", fontWeight: "700" }}> · {cur}</Text> : null}</Text>
      <View style={{ flexDirection: "row", gap: 3 }} accessibilityRole="radiogroup">
        {vals.map((v) => (
          <TouchableOpacity key={v} onPress={() => onChange(cur === v ? "" : v)} accessibilityRole="radio" accessibilityState={{ selected: cur === v }}
            style={[s.scaleBtn, cur === v && { backgroundColor: scaleTone(sc, v) }]}>
            <Text style={[s.scaleTxt, cur === v && { color: "#fff" }]}>{v}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Text style={s.scaleCap}>{sc.lo}</Text><Text style={s.scaleCap}>{sc.hi}</Text>
      </View>
    </View>
  );
}

// Відмітка «зроблено» — окрема кнопка, щоб не плутати з «▶ як робити»
function CheckBox({ s, on, onPress, label }) {
  return (
    <TouchableOpacity onPress={onPress} hitSlop={8} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={label}
      style={[s.check, on && s.checkOn]}>
      <Text style={{ color: on ? "#fff" : "transparent", fontWeight: "800", fontSize: 15 }}>✓</Text>
    </TouchableOpacity>
  );
}
function ToolBtn({ s, onPress }) {
  return <TouchableOpacity onPress={onPress} hitSlop={6} style={s.toolBtn} accessibilityLabel="Таймер / секундомір для вправи"><Text style={{ fontSize: 16 }}>⏱</Text></TouchableOpacity>;
}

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
    scaleBtn: { flex: 1, minHeight: 34, borderRadius: 6, backgroundColor: "#374151", alignItems: "center", justifyContent: "center" },
    scaleTxt: { color: "#d1d5db", fontSize: fs(13, Math.min(k, 1.2)), fontWeight: "700" },
    scaleCap: { color: "#6b7280", fontSize: fs(11, k) },
    check: { width: 28, height: 28, borderRadius: 6, borderWidth: 2, borderColor: "#6b7280", alignItems: "center", justifyContent: "center" },
    checkOn: { backgroundColor: "#16a34a", borderColor: "#22c55e" },
    toolBtn: { backgroundColor: "#374151", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5 },
    doneText: { color: "#6b7280", textDecorationLine: "line-through" },
  });
}

function Num({ s, label, value, onChange, width }) {
  return (
    <View style={width ? { width } : s.cell}>
      <Text style={s.label} numberOfLines={1}>{label}</Text>
      <TextInput onFocus={onInputFocus} style={s.input} value={value == null ? "" : String(value)} onChangeText={onChange} keyboardType="decimal-pad" />
    </View>
  );
}

// ── Сьогодні ────────────────────────────────────────────────────────────────
const F = {
  weight: "Вага, кг", bpSys: "Тиск верх.", bpDia: "Тиск ниж.", restingHr: "Пульс спокою",
  steps: "Кроки", sleepH: "Сон, год", waterL: "Вода, л", energy: "Енергія",
  knee: "Коліно", back: "Поперек", stomach: "Шлунок", doms: "Крепатура",
  waist: "Талія, см", chest: "Груди, см", thigh: "Стегно, см", biceps: "Біцепс, см",
};
// Самопочуття — шкали кнопками з підписами країв
const FEEL = {
  energy: ["⚡ Енергія", "energy"], knee: ["🦵 Біль у коліні", "pain"], back: ["🧍 Біль у попереку", "pain"],
  stomach: ["Біль у шлунку", "pain"], doms: ["Крепатура (м'язи болять після тренування)", "doms"],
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
              {g.key === "feel"
                ? g.fields.map((k) => <Scale key={k} s={s} label={FEEL[k][0]} scale={FEEL[k][1]} value={f[k]} onChange={(v) => setF({ ...f, [k]: v })} />)
                : (
                  <View style={s.grid}>
                    {g.fields.map((k) => <Num key={k} s={s} label={F[k]} value={f[k]} onChange={(v) => setF({ ...f, [k]: v })} />)}
                  </View>
                )}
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
function PlanCard({ s, w, onLog, onTool, checks, onCheck }) {
  const [open, setOpen] = useState(null);
  const [details, setDetails] = useState(false);
  const meta = [w.minutes && `~${w.minutes} хв`, w.place, w.items.length && `вправ: ${w.items.length}`].filter(Boolean).join(" · ");
  const key = (i) => `w:${w.key}:${i}`;
  const doneN = w.items.filter((_, i) => checks.includes(key(i))).length;
  const all = w.items.length > 0 && doneN === w.items.length;
  return (
    <View style={s.card}>
      <Text style={s.h}>{w.title}</Text>
      {!!meta && <Text style={s.dim}>{meta}</Text>}
      {w.items.length > 0 && <Text style={{ color: all ? "#22c55e" : "#9ca3af", fontWeight: "600" }}>{all ? "✓ усе зроблено" : `${doneN}/${w.items.length} зроблено`}</Text>}
      {!!w.note && <Text style={s.amber}>{w.note}</Text>}
      {details && !!w.warmup && <Text style={s.dim}>🔥 {w.warmup}</Text>}
      {w.items.map((it, i) => {
        const on = checks.includes(key(i));
        return (
          <View key={i} style={{ borderTopWidth: 1, borderTopColor: "#374151", paddingTop: 5, flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
            <CheckBox s={s} on={on} label={`${it.name}: зроблено`} onPress={() => onCheck(key(i), !on)} />
            <TouchableOpacity style={{ flex: 1 }} onPress={() => setOpen(open === i ? null : i)}>
              <Text style={[s.t, { color: "#fff" }, on && s.doneText]} numberOfLines={open === i ? undefined : 2}>{i + 1}. {it.name}  <Text style={s.blue}>{it.dose}</Text></Text>
              {open !== i && !!it.anim && <Text style={[s.dim, { color: "#93c5fd" }]}>▶ як робити</Text>}
              {open === i && <ExAnim src={it.anim} />}
              {open === i && <Text style={s.dim}>{it.rest ? `відпочинок ${it.rest}\n` : ""}{it.how}{"\n"}{it.tags.map((t) => TAGS[t]).join(" · ")}</Text>}
            </TouchableOpacity>
            {!!it.tool && <ToolBtn s={s} onPress={() => onTool(toolPreset(it.tool, it.name, { workout: w }))} />}
          </View>
        );
      })}
      {details && !!w.cooldown && <Text style={s.dim}>🧊 {w.cooldown}</Text>}
      <View style={s.row}>
        {w.key !== "rest" && <TouchableOpacity style={s.btn} onPress={() => onLog(w)}><Text style={s.btnText}>✍️ Записати</Text></TouchableOpacity>}
        {w.timer && <TouchableOpacity style={s.ghost} onPress={() => onTool({ mode: "intervals", opts: w.timer, name: w.title, ctx: { daily: true } })}><Text style={s.ghostText}>⏱ Таймер</Text></TouchableOpacity>}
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

// Пункти щоденного мінімуму з відмітками: зарядка (m:<id>), кроки, заміри (measure:<n>).
function dailyItems(plan) {
  const d = plan.daily;
  return [
    ...d.morning.map((m, i) => ({ key: d.morningEx?.[i] ? `m:${d.morningEx[i]}` : `measure:${50 + i}`, text: m, ex: d.morningEx?.[i], tool: d.morningTools?.[i] })),
    { key: "steps", text: `👣 Кроки ≥ ${d.stepsGoal}` },
    ...d.measure.map((m, i) => ({ key: `measure:${i}`, text: `📋 ${m}` })),
  ];
}

function DailyMin({ s, plan, onCheck, onTool }) {
  const items = dailyItems(plan);
  const checks = plan.checks || [];
  const d = plan.day || {};
  const stepsOk = d.steps != null && d.steps >= plan.daily.stepsGoal;
  const isDone = (it) => checks.includes(it.key) || (it.key === "steps" && stepsOk);
  const doneN = items.filter(isDone).length;
  const all = doneN === items.length;
  const [open, setOpen] = useState(!all);
  const [show, setShow] = useState(null);
  useEffect(() => { if (all) setOpen(false); }, [all]);
  const mN = items.filter((it) => it.key.startsWith("m:")).length;
  const mDone = items.filter((it) => it.key.startsWith("m:") && isDone(it)).length;
  const sum = `${all ? "✓ усе зроблено" : `${doneN}/${items.length} зроблено`} · зарядка ${mDone}/${mN} · 👣 ${d.steps ?? "—"}/${plan.daily.stepsGoal}`;
  return (
    <View style={s.card}>
      <Fold s={s} title="☀️ Щоденний мінімум" summary={sum} open={open} onToggle={() => setOpen(!open)} />
      {open && (
        <>
          <Text style={s.dim}>{doneN}/{items.length} зроблено. Відміть усю зарядку — «Ранкова зарядка» в записі дня поставиться сама.</Text>
          {items.map((it) => {
            const on = isDone(it);
            return (
              <View key={it.key}>
                <View style={{ flexDirection: "row", gap: 8, alignItems: "center", minHeight: 36 }}>
                  <CheckBox s={s} on={on} label={`${it.text}: зроблено`} onPress={() => onCheck(it.key, !checks.includes(it.key))} />
                  {it.ex ? (
                    <TouchableOpacity style={{ flex: 1 }} onPress={() => setShow(show === it.ex ? null : it.ex)}>
                      <Text style={[s.t, on && s.doneText]}>{it.text} <Text style={s.blue}>{show === it.ex ? "▴" : "▶ як робити"}</Text></Text>
                    </TouchableOpacity>
                  ) : (
                    <Text style={[s.t, { flex: 1 }, on && s.doneText]}>{it.text}{it.key === "steps" && d.steps != null ? ` · є ${d.steps}` : ""}</Text>
                  )}
                  {!!it.tool && <ToolBtn s={s} onPress={() => onTool(toolPreset(it.tool, it.text.split(" — ")[0].replace(/^Надворі: /, ""), { daily: true }))} />}
                </View>
                {it.ex && show === it.ex && <ExAnim src={`/fitness/anim/${it.ex}.gif`} />}
              </View>
            );
          })}
        </>
      )}
    </View>
  );
}

// «🧑‍🏫 Порада тренера»: згорнута (перший рядок), торкнись — розгорнеться. «✨ Оновити» — Claude
// складає нову з твоєї динаміки за 3 тижні; зберігається лише після «Зберегти».
const fmtDM = (iso) => { const t = iso ? new Date(iso) : null; return t && !Number.isNaN(t.getTime()) ? `${String(t.getDate()).padStart(2, "0")}.${String(t.getMonth() + 1).padStart(2, "0")}` : ""; };
const COACH_BY = { ai: "Claude (кнопка)", claude: "Claude у чаті", user: "вручну" };
function CoachNote({ s, date, plan, onSaved }) {
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState(false);
  const [wish, setWish] = useState("");
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const note = plan.coachNote || "";
  const meta = [plan.coachNoteAt && `оновлено ${fmtDM(plan.coachNoteAt)}`, COACH_BY[plan.coachNoteBy]].filter(Boolean).join(" · ");
  async function make() {
    setBusy(true); setErr(""); setDraft("");
    try { setDraft((await api.fitCoachDraft(date, wish)).text || ""); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  async function save() {
    setBusy(true); setErr("");
    try { onSaved(await api.fitSaveProfile({ coachNote: draft, coachNoteBy: "ai" })); setEdit(false); setDraft(""); setWish(""); setOpen(true); Vibration.vibrate(20); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <View style={s.coach}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
        <TouchableOpacity style={{ flex: 1 }} onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel="Порада тренера">
          <Text style={[s.warnText, { fontWeight: "700" }]}>🧑‍🏫 Порада тренера {open ? "▴" : "▾"}</Text>
          {!!meta && <Text style={[s.dim, { color: "#93c5fd" }]}>{meta}</Text>}
          {!open && <Text style={s.warnText} numberOfLines={1}>{note ? note.split("\n")[0] : "Поради ще немає — натисни «Оновити»."}</Text>}
        </TouchableOpacity>
        <TouchableOpacity style={[s.toolBtn, { backgroundColor: "#1d4ed8" }]} onPress={() => { setEdit(!edit); setOpen(true); }} accessibilityLabel="Оновити пораду тренера">
          <Text style={{ color: "#fff" }}>✨ Оновити</Text>
        </TouchableOpacity>
      </View>
      {open && !!note && <Text style={[s.warnText, { marginTop: 6 }]}>{note}</Text>}
      {edit && (
        <View style={{ marginTop: 8, borderTopWidth: 1, borderTopColor: "#3b82f6", paddingTop: 8, gap: 6 }}>
          <Text style={[s.dim, { color: "#bfdbfe" }]}>Claude подивиться твої показники, тести, виконання плану й «додатково зробив» за 3 тижні та план на тиждень і складе нову пораду. Збережеться лише після «Зберегти».</Text>
          <TextInput onFocus={onInputFocus} style={[s.input, { minHeight: 44 }]} value={wish} onChangeText={setWish} maxLength={500} multiline
            placeholder="Що врахувати (необов'язково): «коліно 2/10», «більше на прес»…" placeholderTextColor="#6b7280" />
          <View style={s.row}>
            <TouchableOpacity style={[s.btn, busy && { opacity: 0.5 }]} disabled={busy} onPress={make}>
              <Text style={s.btnText}>{busy && !draft ? "Складаю… до хвилини" : draft ? "Скласти ще раз" : "Скласти пораду"}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.ghost} onPress={() => { setEdit(false); setDraft(""); setErr(""); }}><Text style={s.ghostText}>Скасувати</Text></TouchableOpacity>
          </View>
          {busy && !draft && <ActivityIndicator color="#93c5fd" />}
          {!!err && <Text style={{ color: "#fca5a5" }}>{err}</Text>}
          {!!draft && (
            <>
              <TextInput onFocus={onInputFocus} style={[s.input, { minHeight: 160, textAlignVertical: "top" }]} value={draft} onChangeText={setDraft} multiline accessibilityLabel="Чернетка поради" />
              <TouchableOpacity style={[s.btn, (busy || !draft.trim()) && { opacity: 0.5 }]} disabled={busy || !draft.trim()} onPress={save}>
                <Text style={s.btnText}>Зберегти пораду (замінить попередню)</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      )}
    </View>
  );
}

// «Додатково зробив»: підходи понад план протягом дня — вибрав вправу, вписав скільки, «Додати».
const fmtExtra = (x) => (x.sec != null ? `${x.sec} с` : `${x.reps}`);
const fmtHM = (iso) => { const t = iso ? new Date(iso) : null; return t && !Number.isNaN(t.getTime()) ? `${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}` : ""; };
function Extras({ s, date, extras, onChange }) {
  const opts = extras.options || [];
  const [ex, setEx] = useState(opts[0]?.ex || "");
  const [val, setVal] = useState("");
  const [busy, setBusy] = useState(false);
  const opt = opts.find((o) => o.ex === ex) || opts[0];
  const isSec = opt?.unit === "sec";
  async function add() {
    const v = Number(String(val).replace(",", "."));
    if (!opt || !(v > 0)) { Alert.alert("Скільки?", isSec ? "Впиши секунди" : "Впиши кількість разів"); return; }
    setBusy(true);
    try { onChange(await api.fitAddExtra({ date, ex: opt.ex, [isSec ? "sec" : "reps"]: v })); setVal(""); Vibration.vibrate(20); }
    catch (e) { Alert.alert("Не збереглось", e.message); } finally { setBusy(false); }
  }
  async function del(x) {
    try { onChange(await api.fitDeleteExtra(x._id)); } catch (e) { Alert.alert("Помилка", e.message); }
  }
  return (
    <View style={s.card}>
      <Text style={s.h}>➕ Додатково зробив <Text style={s.dim}>за бажанням, понад план</Text></Text>
      {extras.totals?.length > 0 && (
        <Text style={[s.t, { color: "#86efac" }]}>{extras.totals.map((t) => `${t.name}: ${t.sec ? `${t.sec} с` : t.reps} (${t.sets} підх.)`).join(" · ")}</Text>
      )}
      <View style={s.row}>
        {opts.map((o) => (
          <TouchableOpacity key={o.ex} style={[s.chip, opt?.ex === o.ex && s.chipOn]} onPress={() => setEx(o.ex)} accessibilityRole="radio" accessibilityState={{ selected: opt?.ex === o.ex }}>
            <Text style={s.chipText}>{o.name}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <View style={[s.row, { flexWrap: "nowrap", alignItems: "center" }]}>
        <TextInput onFocus={onInputFocus} style={[s.input, { flex: 1 }]} value={val} onChangeText={setVal} keyboardType="number-pad"
          placeholder={isSec ? "секунд" : "разів"} placeholderTextColor="#6b7280" onSubmitEditing={add} accessibilityLabel={`${opt?.name || ""}: ${isSec ? "секунд" : "разів"}`} />
        <TouchableOpacity style={[s.btn, busy && { opacity: 0.5 }]} disabled={busy} onPress={add}><Text style={s.btnText}>Додати</Text></TouchableOpacity>
      </View>
      {!!opt?.hint && <Text style={s.dim}>Орієнтир на раз: {opt.hint}, не до відмови. Видих на зусиллі, без затримки дихання.</Text>}
      {[...(extras.items || [])].reverse().map((x) => (
        <View key={x._id} style={{ flexDirection: "row", alignItems: "center", gap: 8, borderTopWidth: 1, borderTopColor: "#374151", paddingTop: 4 }}>
          <Text style={[s.dim, { width: 44 }]}>{fmtHM(x.at)}</Text>
          <Text style={[s.t, { flex: 1 }]}>{x.name}</Text>
          <Text style={s.blue}>{fmtExtra(x)}</Text>
          <TouchableOpacity onPress={() => del(x)} hitSlop={8} style={s.toolBtn} accessibilityLabel={`Видалити: ${x.name} ${fmtExtra(x)}`}><Text style={{ color: "#f87171" }}>✕</Text></TouchableOpacity>
        </View>
      ))}
    </View>
  );
}

function Today({ s, onLog, onTool, onEdit, reloadKey }) {
  const kb = useKeyboardScroll();
  const [date, setDate] = useState(kyivToday());
  const [plan, setPlan] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    setBusy(true); setErr("");
    return api.fitPlan(date).then(setPlan).catch((e) => setErr(e.message)).finally(() => setBusy(false));
  }, [date]);
  useEffect(() => { setPlan(null); load(); }, [load, reloadKey]);

  // Відмітка «зроблено»: одразу на екрані, потім на сервері (звідти — на сайт)
  async function check(key, on) {
    const prev = plan;
    setPlan({ ...plan, checks: on ? [...(plan.checks || []), key] : (plan.checks || []).filter((k) => k !== key) });
    if (on) Vibration.vibrate(20);
    try {
      const r = await api.fitSetCheck(date, key, on);
      setPlan((p) => (p && p.date === date ? { ...p, checks: r.done, ...(r.day ? { day: r.day } : {}) } : p));
    } catch (e) { setPlan(prev); Alert.alert("Не збереглось", e.message); }
  }
  function delDone(w) {
    Alert.alert("Видалити запис?", `«${TYPE_LABELS[w.type] || w.type}» за ${fmtDate(w.date)}`, [
      { text: "Скасувати", style: "cancel" },
      { text: "Видалити", style: "destructive", onPress: async () => { try { await api.fitDeleteWorkout(w._id); load(); } catch (e) { Alert.alert("Помилка", e.message); } } },
    ]);
  }

  async function swap(keys, note) {
    try { setPlan(await api.fitSetOverride(date, keys, note)); } catch (e) { Alert.alert("Помилка", e.message); }
  }

  return (
    <ScrollView contentContainerStyle={s.body} refreshControl={<RefreshControl refreshing={busy} onRefresh={load} />} {...kb}>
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
          <CoachNote key={date} s={s} date={date} plan={plan} onSaved={(p) => setPlan((x) => (x ? { ...x, coachNote: p.coachNote, coachNoteAt: p.coachNoteAt, coachNoteBy: p.coachNoteBy } : x))} />
          {warnings(plan.day).map((w) => <View key={w} style={s.warn}><Text style={s.warnText}>⛔ {w}</Text></View>)}
          {!plan.inPhase && !plan.overridden && <Text style={s.dim}>{date < plan.startsOn ? "Програма ще не почалась — сьогодні щоденний мінімум і заміри." : "На цю дату програми ще немає — попроси Claude в чаті скласти наступні тижні."}</Text>}
          {!!plan.note && <Text style={s.amber}>📌 {plan.note}{plan.overridden ? " (скориговано)" : ""}</Text>}
          {plan.workouts.map((w, i) => <PlanCard key={i} s={s} w={w} onLog={(x) => onLog(x, date)} checks={plan.checks || []} onCheck={check}
            onTool={(p) => onTool(p && { ...p, ctx: { ...p.ctx, date, ...(p.ctx?.workout ? { workout: w } : {}) } })} />)}
          {plan.workouts.some((w) => w.key === "legsB") && (
            <TouchableOpacity style={s.ghost} onPress={() => swap(plan.workouts.map((w) => (w.key === "legsB" ? "legsA" : w.key)), "мокро / холодно — Ноги А в кімнаті")}>
              <Text style={s.ghostText}>🌧 Мокро — замінити на Ноги А (кімната)</Text>
            </TouchableOpacity>
          )}
          {plan.overridden && (
            <TouchableOpacity style={s.ghost} onPress={() => swap([], "")}><Text style={s.ghostText}>↩︎ Повернути як у програмі</Text></TouchableOpacity>
          )}
          <DailyMin s={s} plan={plan} onCheck={check} onTool={(p) => onTool(p && { ...p, ctx: { ...p.ctx, date } })} />
          {!!plan.extras && <Extras key={date} s={s} date={date} extras={plan.extras} onChange={(x) => setPlan((p) => (p && p.date === date ? { ...p, extras: { ...p.extras, ...x } } : p))} />}
          <DayForm s={s} date={date} day={plan.day} onSaved={(d) => setPlan({ ...plan, day: d })} />
          {plan.done.length > 0 && (
            <View style={s.card}>
              <Text style={s.h}>✅ Виконано</Text>
              {plan.done.map((w) => <WorkoutLine key={w._id} s={s} w={w} onDelete={delDone} onEdit={onEdit} />)}
            </View>
          )}
        </>
      )}
    </ScrollView>
  );
}

// ── Запис тренування ─────────────────────────────────────────────────────────
function WorkoutLine({ s, w, onDelete, onEdit }) {
  const t = w.test || {};
  const testText = [t.pullups != null && `підтяг. ${t.pullups}`, t.pushups != null && `відтиск. ${t.pushups}`, t.plankSec != null && `планка ${t.plankSec} с`, t.burpeesSec != null && `бурпі ${t.burpeesSec} с`].filter(Boolean).join(" · ");
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: "#374151", paddingTop: 6 }}>
      <View style={[s.row, { justifyContent: "space-between" }]}>
        <Text style={s.t}><Text style={{ color: "#fff", fontWeight: "700" }}>{fmtDate(w.date)} {TYPE_LABELS[w.type] || w.type}</Text>{w.durationMin ? ` · ${w.durationMin} хв` : ""}{w.hrAvg || w.hrMax ? ` · ♥ ${w.hrAvg ?? "—"}/${w.hrMax ?? "—"}` : ""}</Text>
        <View style={[s.row, { flexWrap: "nowrap" }]}>
          {onEdit && <TouchableOpacity onPress={() => onEdit(w)} hitSlop={8} style={s.toolBtn} accessibilityLabel="Редагувати запис"><Text style={{ color: "#93c5fd" }}>✎ змінити</Text></TouchableOpacity>}
          {onDelete && <TouchableOpacity onPress={() => onDelete(w)} hitSlop={8} style={s.toolBtn} accessibilityLabel="Видалити запис"><Text style={{ color: "#f87171" }}>🗑 видалити</Text></TouchableOpacity>}
        </View>
      </View>
      {!!testText && <Text style={s.amber}>Тест: {testText}</Text>}
      {w.exercises?.length > 0 && <Text style={s.dim}>{w.exercises.map((e) => `${e.name}${e.sets?.length ? " " + e.sets.join("-") : ""}${e.holdSec?.length ? " (" + e.holdSec.join("/") + " с)" : ""}`).join(" · ")}</Text>}
      {(w.feeling != null || w.knee != null || w.back != null) && <Text style={s.dim}>{[w.feeling != null && `як пройшло ${w.feeling}/5`, w.knee != null && `коліно ${w.knee}/10`, w.back != null && `поперек ${w.back}/10`].filter(Boolean).join(" · ")}</Text>}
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
  const kb = useKeyboardScroll();
  const [f, setF] = useState(blank);
  const [formOpen, setFormOpen] = useState(!!preset);
  const [list, setList] = useState([]);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const loadList = () => api.fitWorkouts().then((l) => setList(l.slice(0, 15))).catch(() => {});
  useEffect(() => { loadList(); }, []);
  // Запис наявного тренування → у форму (редагування, PUT)
  function edit(w) {
    const str = (v) => (v == null ? "" : String(v));
    setF({
      ...blank(), _id: w._id, date: w.date, type: w.type || "other", place: w.place || "", comment: w.comment || "",
      exercises: (w.exercises || []).map((e) => ({ name: e.name, hint: "", sets: (e.sets || []).join("-"), holdSec: (e.holdSec || []).join("/"), weightKg: str(e.weightKg) })),
      durationMin: str(w.durationMin), hrAvg: str(w.hrAvg), hrMax: str(w.hrMax), knee: w.knee ?? "", back: w.back ?? "", doms: w.doms ?? "", feeling: w.feeling ?? "",
      test: { ...blank().test, ...Object.fromEntries(Object.entries(w.test || {}).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)])) },
    });
    setFormOpen(true);
    kb.ref.current?.scrollTo({ y: 0, animated: true });
  }
  useEffect(() => {
    if (!preset) return;
    if (preset.edit) { edit(preset.edit); return; }
    setF({
      ...blank(), ...preset, test: { ...blank().test, ...(preset.test || {}) },
      exercises: preset.exercises.map((e) => ({ name: e.name, hint: e.hint || "", sets: e.sets || "", holdSec: e.holdSec || "", weightKg: "" })),
    });
    setFormOpen(true);
  }, [preset]); // eslint-disable-line react-hooks/exhaustive-deps

  const isTest = f.type === "testUpper" || f.type === "testCardio";
  const setEx = (i, k, v) => setF({ ...f, exercises: f.exercises.map((x, j) => (j === i ? { ...x, [k]: v } : x)) });

  async function save() {
    if (busy.current) return; // подвійний дотик не створює двох записів
    busy.current = true; setSaving(true);
    try {
      // Попередження про дубль: такий самий тип тренування за цю дату вже є в журналі
      if (!f._id && f.type !== "other") {
        const same = (await api.fitWorkouts(f.date, f.date)).filter((x) => x.type === f.type);
        if (same.length && !(await confirmAsync("Уже є такий запис",
          `«${TYPE_LABELS[f.type] || f.type}» за ${fmtDate(f.date)} уже є в журналі${same.length > 1 ? ` (${same.length})` : ""}. Додати ще один?`, "Додати ще"))) return;
      }
      await doSave();
    } catch (e) { Alert.alert("Помилка", e.message); } finally { busy.current = false; setSaving(false); }
  }
  async function doSave() {
    const body = {
      date: f.date, type: f.type, place: f.place, comment: f.comment,
      exercises: f.exercises.filter((e) => e.name.trim()).map((e) => ({ name: e.name.trim(), sets: parseList(e.sets), holdSec: parseList(e.holdSec), weightKg: numOrNull(e.weightKg) })),
    };
    for (const k of ["durationMin", "hrAvg", "hrMax", "knee", "back", "doms", "feeling"]) body[k] = numOrNull(f[k]);
    const tv = Object.entries(f.test).filter(([, v]) => v !== "");
    if (tv.length) body.test = Object.fromEntries(tv.map(([k, v]) => [k, k === "burpeesSec" && String(v).includes(":") ? String(v).split(":").reduce((a, b) => a * 60 + Number(b), 0) : numOrNull(v)]));
    if (f._id) await api.fitUpdateWorkout(f._id, body); else await api.fitCreateWorkout(body);
    const wasEdit = !!f._id;
    setF(blank()); setFormOpen(false); loadList(); onSaved();
    Alert.alert("✅ Записано", wasEdit ? "Запис у журналі оновлено." : "Тренування збережено в журналі.");
  }
  function del(w) {
    Alert.alert("Видалити запис?", `«${TYPE_LABELS[w.type] || w.type}» за ${fmtDate(w.date)}`, [
      { text: "Скасувати", style: "cancel" },
      { text: "Видалити", style: "destructive", onPress: async () => { try { await api.fitDeleteWorkout(w._id); loadList(); onSaved(); } catch (e) { Alert.alert("Помилка", e.message); } } },
    ]);
  }

  return (
    <ScrollView contentContainerStyle={s.body} {...kb}>
      {!formOpen && (
        <>
          <TouchableOpacity style={[s.btn, { paddingVertical: 14 }]} onPress={() => setFormOpen(true)}><Text style={s.btnText}>+ Записати тренування</Text></TouchableOpacity>
          <Text style={s.dim}>Найшвидше — кнопка «✍️ Записати» на картці плану в «Сьогодні»: вправи підставляться самі.</Text>
        </>
      )}
      {formOpen && (<>
      <View style={s.card}>
        <View style={[s.row, { justifyContent: "space-between" }]}>
          <Text style={s.h}>{f._id ? "Редагувати запис" : "Тренування"}</Text>
          <TouchableOpacity onPress={() => { setFormOpen(false); setF(blank()); }}><Text style={s.dim}>✕ скасувати</Text></TouchableOpacity>
        </View>
        <View style={s.row}>
          <View style={{ width: "45%" }}><Text style={s.label} numberOfLines={1}>Дата</Text><TextInput onFocus={onInputFocus} style={s.input} value={f.date} onChangeText={(v) => setF({ ...f, date: v })} /></View>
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
              <TextInput onFocus={onInputFocus} style={[s.input, { flex: 1 }]} value={e.name} onChangeText={(v) => setEx(i, "name", v)} placeholder="Вправа" placeholderTextColor="#6b7280" />
              <TouchableOpacity onPress={() => setF({ ...f, exercises: f.exercises.filter((_, j) => j !== i) })}><Text style={{ color: "#f87171", fontSize: 18 }}>✕</Text></TouchableOpacity>
            </View>
            {!!e.hint && <Text style={s.dim}>план: {e.hint}</Text>}
            <View style={s.row}>
              <TextInput onFocus={onInputFocus} style={[s.input, { flex: 2 }]} value={e.sets} onChangeText={(v) => setEx(i, "sets", v)} placeholder="повтори" placeholderTextColor="#6b7280" keyboardType="numbers-and-punctuation" />
              <TextInput onFocus={onInputFocus} style={[s.input, { flex: 1 }]} value={e.holdSec} onChangeText={(v) => setEx(i, "holdSec", v)} placeholder="утрим. с" placeholderTextColor="#6b7280" keyboardType="numbers-and-punctuation" />
              <TextInput onFocus={onInputFocus} style={[s.input, { flex: 1 }]} value={String(e.weightKg ?? "")} onChangeText={(v) => setEx(i, "weightKg", v)} placeholder="кг" placeholderTextColor="#6b7280" keyboardType="decimal-pad" />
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
          {[["hrAvg", "Пульс сер."], ["hrMax", "Пульс макс"]].map(([k, l]) => (
            <Num key={k} s={s} label={l} value={f[k]} onChange={(v) => setF({ ...f, [k]: v })} />
          ))}
        </View>
        <Scale s={s} label="Як пройшло тренування" scale="feeling" value={f.feeling} onChange={(v) => setF({ ...f, feeling: v })} />
        <Scale s={s} label="🦵 Біль у коліні під час / після" scale="pain" value={f.knee} onChange={(v) => setF({ ...f, knee: v })} />
        <Scale s={s} label="🧍 Біль у попереку" scale="pain" value={f.back} onChange={(v) => setF({ ...f, back: v })} />
        <Scale s={s} label="Крепатура зранку (після попереднього тренування)" scale="doms" value={f.doms} onChange={(v) => setF({ ...f, doms: v })} />
        <Text style={s.label}>Коментар (що було важко / легко)</Text>
        <TextInput onFocus={onInputFocus} style={[s.input, { minHeight: 60 }]} value={f.comment} onChangeText={(v) => setF({ ...f, comment: v })} multiline />
        <TouchableOpacity style={s.btn} onPress={save} disabled={saving}>{saving ? <ActivityIndicator color="#fff" /> : <Text style={s.btnText}>Зберегти</Text>}</TouchableOpacity>
      </View>
      </>)}

      <View style={s.card}>
        <Text style={s.h}>📒 Журнал</Text>
        {list.length === 0 && <Text style={s.dim}>Ще немає записів.</Text>}
        {list.map((w) => <WorkoutLine key={w._id} s={s} w={w} onDelete={del} onEdit={edit} />)}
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
// Фази: { label, sec } — зворотний відлік; sec = null — чекаємо «Готово» (підхід, сходинка драбини).
// hold: true — утримання (у результат іде тривалість), rep: true — підхід із лічильником повторів, n — сходинка драбини.
function buildPhases(mode, o) {
  const ph = [];
  const push = (label, sec, work, extra) => ph.push({ label, sec, work: !!work, ...extra });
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
      steps.forEach((n, i) => { push(`Драбина ${l}/${o.ladders}: ${n} повт.`, null, true, { n }); if (i < steps.length - 1) push("Відпочинок", o.rest); });
      if (l < o.ladders) push("Відпочинок між драбинами", o.between);
    }
  } else if (mode === "hold") {
    // sides = 1 — на кожен бік / ногу: бік 1 → 5 с на зміну → бік 2
    for (let i = 1; i <= o.sets; i++) {
      if (o.sides) {
        push(`Утримання ${i}/${o.sets} · бік 1`, o.hold, true, { hold: true });
        push("Зміна боку", 5);
        push(`Утримання ${i}/${o.sets} · бік 2`, o.hold, true, { hold: true });
      } else push(`Утримання ${i}/${o.sets}`, o.hold, true, { hold: true });
      if (i < o.sets) push("Відпочинок", o.rest);
    }
  } else if (mode === "sets") {
    const goal = o.reps ? ` · ціль ${o.reps}${o.sides ? " на кожен бік" : ""}` : "";
    for (let i = 1; i <= o.sets; i++) { push(`Підхід ${i}/${o.sets}${goal}`, null, true, { rep: true }); if (i < o.sets) push("Відпочинок", o.rest); }
  } else if (mode === "box") {
    for (let r = 1; r <= o.rounds; r++) { push(`Бокс з тінню ${r}/${o.rounds}`, o.work, true); if (r < o.rounds) push("Відпочинок", o.rest); }
  }
  return ph;
}
const MODES = {
  intervals: { label: "Кола 40/20", fields: { work: 40, rest: 20, perRound: 5, rounds: 3, roundRest: 90 } },
  sets: { label: "Підходи", fields: { sets: 5, rest: 150, reps: 0, sides: 0 } },
  hold: { label: "Утримання", fields: { hold: 45, sets: 3, rest: 60, sides: 0 } },
  stopwatch: { label: "Секундомір", fields: {} },
  ladder: { label: "Драбина", fields: { from: 1, top: 3, down: 0, ladders: 3, rest: 40, between: 120 } },
  box: { label: "Бокс", fields: { work: 120, rest: 60, rounds: 3 } },
  tabata: { label: "Табата", fields: {} },
  emom: { label: "EMOM", fields: { minutes: 10, reps: 5 } },
};
const FL = { work: "Робота, с", rest: "Відпочинок, с", perRound: "Вправ у раунді", rounds: "Раундів", roundRest: "Між раундами, с",
  from: "Від", top: "До (N)", down: "Назад 0/1", ladders: "Драбин", between: "Між драбинами, с", sets: "Підходів", hold: "Утримання, с",
  minutes: "Хвилин", reps: "Повторів (ціль)", sides: "На кожен бік 0/1" };

// Інструмент заміру вправи (з сервера: item.tool) → пресет таймера
function toolPreset(tool, name, ctx) {
  if (!tool) return null;
  const base = { name, ctx };
  if (tool.kind === "stopwatch") return { ...base, mode: "stopwatch", opts: {} };
  if (tool.kind === "hold") return { ...base, mode: "hold", opts: { hold: tool.sec, sets: tool.sets, rest: tool.rest, sides: tool.sides ? 1 : 0 } };
  if (tool.kind === "ladder") return { ...base, mode: "ladder", opts: { ladders: tool.ladders, rest: tool.rest, between: tool.between } };
  return { ...base, mode: "sets", opts: { sets: tool.sets, rest: tool.rest, reps: tool.reps || 0, sides: tool.sides ? 1 : 0 } };
}

// Екран не гасне, поки йде таймер. Модуль ExpoKeepAwake є в складі expo; якщо в зібраному
// застосунку його немає — просто без цього (не падаємо).
const KeepAwakeNative = (() => { try { return requireOptionalNativeModule("ExpoKeepAwake"); } catch { return null; } })();
const KA_TAG = "fitness-timer";
function keepAwake(on) {
  try { Promise.resolve(on ? KeepAwakeNative?.activate?.(KA_TAG) : KeepAwakeNative?.deactivate?.(KA_TAG)).catch(() => {}); } catch { /* */ }
}
const fmtSec = (x) => `${Math.floor(x / 60)}:${String(Math.floor(x) % 60).padStart(2, "0")}`;
const fmtMs = (ms) => { const t = Math.floor(ms / 100); const sec = Math.floor(t / 10); return `${fmtSec(sec)}.${t % 10}`; };

// Підсумок заміру + «Записати в журнал»
function ResultCard({ s, res, canRecord, onRecord, onClose }) {
  const parts = [res.sets?.length && `повтори: ${res.sets.join("-")}`, res.holdSec?.length && `утримання: ${res.holdSec.join("/")} с`,
    res.totalSec != null && `час: ${fmtSec(res.totalSec)}`].filter(Boolean);
  return (
    <View style={s.card}>
      <Text style={s.h}>✅ {res.name || "Готово"}</Text>
      <Text style={s.t}>{parts.length ? parts.join(" · ") : "Без результатів (нічого не відмічено)"}</Text>
      <View style={s.row}>
        {canRecord && parts.length > 0 && <TouchableOpacity style={s.btn} onPress={() => onRecord(res)}><Text style={s.btnText}>✍️ Записати в журнал</Text></TouchableOpacity>}
        <TouchableOpacity style={s.ghost} onPress={onClose}><Text style={s.ghostText}>Закрити</Text></TouchableOpacity>
      </View>
      {canRecord && <Text style={s.dim}>Результат підставиться у форму запису (тренування з плану — разом з іншими виміряними вправами).</Text>}
    </View>
  );
}

function Stopwatch({ s, name, canRecord, onRecord }) {
  const [run, setRun] = useState(false);
  const [acc, setAcc] = useState(0);
  const [since, setSince] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [laps, setLaps] = useState([]);
  const [res, setRes] = useState(null);
  useEffect(() => { if (!run) return; const t = setInterval(() => setNow(Date.now()), 100); return () => clearInterval(t); }, [run]);
  useEffect(() => { keepAwake(run); }, [run]);
  useEffect(() => () => keepAwake(false), []);
  const ms = acc + (run ? now - since : 0);
  function toggle() {
    if (run) { setAcc(ms); setRun(false); }
    else { setSince(Date.now()); setNow(Date.now()); setRun(true); Vibration.vibrate(80); }
  }
  if (res) return <ResultCard s={s} res={res} canRecord={canRecord} onRecord={onRecord} onClose={() => { setRes(null); setAcc(0); setLaps([]); }} />;
  return (
    <View style={[s.card, { alignItems: "stretch" }]}>
      <Text style={s.big}>{fmtMs(ms)}</Text>
      <View style={[s.row, { justifyContent: "center" }]}>
        <TouchableOpacity style={[s.btn, { paddingHorizontal: 24, paddingVertical: 16 }]} onPress={toggle}><Text style={[s.btnText, { fontSize: 18 }]}>{run ? "⏸ Пауза" : ms ? "▶ Далі" : "▶ Старт"}</Text></TouchableOpacity>
        <TouchableOpacity style={[s.ghost, { paddingVertical: 16 }]} disabled={!ms} onPress={() => setLaps([...laps, ms])}><Text style={s.ghostText}>🏁 Коло</Text></TouchableOpacity>
        {!run && ms > 0 && <TouchableOpacity style={[s.ghost, { paddingVertical: 16 }]} onPress={() => { setAcc(0); setLaps([]); }}><Text style={s.ghostText}>↺</Text></TouchableOpacity>}
      </View>
      {laps.map((l, i) => <Text key={i} style={s.t}>Коло {i + 1}: {fmtMs(l - (laps[i - 1] || 0))}  <Text style={s.dim}>({fmtMs(l)})</Text></Text>)}
      {!run && ms > 0 && (
        <TouchableOpacity style={s.ghost} onPress={() => setRes({ name, totalSec: Math.round(ms / 1000), holdSec: [Math.round(ms / 1000)], sets: [] })}>
          <Text style={s.ghostText}>✓ Завершити й показати результат</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

function Timer({ s, preset, onRecord }) {
  const kb = useKeyboardScroll();
  const [mode, setMode] = useState(preset?.mode || "intervals");
  const [opts, setOpts] = useState(() => ({ ...MODES[preset?.mode || "intervals"].fields, ...(preset?.opts || {}) }));
  const [phases, setPhases] = useState(null);
  const [idx, setIdx] = useState(0);
  const [left, setLeft] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reps, setReps] = useState(0);
  const [res, setRes] = useState(null);
  const endAt = useRef(0);
  const lastLeft = useRef(0);
  const out = useRef({ sets: [], holdSec: [] });

  useEffect(() => {
    if (preset) { setMode(preset.mode); setOpts({ ...MODES[preset.mode].fields, ...preset.opts }); setPhases(null); setRes(null); }
  }, [preset]);
  useEffect(() => { keepAwake(!!phases); }, [phases]);
  useEffect(() => () => keepAwake(false), []);
  const cur = phases?.[idx];
  const name = preset?.name || "";
  const canRecord = !!name && !preset?.ctx?.daily && !!onRecord;

  // Результат фази, з якої йдемо: утримання — скільки простояв, підхід — скільки повторів
  function record(ph, repsNow) {
    if (!ph?.work) return;
    if (ph.hold && ph.sec != null) { const t = ph.sec - lastLeft.current; if (t > 0) out.current.holdSec.push(t); }
    else if (ph.rep) { const n = repsNow || opts.reps || 0; if (n > 0) out.current.sets.push(n); }
    else if (ph.n) out.current.sets.push(ph.n);
  }
  function finish() {
    Vibration.vibrate([0, 600, 200, 600]);
    setPhases(null);
    const r = { name, sets: out.current.sets, holdSec: out.current.holdSec };
    if (r.sets.length || r.holdSec.length || name) setRes(r);
  }
  function startPhase(i, list) {
    if (i >= list.length) { finish(); return; }
    setIdx(i); setReps(0);
    const sec = list[i].sec;
    endAt.current = sec != null ? Date.now() + sec * 1000 : 0;
    setLeft(sec ?? 0);
    lastLeft.current = sec ?? 0;
    Vibration.vibrate(list[i].work ? [0, 400] : [0, 150, 100, 150]);
  }
  function advance() { record(cur, reps); startPhase(idx + 1, phases); }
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
      if (l <= 0) { clearInterval(t); record(cur, 0); startPhase(idx + 1, phases); }
    }, 250);
    return () => clearInterval(t);
  }, [cur, paused, idx, phases]); // eslint-disable-line react-hooks/exhaustive-deps

  function togglePause() {
    if (paused) endAt.current = Date.now() + left * 1000;
    setPaused(!paused);
  }
  function start() {
    const list = buildPhases(mode, opts);
    if (!list.length) return;
    out.current = { sets: [], holdSec: [] };
    setRes(null); setPaused(false); setPhases(list); startPhase(0, list);
  }
  function stop() { record(cur, reps); finish(); }

  if (phases && cur) {
    return (
      <View style={[s.body, { flex: 1, justifyContent: "center", backgroundColor: cur.work ? "#14532d" : "#1e3a8a" }]}>
        {!!name && <Text style={[s.dim, { textAlign: "center", color: "#e5e7eb" }]}>{name}</Text>}
        <Text style={[s.h, { textAlign: "center" }]}>{cur.label}</Text>
        {cur.sec != null && <Text style={s.big}>{fmtSec(left)}</Text>}
        {cur.sec == null && cur.rep && (
          <>
            <TouchableOpacity style={[s.btn, { paddingVertical: 34, backgroundColor: "#15803d" }]} onPress={() => { setReps(reps + 1); Vibration.vibrate(30); }} accessibilityLabel="Плюс один повтор">
              <Text style={[s.btnText, { fontSize: 44 }]}>{reps}</Text>
              <Text style={s.btnText}>дотик = +1 повтор</Text>
            </TouchableOpacity>
            <View style={[s.row, { justifyContent: "center" }]}>
              <TouchableOpacity style={s.ghost} onPress={() => setReps(Math.max(0, reps - 1))}><Text style={s.ghostText}>−1</Text></TouchableOpacity>
              <TouchableOpacity style={[s.btn, { backgroundColor: "#16a34a" }]} onPress={advance}><Text style={s.btnText}>Підхід готово ✓</Text></TouchableOpacity>
            </View>
            {!reps && !!opts.reps && <Text style={[s.dim, { textAlign: "center", color: "#e5e7eb" }]}>Не рахував — запишеться ціль {opts.reps}</Text>}
          </>
        )}
        {cur.sec == null && !cur.rep && <TouchableOpacity style={[s.btn, { paddingVertical: 36, backgroundColor: "#16a34a" }]} onPress={advance}><Text style={[s.btnText, { fontSize: 28 }]}>Готово ✓</Text></TouchableOpacity>}
        <Text style={[s.t, { textAlign: "center" }]}>Далі: {phases[idx + 1]?.label || "кінець"}</Text>
        <View style={[s.row, { justifyContent: "center" }]}>
          {cur.sec != null && <TouchableOpacity style={s.ghost} onPress={togglePause}><Text style={s.ghostText}>{paused ? "▶ Далі" : "⏸ Пауза"}</Text></TouchableOpacity>}
          <TouchableOpacity style={s.ghost} onPress={advance}><Text style={s.ghostText}>⏭</Text></TouchableOpacity>
          <TouchableOpacity style={[s.ghost, { backgroundColor: "#b91c1c" }]} onPress={stop}><Text style={s.ghostText}>⏹ Стоп</Text></TouchableOpacity>
        </View>
        <Text style={[s.dim, { textAlign: "center" }]}>{idx + 1} / {phases.length} · екран не гасне</Text>
      </View>
    );
  }
  return (
    <ScrollView contentContainerStyle={s.body} {...kb}>
      {!!name && <Text style={s.h}>⏱ {name}</Text>}
      {res && <ResultCard s={s} res={res} canRecord={canRecord} onRecord={onRecord} onClose={() => setRes(null)} />}
      <View style={s.row}>
        {Object.entries(MODES).map(([k, m]) => (
          <TouchableOpacity key={k} style={[s.chip, mode === k && s.chipOn]} onPress={() => { setMode(k); setOpts(m.fields); setRes(null); }}><Text style={s.chipText}>{m.label}</Text></TouchableOpacity>
        ))}
      </View>
      {mode === "stopwatch" ? <Stopwatch key={name} s={s} name={name} canRecord={canRecord} onRecord={onRecord} /> : (
        <>
          <View style={s.grid}>
            {Object.keys(MODES[mode].fields).map((k) => (
              <Num key={k} s={s} label={FL[k]} value={opts[k]} onChange={(v) => setOpts({ ...opts, [k]: Number(v) || 0 })} />
            ))}
          </View>
          <TouchableOpacity style={[s.btn, { paddingVertical: 16 }]} onPress={start}><Text style={[s.btnText, { fontSize: 20 }]}>▶ Старт</Text></TouchableOpacity>
          <Text style={s.dim}>Вібрація на початку кожної фази й за 3 с до кінця; екран не гасне, поки йде таймер. «Підходи» — лічильник повторів дотиком і відпочинок між підходами.</Text>
        </>
      )}
    </ScrollView>
  );
}

// ── Вправи й інформація ──────────────────────────────────────────────────────
function Library({ s, library, onTool }) {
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
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <TouchableOpacity onPress={() => setShow(show === e.id ? null : e.id)} style={{ minHeight: 36, justifyContent: "center", flex: 1 }}>
              <Text style={[s.t, { color: "#fff", fontWeight: "700" }]}>{e.name} <Text style={s.blue}>{show === e.id ? "▴" : "▶"}</Text></Text>
            </TouchableOpacity>
            {!!e.tool && <ToolBtn s={s} onPress={() => onTool(toolPreset(e.tool, e.name, {}))} />}
          </View>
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
  const kb = useKeyboardScroll();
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
    <ScrollView contentContainerStyle={s.body} {...kb}>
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
            <TextInput onFocus={onInputFocus} style={[s.input, { width: 80 }]} value={`${String(r.hour).padStart(2, "0")}:${String(r.minute).padStart(2, "0")}`}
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
  // Виміряне таймером за сесію: назва вправи → { sets, holdSec, totalSec } (для «Записати в журнал»)
  const [measured, setMeasured] = useState({});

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

  function logFromPlan(w, date, m = measured) {
    const place = /подвір/.test(w.place) ? "подвір'я" : /кімнат/.test(w.place) ? "кімната" : "";
    const exercises = w.items.filter((i) => i.ex !== "walk_z2").map((i) => {
      const r = m[i.name];
      return { name: i.name, hint: i.dose, sets: r?.sets?.length ? r.sets.join("-") : "", holdSec: r?.holdSec?.length ? r.holdSec.join("/") : "" };
    });
    // Тести: виміряне таймером одразу в результати тесту
    const byEx = (id) => { const it = w.items.find((i) => i.ex === id); return it ? m[it.name] : null; };
    const test = {};
    if (w.test === "upper") {
      const pu = byEx("pullup"), ps = byEx("pushup"), pl = byEx("plank");
      if (pu?.sets?.length) test.pullups = Math.max(...pu.sets);
      if (ps?.sets?.length) test.pushups = Math.max(...ps.sets);
      if (pl) test.plankSec = pl.totalSec ?? (pl.holdSec?.length ? Math.max(...pl.holdSec) : undefined);
    }
    if (w.test === "cardio") { const b = byEx("burpee_step"); if (b?.totalSec) test.burpeesSec = b.totalSec; }
    for (const k of Object.keys(test)) if (test[k] == null) delete test[k];
    setLogPreset({ date, type: w.key, place, exercises, test });
    setSection("log");
  }
  function openTool(p) { if (!p) return; setTimerPreset({ ...p }); setSection("timer"); }
  // «Записати в журнал» з таймера: вправа плану → форма тренування з усіма виміряними вправами
  function recordMeasured(res) {
    const m = { ...measured, [res.name]: res };
    setMeasured(m);
    const ctx = timerPreset?.ctx || {};
    if (ctx.workout) { logFromPlan(ctx.workout, ctx.date || kyivToday(), m); return; }
    setLogPreset({ date: ctx.date || kyivToday(), type: "other", exercises: [{ name: res.name, sets: res.sets?.join("-") || "", holdSec: res.holdSec?.join("/") || "" }] });
    setSection("log");
  }

  const seg = SECTIONS.some(([k]) => k === section) ? section : "more";

  return (
    <KeyboardAvoidingView style={s.container} behavior="padding">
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
      {section === "today" && <Today s={s} reloadKey={reloadKey} onLog={(w, d) => logFromPlan(w, d)} onTool={openTool} onEdit={(w) => { setLogPreset({ edit: w }); setSection("log"); }} />}
      {section === "log" && <LogForm s={s} preset={logPreset} library={library} onSaved={() => { setLogPreset(null); setMeasured({}); setReloadKey((k) => k + 1); }} />}
      {section === "progress" && <Progress s={s} reloadKey={reloadKey} />}
      {section === "timer" && <Timer s={s} preset={timerPreset} onRecord={recordMeasured} />}
      {section === "library" && <Library s={s} library={library} onTool={openTool} />}
      {section === "remind" && <Reminders s={s} />}
    </KeyboardAvoidingView>
  );
}

// Помилка рендеру у вкладці → повідомлення з «Спробувати ще», а не закриття всього застосунку
// (expo-router підхоплює експорт ErrorBoundary з файла маршруту). 1.4.0 падав на «Форма» саме так.
export function ErrorBoundary({ error, retry }) {
  return (
    <View style={{ flex: 1, backgroundColor: "#111827", padding: 20, justifyContent: "center", gap: 12 }}>
      <Text style={{ color: "#f87171", fontSize: 18, fontWeight: "700" }}>«Форма» не відкрилась</Text>
      <Text style={{ color: "#d1d5db" }} selectable>{String(error?.message || error)}</Text>
      <TouchableOpacity onPress={retry} style={{ backgroundColor: "#1d4ed8", padding: 12, borderRadius: 10, alignItems: "center" }}>
        <Text style={{ color: "#fff", fontWeight: "700" }}>Спробувати ще</Text>
      </TouchableOpacity>
    </View>
  );
}
