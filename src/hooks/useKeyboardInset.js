// Відступ знизу, щоб клавіатура не перекривала поле вводу (Android edge-to-edge, SDK 55).
//
// Чому не KeyboardAvoidingView: він рахує перекриття від рамки з onLayout, а це координати
// відносно БАТЬКА, не екрана. Наш екран нижче за шапку вкладок і статус-бар, тож KAV
// недоврахував на їхню висоту — поле лишалось під клавіатурою (POCO X3 Pro, 23.12.2026).
// До того ж нижня панель ховається з клавіатурою (tabBarHideOnKeyboard) і екран росте вже
// після події клавіатури.
//
// Тут: межа контейнера міряється measureInWindow (координати вікна, як і screenY клавіатури)
// і перераховується на кожну зміну розміру, поки клавіатура відкрита.
//
//   const kb = useKeyboardInset();
//   <View ref={kb.ref} onLayout={kb.onLayout} style={{ flex: 1 }}>      ← зовнішній, без відступу
//     <View style={{ flex: 1, paddingBottom: kb.inset }}> … поле вводу … </View>
//   </View>
//
// Відступ треба давати ВНУТРІШНЬОМУ виглядові: зовнішній міряється, і його розмір не має
// залежати від відступу.
import { useCallback, useEffect, useRef, useState } from "react";
import { Dimensions, Keyboard, Platform } from "react-native";
import { initialWindowMetrics } from "react-native-safe-area-context";

// Верх клавіатури в координатах вікна. На Android edge-to-edge React Native віддає висоту
// клавіатури БЕЗ нижньої панелі навігації (ime − systemBars), а screenY буває низом екрана —
// поле лишалось під клавіатурою якраз на висоту панелі ■●◀ (POCO X3 Pro, 23.12.2026, 1.4.0).
// Тому: екран − висота − панель навігації, і з двох оцінок беремо вищу (запас краще, ніж перекрите поле).
export function keyboardTop(end) {
  if (!end) return null;
  const h = end.height || 0;
  if (Platform.OS !== "android") return end.screenY > 0 ? end.screenY : Dimensions.get("window").height - h;
  const nav = initialWindowMetrics?.insets?.bottom || 0;
  const byHeight = Dimensions.get("screen").height - h - nav;
  return end.screenY > 0 ? Math.min(end.screenY, byHeight) : byHeight;
}

export function useKeyboardInset() {
  const ref = useRef(null);
  const kbTop = useRef(null); // screenY верху клавіатури або null, якщо вона закрита
  const [inset, setInset] = useState(0);

  const recalc = useCallback(() => {
    const top = kbTop.current;
    if (top == null) { setInset(0); return; }
    const node = ref.current;
    if (!node?.measureInWindow) return;
    node.measureInWindow((x, y, w, h) => {
      if (kbTop.current == null) return;
      const bottom = y + h;
      setInset(Math.max(0, Math.round(bottom - kbTop.current)));
    });
  }, []);

  useEffect(() => {
    const showEvt = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvt = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const onShow = (e) => {
      kbTop.current = keyboardTop(e?.endCoordinates || {});
      recalc();
      // нижня панель вкладок ховається трохи пізніше — переміряти
      setTimeout(recalc, 120);
    };
    const onHide = () => {
      kbTop.current = null;
      setInset(0);
    };
    const a = Keyboard.addListener(showEvt, onShow);
    const b = Keyboard.addListener(hideEvt, onHide);
    // на Android розмір клавіатури змінюється (панель підказок, емодзі) без нового hide
    const c = Platform.OS === "android" ? Keyboard.addListener("keyboardDidChangeFrame", onShow) : null;
    return () => { a.remove(); b.remove(); c?.remove(); };
  }, [recalc]);

  return { ref, onLayout: recalc, inset };
}
