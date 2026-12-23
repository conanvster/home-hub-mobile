// Макети нативних модулів для тестів екранів (tests/screens/run.cjs).
// Справжніми лишаються: код екранів, src/ (API-клієнт, сховища zustand), react. Підмінено лише те,
// що без телефона не працює: react-native, expo-*, сховище, мережа (fetch — у run.cjs).
const React = require("react");

const state = { alerts: [], opened: [], log: [] };

// Хост-компонент: рендериться як елемент із назвою, діти — як є (перевірка «текст поза <Text>» — у run.cjs)
const hosts = {};
function host(name, render) {
  if (hosts[name]) return hosts[name];
  const C = React.forwardRef(function HostMock(props, ref) {
    React.useImperativeHandle(ref, () => ({
      measureInWindow: (cb) => cb(0, 0, 393, 700), measure: (cb) => cb(0, 0, 393, 700, 0, 0),
      scrollTo() {}, scrollToEnd() {}, scrollToOffset() {}, scrollToIndex() {}, focus() {}, blur() {}, clear() {},
      injectJavaScript() {}, reload() {}, goBack() {}, setNativeProps() {},
    }));
    return render ? render(props) : React.createElement(name, props, props.children);
  });
  C.displayName = name;
  hosts[name] = C;
  return C;
}

// Списки рендерять свої елементи — інакше renderItem не перевіряється взагалі
const renderEl = (x) => (x == null ? null : React.isValidElement(x) ? x : typeof x === "function" ? React.createElement(x) : x);
const FlatList = host("FlatList", (p) => React.createElement("FlatList", { ...p, children: undefined },
  renderEl(p.ListHeaderComponent),
  ...(p.data && p.data.length
    ? p.data.map((item, index) => React.createElement(React.Fragment, { key: p.keyExtractor ? p.keyExtractor(item, index) : item?.key ?? item?._id ?? item?.id ?? index }, p.renderItem({ item, index, separators: {} })))
    : [renderEl(p.ListEmptyComponent)]),
  renderEl(p.ListFooterComponent)));
const SectionList = host("SectionList", (p) => React.createElement("SectionList", { ...p, children: undefined },
  ...(p.sections || []).flatMap((sec, si) => [
    p.renderSectionHeader ? React.createElement(React.Fragment, { key: "h" + si }, p.renderSectionHeader({ section: sec })) : null,
    ...(sec.data || []).map((item, index) => React.createElement(React.Fragment, { key: si + "-" + index }, p.renderItem({ item, index, section: sec }))),
  ])));
const Pressable = host("Pressable", (p) => React.createElement("Pressable", p, typeof p.children === "function" ? p.children({ pressed: false }) : p.children));
const Modal = host("Modal", (p) => (p.visible === false ? null : React.createElement("Modal", p, p.children)));

const sub = () => ({ remove() {} });
class AnimValue {
  constructor(v) { this._v = v; }
  setValue(v) { this._v = v; } interpolate() { return this; } addListener() { return "l"; } removeListener() {} stopAnimation() {}
}
const anim = () => ({ start: (cb) => cb && cb({ finished: true }), stop() {}, reset() {} });
const Animated = {
  Value: AnimValue, ValueXY: class { constructor() { this.x = new AnimValue(0); this.y = new AnimValue(0); } },
  View: host("Animated.View"), Text: host("Animated.Text"), ScrollView: host("Animated.ScrollView"), Image: host("Animated.Image"),
  FlatList, timing: anim, spring: anim, decay: anim, loop: anim, sequence: anim, parallel: anim, stagger: anim, delay: anim,
  event: () => () => {}, add: (a) => a, multiply: (a) => a, diffClamp: (a) => a, createAnimatedComponent: (c) => c,
};

