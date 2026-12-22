// Спільні елементи інтерфейсу: заголовок екрана, картка, кнопка, рядок списку, банер, підпис секції.
// Розміри шрифтів масштабуються налаштуванням «Розмір шрифту» (fontScale).
import { View, Text, TouchableOpacity, ActivityIndicator } from "react-native";
import { router } from "expo-router";
import { useSettingsStore } from "../store/useSettingsStore";
import { fs } from "../utils/font";
import { colors, radius, space, TOUCH } from "../theme";

function useScale() {
  return useSettingsStore((s) => s.fontScale);
}

// Заголовок екрана: «‹» назад (якщо back), назва, праві дії.
export function ScreenHeader({ title, back, right }) {
  const k = useScale();
  const goBack = () => {
    if (typeof back === "function") return back();
    if (router.canGoBack()) router.back(); else router.navigate("/(tabs)/more");
  };
  return (
    <View style={{
      flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 52,
      paddingHorizontal: space.lg, paddingVertical: space.xs,
      borderBottomWidth: 1, borderBottomColor: colors.border,
    }}>
      {back ? (
        <TouchableOpacity onPress={goBack} accessibilityLabel="Назад"
          style={{ minWidth: TOUCH, minHeight: TOUCH, justifyContent: "center", marginLeft: -space.sm, paddingLeft: space.sm }}>
          <Text style={{ color: colors.primary, fontSize: fs(26, Math.min(k, 1.5)), lineHeight: fs(30, Math.min(k, 1.5)) }}>‹</Text>
        </TouchableOpacity>
      ) : null}
      <Text numberOfLines={1} style={{ flex: 1, color: colors.text, fontSize: fs(18, k), fontWeight: "700" }}>{title}</Text>
      {right}
    </View>
  );
}

export function SectionTitle({ children, style }) {
  const k = useScale();
  return (
    <Text style={[{
      color: colors.textMuted, fontSize: fs(12, k), fontWeight: "700",
      textTransform: "uppercase", letterSpacing: 0.5, marginTop: space.sm,
    }, style]}>{children}</Text>
  );
}

export function Card({ children, style }) {
  return (
    <View style={[{
      backgroundColor: colors.surface, borderRadius: radius.md, padding: space.lg,
      borderWidth: 1, borderColor: colors.border, gap: space.sm,
    }, style]}>{children}</View>
  );
}

// variant: primary | secondary | danger | ghost
export function Button({ title, onPress, variant = "primary", disabled, loading, small, style }) {
  const k = useScale();
  const v = {
    primary:   { bg: colors.primaryStrong, fg: "#fff", border: colors.primaryStrong },
    secondary: { bg: colors.surface, fg: colors.text, border: colors.border },
    danger:    { bg: colors.surface, fg: colors.danger, border: colors.dangerBorder },
    ghost:     { bg: "transparent", fg: colors.primary, border: "transparent" },
  }[variant];
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      style={[{
        minHeight: small ? 36 : TOUCH, paddingHorizontal: small ? space.md : space.lg,
        borderRadius: radius.md, backgroundColor: v.bg, borderWidth: 1, borderColor: v.border,
        alignItems: "center", justifyContent: "center", opacity: disabled ? 0.5 : 1,
      }, style]}
    >
      {loading
        ? <ActivityIndicator color={v.fg} />
        : <Text style={{ color: v.fg, fontWeight: "600", fontSize: fs(small ? 13 : 15, k) }}>{title}</Text>}
    </TouchableOpacity>
  );
}

// Рядок-перехід: значок, назва, опис, праворуч — бейдж/перемикач або «›».
export function ListRow({ icon, title, desc, onPress, right, badge }) {
  const k = useScale();
  const Wrap = onPress ? TouchableOpacity : View;
  return (
    <Wrap onPress={onPress} style={{
      flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 56,
      backgroundColor: colors.surface, borderRadius: radius.md, paddingHorizontal: space.lg, paddingVertical: space.md,
      borderWidth: 1, borderColor: colors.border,
    }}>
      {icon ? <Text style={{ fontSize: fs(20, Math.min(k, 1.5)) }}>{icon}</Text> : null}
      <View style={{ flex: 1 }}>
        <Text style={{ color: colors.text, fontSize: fs(15, k), fontWeight: "600" }}>{title}</Text>
        {desc ? <Text style={{ color: colors.textMuted, fontSize: fs(12, k), marginTop: 2 }}>{desc}</Text> : null}
      </View>
      {badge ? (
        <View style={{ backgroundColor: colors.success, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2 }}>
          <Text style={{ color: "#052e16", fontSize: fs(11, k), fontWeight: "700" }}>{badge}</Text>
        </View>
      ) : null}
      {right !== undefined ? right : onPress ? <Text style={{ color: colors.textFaint, fontSize: fs(20, k) }}>›</Text> : null}
    </Wrap>
  );
}

// Банер угорі екрана: tone info | success | warning | danger
export function Banner({ text, action, onPress, tone = "info" }) {
  const k = useScale();
  const t = {
    info:    { bg: "#172554", border: "#1e40af", fg: "#bfdbfe" },
    success: { bg: "#052e16", border: "#166534", fg: "#bbf7d0" },
    warning: { bg: "#451a03", border: "#92400e", fg: "#fde68a" },
    danger:  { bg: colors.dangerBg, border: colors.dangerBorder, fg: "#fecaca" },
  }[tone];
  const Wrap = onPress ? TouchableOpacity : View;
  return (
    <Wrap onPress={onPress} style={{
      flexDirection: "row", alignItems: "center", gap: space.md, minHeight: TOUCH,
      backgroundColor: t.bg, borderColor: t.border, borderWidth: 1, borderRadius: radius.md,
      paddingHorizontal: space.lg, paddingVertical: space.md,
    }}>
      <Text style={{ flex: 1, color: t.fg, fontSize: fs(14, k) }}>{text}</Text>
      {action ? <Text style={{ color: t.fg, fontWeight: "700", fontSize: fs(14, k) }}>{action} ›</Text> : null}
    </Wrap>
  );
}
