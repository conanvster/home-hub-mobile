// Легкий рендер Markdown записів бази знань на <Text> — та сама логіка, що Markdown.jsx сайту:
// заголовки, списки й чеклісти, жирний, `код`, блоки коду, посилання, цитати, таблиці.
// Сирий HTML не виконується. Таблиці на телефоні — стовпчиком: «колонка: значення».
import { View, Text, Linking } from "react-native";
import { useSettingsStore } from "../store/useSettingsStore";
import { fs } from "../utils/font";
import { colors, radius, space } from "../theme";

const MONO = "monospace";

// Рядковий розбір: **жирний**, `код`, [назва](адреса). Повертає масив для вкладення в <Text>.
export function inline(text, keyBase, k = 1) {
  const out = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/g;
  const src = String(text ?? "");
  let last = 0;
  let m;
  let i = 0;
  while ((m = re.exec(src))) {
    if (m.index > last) out.push(src.slice(last, m.index));
    const t = m[0];
    const key = `${keyBase}-${i++}`;
    if (t.startsWith("**")) {
      out.push(<Text key={key} style={{ fontWeight: "700", color: colors.text }}>{t.slice(2, -2)}</Text>);
    } else if (t.startsWith("`")) {
      out.push(<Text key={key} style={{ fontFamily: MONO, backgroundColor: colors.surfaceAlt, fontSize: fs(13, k) }}> {t.slice(1, -1)} </Text>);
    } else {
      const [, label, href] = t.match(/\[([^\]]+)\]\(([^)\s]+)\)/);
      out.push(/^https?:\/\//.test(href)
        ? <Text key={key} style={{ color: colors.primary, textDecorationLine: "underline" }}
            onPress={() => Linking.openURL(href).catch(() => {})}>{label}</Text>
        : <Text key={key} style={{ color: colors.text }}>{label}</Text>);
    }
    last = m.index + t.length;
  }
  if (last < src.length) out.push(src.slice(last));
  return out;
}

const isList = (l) => /^\s*[-*]\s+/.test(l) || /^\s*\d+\.\s+/.test(l);

export default function Markdown({ text }) {
  const k = useSettingsStore((s) => s.fontScale);
  const base = { color: "#e5e7eb", fontSize: fs(14, k), lineHeight: fs(21, k) };
  const blocks = [];
  const lines = String(text || "").replace(/^---\n[\s\S]*?\n---\n/, "").split("\n"); // без YAML-шапки
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.startsWith("```")) {
      const code = [];
      i++;
      while (i < lines.length && !lines[i].startsWith("```")) code.push(lines[i++]);
      i++;
      blocks.push(
        <View key={`c${i}`} style={{ backgroundColor: "#0b1220", borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, padding: space.md }}>
          <Text selectable style={{ color: "#e5e7eb", fontFamily: MONO, fontSize: fs(12, k) }}>{code.join("\n")}</Text>
        </View>);
      continue;
    }
    const h = line.match(/^(#{1,4})\s+(.*)/);
    if (h) {
      const size = [22, 19, 17, 15][h[1].length - 1];
      blocks.push(
        <Text key={`h${i}`} style={{ color: colors.text, fontWeight: "700", fontSize: fs(size, k), marginTop: space.sm }}>
          {inline(h[2], i, k)}
        </Text>);
      i++;
      continue;
    }
    if (isList(line)) {
      const items = [];
      while (i < lines.length && isList(lines[i])) {
        const indent = (lines[i].match(/^\s*/)[0].length >= 2) ? 1 : 0;
        const numbered = lines[i].match(/^\s*(\d+)\.\s+/);
        const item = lines[i].replace(/^\s*([-*]|\d+\.)\s+/, "");
        const box = item.match(/^\[([ xX])\]\s+(.*)/); // чекліст: - [ ] / - [x]
        const mark = box ? (box[1] === " " ? "☐" : "✅") : numbered ? `${numbered[1]}.` : "•";
        items.push(
          <View key={i} style={{ flexDirection: "row", gap: 6, paddingLeft: indent * space.lg }}>
            <Text style={[base, { color: colors.textMuted, minWidth: fs(14, k) }]}>{mark}</Text>
            <Text selectable style={[base, { flex: 1 }]}>{inline(box ? box[2] : item, i, k)}</Text>
          </View>);
        i++;
      }
      blocks.push(<View key={`u${i}`} style={{ gap: 3 }}>{items}</View>);
      continue;
    }
    if (line.startsWith("|")) {
      const rows = [];
      while (i < lines.length && lines[i].startsWith("|")) {
        if (!/^\|[\s:|-]+\|$/.test(lines[i].trim())) rows.push(lines[i].trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim()));
        i++;
      }
      const [head = [], ...body] = rows;
      blocks.push(
        <View key={`t${i}`} style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, overflow: "hidden" }}>
          {body.length === 0 && (
            <Text style={[base, { padding: space.sm }]}>{inline(head.join(" · "), `${i}h`, k)}</Text>
          )}
          {body.map((r, ri) => (
            <View key={ri} style={{ padding: space.sm, gap: 2, borderTopWidth: ri ? 1 : 0, borderTopColor: colors.border, backgroundColor: ri % 2 ? "transparent" : "#1a2332" }}>
              {r.map((c, ci) => c ? (
                <Text key={ci} selectable style={[base, ci === 0 && { fontWeight: "600", color: colors.text }]}>
                  {ci > 0 && head[ci] ? <Text style={{ color: colors.textMuted }}>{head[ci]}: </Text> : null}
                  {inline(c, `${i}-${ri}-${ci}`, k)}
                </Text>
              ) : null)}
            </View>
          ))}
        </View>);
      continue;
    }
    if (line.startsWith(">")) {
      blocks.push(
        <View key={`q${i}`} style={{ borderLeftWidth: 3, borderLeftColor: colors.textFaint, paddingLeft: space.md }}>
          <Text selectable style={[base, { color: colors.textMuted }]}>{inline(line.replace(/^>\s?/, ""), i, k)}</Text>
        </View>);
      i++;
      continue;
    }
    if (line.trim() === "" || /^<!--.*-->$/.test(line.trim())) {
      i++;
      continue;
    }
    blocks.push(<Text key={`p${i}`} selectable style={base}>{inline(line, i, k)}</Text>);
    i++;
  }
  return <View style={{ gap: space.sm }}>{blocks}</View>;
}