const RN = {
  View: host("View"), Text: host("Text"), ScrollView: host("ScrollView"), Image: host("Image"), ImageBackground: host("ImageBackground"),
  TextInput: Object.assign(host("TextInput"), { State: { currentlyFocusedInput: () => null, blurTextInput() {} } }),
  TouchableOpacity: host("TouchableOpacity"), TouchableHighlight: host("TouchableHighlight"),
  TouchableWithoutFeedback: host("TouchableWithoutFeedback"), Pressable, Switch: host("Switch"), Button: host("Button"),
  ActivityIndicator: host("ActivityIndicator"), RefreshControl: host("RefreshControl"), Modal, SafeAreaView: host("SafeAreaView"),
  KeyboardAvoidingView: host("KeyboardAvoidingView"), StatusBar: Object.assign(host("StatusBar"), { setBarStyle() {}, setBackgroundColor() {}, currentHeight: 24 }),
  FlatList, SectionList, VirtualizedList: FlatList, Animated,
  Alert: { alert: (title, msg, buttons) => state.alerts.push({ title, msg, buttons }), prompt() {} },
  Vibration: { vibrate() {}, cancel() {} },
  Keyboard: { addListener: sub, removeAllListeners() {}, dismiss() {}, metrics: () => null, isVisible: () => false },
  StyleSheet: { create: (o) => o, flatten: (s) => (Array.isArray(s) ? Object.assign({}, ...s.flat(9).filter(Boolean)) : s || {}), hairlineWidth: 1, absoluteFill: {}, absoluteFillObject: {}, compose: (a, b) => [a, b] },
  Platform: { OS: "android", Version: 34, select: (o) => ("android" in o ? o.android : o.native ?? o.default), isTV: false },
  Dimensions: { get: () => ({ width: 393, height: 873, scale: 2.75, fontScale: 1 }), addEventListener: sub },
  useWindowDimensions: () => ({ width: 393, height: 873, scale: 2.75, fontScale: 1 }),
  PixelRatio: { get: () => 2.75, getFontScale: () => 1, roundToNearestPixel: (x) => x },
  AppState: { currentState: "active", addEventListener: sub },
  Linking: { openURL: async (u) => { state.opened.push(u); }, canOpenURL: async () => true, getInitialURL: async () => null, addEventListener: sub, openSettings: async () => {}, sendIntent: async () => {} },
  Share: { share: async () => ({ action: "dismissedAction" }) },
  BackHandler: { addEventListener: sub, exitApp() {} },
  LayoutAnimation: { configureNext() {}, Presets: {}, create: () => ({}) },
  InteractionManager: { runAfterInteractions: (f) => { setTimeout(() => f && f(), 0); return { cancel() {} }; } },
  Easing: new Proxy({}, { get: () => () => (t) => t }),
  I18nManager: { isRTL: false }, NativeModules: {}, UIManager: { setLayoutAnimationEnabledExperimental() {} },
  DeviceEventEmitter: { addListener: sub, emit() {} }, NativeEventEmitter: class { addListener() { return sub(); } removeAllListeners() {} },
  findNodeHandle: () => 1, processColor: (c) => c,
};

// Сховище: у пам'яті, спільне на один прогін; run.cjs очищає між сценаріями
const mem = new Map();
const AsyncStorage = {
  getItem: async (k) => (mem.has(k) ? mem.get(k) : null), setItem: async (k, v) => { mem.set(k, String(v)); },
  removeItem: async (k) => { mem.delete(k); }, multiRemove: async (ks) => ks.forEach((k) => mem.delete(k)),
  getAllKeys: async () => [...mem.keys()], clear: async () => mem.clear(),
  multiGet: async (ks) => ks.map((k) => [k, mem.has(k) ? mem.get(k) : null]), multiSet: async (kv) => kv.forEach(([k, v]) => mem.set(k, v)),
};
const secure = new Map();

// Невідомий експорт модуля expo: великі літери — компонент, інше — асинхронна функція з «дозволено / скасовано»
const okResult = { status: "granted", granted: true, canceled: true, assets: null, cancelled: true };
function generic(name, extra = {}) {
  return new Proxy(extra, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === "__esModule") return true;
      if (k === "default") return new Proxy({}, { get: (_, kk) => (typeof kk === "string" && /^[A-Z]/.test(kk) ? host(`${name}.${kk}`) : async () => okResult) });
      if (typeof k === "string" && /^[A-Z][a-z]/.test(k)) return host(`${name}.${k}`);
      if (typeof k === "string" && /^[A-Z_]+$/.test(k)) return k;
      return async () => okResult;
    },
  });
}

let routeParams = {};
const router = { push: (p) => state.log.push(["push", p]), replace: (p) => state.log.push(["replace", p]), back() {}, navigate: (p) => state.log.push(["navigate", p]), canGoBack: () => true, setParams() {}, dismiss() {} };
const Stack = Object.assign(host("Stack", (p) => React.createElement("Stack", { ...p, children: undefined })), { Screen: host("Stack.Screen", () => null) });
const Tabs = Object.assign(host("Tabs", (p) => React.createElement("Tabs", { ...p, children: undefined })), { Screen: host("Tabs.Screen", () => null) });
const expoRouter = {
  useRouter: () => router, router, useLocalSearchParams: () => routeParams, useGlobalSearchParams: () => routeParams,
  useSegments: () => ["(tabs)"], usePathname: () => "/", useNavigation: () => ({ setOptions() {}, addListener: () => () => {}, navigate() {}, goBack() {} }),
  useFocusEffect: (cb) => React.useEffect(() => cb(), [cb]), useIsFocused: () => true, useRootNavigationState: () => ({ key: "root" }),
  Link: host("Link"), Redirect: host("Redirect", () => null), Stack, Tabs, Slot: host("Slot", () => null),
  withLayoutContext: (c) => Object.assign(host("Layout", () => null), { Screen: host("Layout.Screen", () => null) }),
  SplashScreen: { preventAutoHideAsync: async () => {}, hideAsync: async () => {} }, ErrorBoundary: host("ErrorBoundary"),
};

