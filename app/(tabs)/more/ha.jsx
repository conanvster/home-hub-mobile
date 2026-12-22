import { useEffect, useState, useCallback } from "react";
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  Switch, RefreshControl, Image, ActivityIndicator,
} from "react-native";
import { ScreenHeader } from "../../../src/components/ui";
import { api } from "../../../src/services/api";
import { usePolling } from "../../../src/hooks/usePolling";
import { useSettingsStore } from "../../../src/store/useSettingsStore";

const DEVICE_CLASS_ICON = {
  temperature: "🌡️", humidity: "💧", carbon_dioxide: "🫁",
  motion: "👁️", door: "🚪", window: "🪟", battery: "🔋",
  power: "⚡", energy: "📊", voltage: "🔌", illuminance: "☀️", pressure: "🌬️",
};

function entityIcon(state) {
  const dc = state.attributes?.device_class;
  if (dc && DEVICE_CLASS_ICON[dc]) return DEVICE_CLASS_ICON[dc];
  if (state.entity_id.startsWith("light.")) return "💡";
  if (state.entity_id.startsWith("switch.")) return "🔌";
  if (state.entity_id.startsWith("camera.")) return "📷";
  if (state.entity_id.startsWith("automation.")) return "⚙️";
  return "📡";
}

// Пристрій, якого вже немає або який не відповідає: не показуємо — мертві камери motionEye,
// розібрані ESP, вимкнені розетки лише захаращували екран (22.12.2026).
const DEAD = ["unavailable", "unknown"];
const isAlive = (st) => st && !DEAD.includes(st.state);

function friendlyName(state) {
  return state.attributes?.friendly_name || state.entity_id;
}

// ── Секція ────────────────────────────────────────────────────
function Section({ title, children, count, defaultOpen = true }) {
  const [open, setOpen] = useState(defaultOpen);
  if (count === 0) return null;
  return (
    <View style={s.section}>
      <TouchableOpacity style={s.sectionHeader} onPress={() => setOpen((v) => !v)}>
        <Text style={s.sectionArrow}>{open ? "▼" : "▶"}</Text>
        <Text style={s.sectionTitle}>{title}</Text>
        <View style={s.badge}><Text style={s.badgeText}>{count}</Text></View>
      </TouchableOpacity>
      {open && children}
    </View>
  );
}

// ── Камера ────────────────────────────────────────────────────
function CameraCard({ state, ts, localUrl, ct }) {
  const src = `${localUrl}/api/ha/camera/${state.entity_id}?t=${ts}&ct=${encodeURIComponent(ct || "")}`;
  return (
    <View style={s.cameraCard}>
      <Image
        source={{ uri: src }}
        style={s.cameraImg}
        resizeMode="cover"
      />
      <Text style={s.cameraLabel}>📷 {friendlyName(state)}</Text>
    </View>
  );
}

// ── Toggle ────────────────────────────────────────────────────
function ToggleCard({ state, onToggle, toggling }) {
  const isOn = state.state === "on";
  return (
    <View style={[s.toggleCard, isOn && s.toggleCardOn]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1 }}>
        <Text style={{ fontSize: 22, opacity: isOn ? 1 : 0.4 }}>{entityIcon(state)}</Text>
        <View style={{ flex: 1 }}>
          <Text style={s.entityName} numberOfLines={1}>{friendlyName(state)}</Text>
          <Text style={[s.entityState, { color: isOn ? "#facc15" : "#6b7280" }]}>
            {isOn ? "Увімкнено" : "Вимкнено"}
          </Text>
        </View>
      </View>
      <Switch
        value={isOn}
        onValueChange={() => onToggle(state)}
        disabled={toggling}
        trackColor={{ false: "#4b5563", true: "#ca8a04" }}
        thumbColor="#fff"
      />
    </View>
  );
}

// ── Сенсор ────────────────────────────────────────────────────
function SensorCard({ state }) {
  const value = state.state;
  const unit = state.attributes?.unit_of_measurement || "";
  return (
    <View style={s.sensorCard}>
      <Text style={{ fontSize: 26 }}>{entityIcon(state)}</Text>
      <Text style={s.sensorLabel} numberOfLines={1}>{friendlyName(state)}</Text>
      <Text style={s.sensorValue}>
        {isNaN(value) ? value : parseFloat(value).toFixed(1)}
        <Text style={s.sensorUnit}> {unit}</Text>
      </Text>
    </View>
  );
}