const modules = {
  "react-native": RN,
  "@react-native-async-storage/async-storage": { __esModule: true, default: AsyncStorage, ...AsyncStorage },
  "expo-router": expoRouter,
  "react-native-safe-area-context": {
    SafeAreaView: host("SafeAreaView"), SafeAreaProvider: host("SafeAreaProvider"),
    useSafeAreaInsets: () => ({ top: 24, bottom: 48, left: 0, right: 0 }), useSafeAreaFrame: () => ({ x: 0, y: 0, width: 393, height: 873 }),
    initialWindowMetrics: { insets: { top: 24, bottom: 48, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 393, height: 873 } },
  },
  "expo-secure-store": generic("SecureStore", {
    getItemAsync: async (k) => (secure.has(k) ? secure.get(k) : null), setItemAsync: async (k, v) => { secure.set(k, v); },
    deleteItemAsync: async (k) => { secure.delete(k); }, AFTER_FIRST_UNLOCK: 0, WHEN_UNLOCKED: 1,
  }),
  "expo-file-system/legacy": generic("FileSystem", {
    cacheDirectory: "file:///cache/", documentDirectory: "file:///doc/",
    getInfoAsync: async () => ({ exists: false }), downloadAsync: async (u, to) => ({ status: 200, uri: to, headers: {} }),
    uploadAsync: async () => ({ status: 201, body: JSON.stringify({ _id: "up1", text: "", createdAt: new Date().toISOString(), senderId: "u1" }) }),
    getContentUriAsync: async (u) => "content://" + u, readAsStringAsync: async () => "", deleteAsync: async () => {},
    createDownloadResumable: () => ({ downloadAsync: async () => ({ status: 200, uri: "file:///cache/x.apk" }), pauseAsync: async () => {} }),
    FileSystemUploadType: { BINARY_CONTENT: 0, MULTIPART: 1 },
  }),
  "expo-file-system": generic("FileSystem2", { Paths: { cache: { uri: "file:///cache/" }, document: { uri: "file:///doc/" } }, File: class { constructor() { this.uri = "file:///cache/f"; } }, Directory: class {} }),
  "expo-document-picker": generic("DocumentPicker", { getDocumentAsync: async () => ({ canceled: true, assets: null }) }),
  "expo-application": generic("Application", { nativeApplicationVersion: "1.4.2", nativeBuildVersion: "8", applicationId: "ua.com.mytracking.homehub" }),
  "expo-crypto": generic("Crypto", { digestStringAsync: async () => "0".repeat(64), CryptoDigestAlgorithm: { SHA256: "SHA-256" } }),
  "expo-location": generic("Location", {
    getCurrentPositionAsync: async () => ({ coords: { latitude: 50.45, longitude: 30.52, accuracy: 10, speed: 0 }, timestamp: Date.now() }),
    getLastKnownPositionAsync: async () => null, hasStartedLocationUpdatesAsync: async () => false, Accuracy: { High: 4, Balanced: 3 },
  }),
  "expo-task-manager": generic("TaskManager", { defineTask() {}, isTaskRegisteredAsync: async () => false }),
  "expo-notifications": generic("Notifications", {
    setNotificationHandler() {}, addNotificationReceivedListener: sub, addNotificationResponseReceivedListener: sub,
    getAllScheduledNotificationsAsync: async () => [], getExpoPushTokenAsync: async () => ({ data: "ExponentPushToken[test]" }),
    AndroidImportance: { HIGH: 4, DEFAULT: 3 }, SchedulableTriggerInputTypes: { DAILY: "daily", WEEKLY: "weekly", DATE: "date" },
  }),
  "expo-intent-launcher": generic("IntentLauncher", { startActivityAsync: async (a, o) => { state.opened.push(o?.data || a); return { resultCode: 0 }; } }),
  "expo-status-bar": { StatusBar: host("ExpoStatusBar", () => null) },
  "expo-image": { Image: host("ExpoImage") },
  "expo": generic("expo", { requireOptionalNativeModule: () => null, requireNativeModule: () => ({}) }),
  "react-native-webview": { WebView: host("WebView"), default: host("WebView") },
  "@react-navigation/material-top-tabs": { createMaterialTopTabNavigator: () => ({ Navigator: host("TopTabs", () => null), Screen: host("TopTabs.Screen", () => null) }) },
};

module.exports = { modules, state, mem, secure, setRouteParams: (p) => { routeParams = p || {}; }, hosts };