// ── Автоматизація ─────────────────────────────────────────────
function AutomationCard({ state, onTrigger, triggering }) {
  const isOn = state.state === "on";
  return (
    <View style={s.autoCard}>
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={s.entityName} numberOfLines={1}>{friendlyName(state)}</Text>
          <View style={[s.badge, { backgroundColor: isOn ? "#14532d" : "#374151" }]}>
            <Text style={[s.badgeText, { color: isOn ? "#86efac" : "#9ca3af" }]}>
              {isOn ? "увімк" : "вимк"}
            </Text>
          </View>
        </View>
      </View>
      <TouchableOpacity
        style={[s.triggerBtn, triggering && { opacity: 0.5 }]}
        onPress={() => onTrigger(state)}
        disabled={triggering}
      >
        <Text style={{ color: "#fff", fontSize: 13 }}>▶</Text>
      </TouchableOpacity>
    </View>
  );
}

// ── Головний екран ────────────────────────────────────────────
export default function HAScreen() {
  const localUrl = useSettingsStore((s) => s.localUrl);
  const localOnline = useSettingsStore((s) => s.localOnline);
  const [states, setStates] = useState([]);
  const [dashboard, setDashboard] = useState(null);
  const [camToken, setCamToken] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [toggling, setToggling] = useState(null);
  const [triggering, setTriggering] = useState(null);
  const [camTs, setCamTs] = useState(Date.now());

  const fetchStates = useCallback(async () => {
    try {
      const [data, dash] = await Promise.all([
        api.haStates(),
        api.haDashboard().catch(() => null), // без дашборду — просто всі живі пристрої
      ]);
      setStates(data);
      if (dash) setDashboard(dash);
      if (!camToken) api.haCameraToken().then((r) => setCamToken(r.token)).catch(() => {});
      setError(null);
    } catch (err) {
      if (!err?.sessionExpired) setError(err.network ? "Немає зв'язку з домашнім сервером" : err.message);
      throw err;
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [camToken]);
  const load = useCallback(() => fetchStates().catch(() => {}), [fetchStates]);

  // не опитувати, якщо сервер офлайн; помилки — з бекофом, без спаму в журнал
  usePolling(fetchStates, 10000, { enabled: localOnline !== false, label: "Дім" });
  usePolling(async () => setCamTs(Date.now()), 5000, { enabled: localOnline !== false, label: "Камери" });

  async function toggle(state) {
    setToggling(state.entity_id);
    try {
      await api.haService("homeassistant", "toggle", { entity_id: state.entity_id });
      await load();
    } finally {
      setToggling(null);
    }
  }

  async function triggerAuto(state) {
    setTriggering(state.entity_id);
    try {
      await api.haService("automation", "trigger", { entity_id: state.entity_id });
    } finally {
      setTriggering(null);
    }
  }

  const byId = new Map(states.map((x) => [x.entity_id, x]));
  const alive = states.filter(isAlive);
  // Камера мертва → її перемикачі (motion detection, movies…) теж прибираємо
  const deadCams = new Set(states.filter((x) => x.entity_id.startsWith("camera.") && !isAlive(x))
    .map((x) => x.entity_id.slice(7)));
  const ofDeadCam = (x) => [...deadCams].some((c) => x.entity_id.startsWith(`switch.${c}_`));

  const cameras = alive.filter((x) => x.entity_id.startsWith("camera."));
  const electric = alive.filter((x) => /^(light|switch)\./.test(x.entity_id) && !ofDeadCam(x));
  const sensors = alive.filter((x) => x.entity_id.startsWith("sensor.") &&
    x.attributes?.device_class && x.attributes.device_class !== "timestamp");
  const automations = alive.filter((x) => x.entity_id.startsWith("automation."));

  // Головне — блоки, складені на сайті (/ha): лише живі пристрої з них
  const blocks = (dashboard?.containers || [])
    .map((c) => ({ ...c, items: (c.entities || []).map((id) => byId.get(id)).filter(isAlive) }))
    .filter((c) => c.items.length);
  const hasBlocks = blocks.length > 0;
  const renderItem = (x) => (/^(light|switch)\./.test(x.entity_id)
    ? <ToggleCard key={x.entity_id} state={x} onToggle={toggle} toggling={toggling === x.entity_id} />
    : x.entity_id.startsWith("automation.")
      ? <AutomationCard key={x.entity_id} state={x} onTrigger={triggerAuto} triggering={triggering === x.entity_id} />
      : <SensorCard key={x.entity_id} state={x} />);

  return (
    <View style={s.container}>
      <ScreenHeader title="Дім" back right={<>
          {loading && !refreshing && <ActivityIndicator size="small" color="#3b82f6" />}
        </>} />

      <ScrollView
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor="#3b82f6" />}
        contentContainerStyle={{ padding: 16, gap: 16 }}
      >
        {localOnline === false && (
          <View style={s.offlineBanner}>
            <Text style={s.offlineText}>📡 Локальний сервер недоступний</Text>
            <Text style={s.offlineHint}>Перевірте Wi-Fi або адресу сервера в налаштуваннях</Text>
          </View>
        )}
        {error && localOnline !== false && <Text style={s.error}>❌ {error}</Text>}

        {/* Блоки з сайту */}
        {blocks.map((c) => (
          <Section key={c.id} title={c.name} count={c.items.length}>
            <View style={s.sensorGrid}>{c.items.map(renderItem)}</View>
          </Section>
        ))}

        {/* Камери */}
        <Section title="📷 Камери" count={camToken ? cameras.length : 0}>
          {cameras.map((state) => (
            <CameraCard key={state.entity_id} state={state} ts={camTs} localUrl={localUrl} ct={camToken} />
          ))}
        </Section>

        {/* Електрика */}
        <Section title={hasBlocks ? "⚡ Усі перемикачі" : "⚡ Електрика"} count={electric.length} defaultOpen={!hasBlocks}>
          {electric.map((state) => (
            <ToggleCard
              key={state.entity_id}
              state={state}
              onToggle={toggle}
              toggling={toggling === state.entity_id}
            />
          ))}
        </Section>

        {/* Клімат */}
        <Section title={hasBlocks ? "🌡️ Усі сенсори" : "🌡️ Клімат і сенсори"} count={sensors.length} defaultOpen={!hasBlocks}>
          <View style={s.sensorGrid}>
            {sensors.map((state) => (
              <SensorCard key={state.entity_id} state={state} />
            ))}
          </View>
        </Section>

        {/* Автоматизації */}
        <Section title="⚙️ Автоматизації" count={automations.length} defaultOpen={!hasBlocks}>
          {automations.map((state) => (
            <AutomationCard
              key={state.entity_id}
              state={state}
              onTrigger={triggerAuto}
              triggering={triggering === state.entity_id}
            />
          ))}
        </Section>

        {!loading && !error && states.length === 0 && (
          <Text style={s.empty}>Немає entities в Home Assistant</Text>
        )}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#111827" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: "#374151" },
  headerTitle: { fontSize: 18, fontWeight: "700", color: "#fff" },
  error: { color: "#f87171", backgroundColor: "#7f1d1d44", padding: 12, borderRadius: 10, fontSize: 13 },
  offlineBanner: { backgroundColor: "#1c1f2e", borderRadius: 12, padding: 16, borderWidth: 1, borderColor: "#374151", alignItems: "center", gap: 4 },
  offlineText: { color: "#f59e0b", fontSize: 15, fontWeight: "600" },
  offlineHint: { color: "#6b7280", fontSize: 12 },
  empty: { color: "#6b7280", textAlign: "center", marginTop: 40, fontSize: 14 },

  // Section
  section: { gap: 8 },
  sectionHeader: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 },
  sectionArrow: { color: "#6b7280", fontSize: 11 },
  sectionTitle: { color: "#fff", fontWeight: "600", fontSize: 15, flex: 1 },
  badge: { backgroundColor: "#374151", borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 },
  badgeText: { color: "#9ca3af", fontSize: 11 },

  // Camera
  cameraCard: { backgroundColor: "#1f2937", borderRadius: 12, overflow: "hidden", marginBottom: 4, borderWidth: 1, borderColor: "#374151" },
  cameraImg: { width: "100%", aspectRatio: 16 / 9, backgroundColor: "#000" },
  cameraLabel: { color: "#fff", fontSize: 13, padding: 8 },

  // Toggle
  toggleCard: { width: "100%", backgroundColor: "#1f2937", borderRadius: 12, padding: 14, flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: "#374151", marginBottom: 4 },
  toggleCardOn: { borderColor: "#854d0e" },
  entityName: { color: "#fff", fontSize: 14, fontWeight: "500" },
  entityState: { fontSize: 12, marginTop: 2 },

  // Sensor
  sensorGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  sensorCard: { backgroundColor: "#1f2937", borderRadius: 12, padding: 12, borderWidth: 1, borderColor: "#374151", width: "47%", gap: 4 },
  sensorLabel: { color: "#9ca3af", fontSize: 11 },
  sensorValue: { color: "#fff", fontSize: 18, fontWeight: "700" },
  sensorUnit: { color: "#9ca3af", fontSize: 12 },

  // Automation
  autoCard: { width: "100%", backgroundColor: "#1f2937", borderRadius: 12, padding: 14, flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: "#374151", marginBottom: 4 },
  triggerBtn: { backgroundColor: "#1d4ed8", borderRadius: 8, paddingHorizontal: 14, paddingVertical: 8, marginLeft: 8 },
});
