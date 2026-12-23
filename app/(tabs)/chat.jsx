import { useEffect, useMemo, useRef, useState } from "react";
import {
  View, Text, StyleSheet, FlatList, TextInput,
  TouchableOpacity, Pressable, Image,
  ActivityIndicator, Modal, ScrollView, Alert,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import { useAuthStore } from "../../src/store/useAuthStore";
import { useSettingsStore } from "../../src/store/useSettingsStore";
import { api, refreshToken } from "../../src/services/api";
import { fs } from "../../src/utils/font";
import { usePolling } from "../../src/hooks/usePolling";
import { downloadWithAuth, openWithSystem, safeName } from "../../src/services/fileOpen";
import { useKeyboardInset } from "../../src/hooks/useKeyboardInset";

// Разові помилки — у журнал (без 401/мережі, що й так обробляються централізовано)
const logQuiet = (label) => (err) => { if (!err?.silent && !err?.network) console.warn(`${label}: ${err.message}`); };

const AI_USER = { _id: "ai", email: "ai@agent.local" };
const MAX_FILE = 20 * 1024 * 1024;

// ── Дати й порядок ──────────────────────────────────────────────
const MONTHS = ["січня", "лютого", "березня", "квітня", "травня", "червня", "липня", "серпня", "вересня", "жовтня", "листопада", "грудня"];
const dayKey = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
// «Сьогодні» / «Вчора» / «21 грудня» (рік — лише якщо не поточний): лише час без дати плутав
function dayLabel(d) {
  const now = new Date();
  const yest = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (dayKey(d) === dayKey(now)) return "Сьогодні";
  if (dayKey(d) === dayKey(yest)) return "Вчора";
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() !== now.getFullYear() ? ` ${d.getFullYear()}` : ""}`;
}
// Хронологічно: старі вгорі, нові внизу біля поля вводу
const byTime = (a, b) => new Date(a.createdAt) - new Date(b.createdAt) || String(a._id).localeCompare(String(b._id));
function withDays(messages) {
  const out = [];
  let prev = null;
  for (const m of messages) {
    const d = new Date(m.createdAt);
    const k = isNaN(d) ? "?" : dayKey(d);
    if (k !== prev && k !== "?") out.push({ _id: `day-${k}`, day: true, label: dayLabel(d) });
    prev = k;
    out.push(m);
  }
  return out;
}

function fmtSize(n) {
  if (!n && n !== 0) return "";
  if (n < 1024) return `${n} Б`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} КБ`;
  return `${(n / 1024 / 1024).toFixed(1)} МБ`;
}
const isImage = (att) => /^image\/(jpeg|png|gif|webp)$/.test(att?.mime || "");

function makeStyles(scale) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: "#111827" },

    // Таби
    header:        { borderBottomWidth: 1, borderBottomColor: "#374151", paddingVertical: 8, paddingLeft: 12 },
    tab:           { paddingHorizontal: 14, minHeight: 38, borderRadius: 19, backgroundColor: "#1f2937", flexDirection: "row", alignItems: "center", gap: 6 },
    tabActive:     { backgroundColor: "#1d4ed8" },
    tabAI:         { backgroundColor: "#6b21a8" },
    tabText:       { color: "#9ca3af", fontSize: fs(13, scale) },
    tabTextActive: { color: "#fff", fontWeight: "600" },
    badge:         { backgroundColor: "#ef4444", borderRadius: 8, paddingHorizontal: 5, paddingVertical: 1 },
    badgeText:     { color: "#fff", fontSize: fs(10, scale) },

    // Повідомлення
    empty:         { color: "#6b7280", textAlign: "center", marginTop: 40, fontSize: fs(14, scale), lineHeight: fs(22, scale) },
    bubble:        { maxWidth: "80%", borderRadius: 14, padding: 10, gap: 2 },
    bubbleOwn:     { alignSelf: "flex-end", backgroundColor: "#1d4ed8" },
    bubbleOther:   { alignSelf: "flex-start", backgroundColor: "#1f2937", borderWidth: 1, borderColor: "#374151" },
    bubbleAI:      { alignSelf: "flex-start", backgroundColor: "#3b0764", borderWidth: 1, borderColor: "#7e22ce" },
    bubbleName:    { color: "#3b82f6", fontSize: fs(11, scale), fontWeight: "600" },
    bubbleNameAI:  { color: "#c084fc", fontSize: fs(11, scale), fontWeight: "600" },
    bubbleText:    { color: "#fff", fontSize: fs(14, scale) },
    bubbleTime:    { color: "rgba(255,255,255,0.4)", fontSize: fs(10, scale), alignSelf: "flex-end" },
    bubblePressed: { opacity: 0.7 },
    daySep:        { alignSelf: "center", backgroundColor: "#1f2937", borderWidth: 1, borderColor: "#374151", borderRadius: 12, paddingHorizontal: 12, paddingVertical: 3, marginVertical: 4 },
    daySepText:    { color: "#9ca3af", fontSize: fs(11, scale) },
    image:         { width: 220, borderRadius: 10, backgroundColor: "#0b1220", marginBottom: 2 },
    fileChip:      { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "rgba(0,0,0,0.25)", borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, minHeight: 44, marginBottom: 2 },
    fileIcon:      { fontSize: fs(18, scale) },
    fileName:      { color: "#fff", fontSize: fs(13, scale), flexShrink: 1 },
    fileMeta:      { color: "rgba(255,255,255,0.5)", fontSize: fs(11, scale) },
    attachBtn:     { width: Math.max(44, fs(40, scale)), height: Math.max(44, fs(40, scale)), borderRadius: Math.max(22, fs(20, scale)), backgroundColor: "#1f2937", borderWidth: 1, borderColor: "#374151", justifyContent: "center", alignItems: "center" },
    attachIcon:    { fontSize: fs(18, scale) },

    // Введення
    inputRow:    { flexDirection: "row", padding: 10, gap: 8, borderTopWidth: 1, borderTopColor: "#374151", alignItems: "flex-end" },
    input:       { flex: 1, backgroundColor: "#1f2937", color: "#fff", borderRadius: 20, paddingHorizontal: 14, paddingVertical: 10, fontSize: fs(14, scale), borderWidth: 1, borderColor: "#374151" },
    inputAI:     { borderColor: "#7e22ce" },
    sendBtn:     { backgroundColor: "#3b82f6", width: Math.max(44, fs(40, scale)), height: Math.max(44, fs(40, scale)), borderRadius: Math.max(22, fs(20, scale)), justifyContent: "center", alignItems: "center" },
    sendBtnAI:   { backgroundColor: "#7e22ce" },
    sendBtnDisabled: { opacity: 0.4 },
    sendIcon:    { color: "#fff", fontSize: fs(14, scale) },

    // UserPicker
    pickerHeader:  { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 16, borderBottomWidth: 1, borderBottomColor: "#374151" },
    pickerClose:   { color: "#9ca3af", fontSize: fs(18, scale), minWidth: 44, minHeight: 44, textAlign: "center", textAlignVertical: "center" },
    pickerTitle:   { color: "#fff", fontWeight: "700", fontSize: fs(16, scale) },
    searchInput:   { backgroundColor: "#1f2937", color: "#fff", borderRadius: 10, padding: 12, fontSize: fs(14, scale), borderWidth: 1, borderColor: "#374151" },
    userItem:      { backgroundColor: "#1f2937", borderRadius: 10, padding: 14, borderWidth: 1, borderColor: "#374151" },
    userEmail:     { color: "#fff", fontSize: fs(14, scale) },
  });
}

// Вкладення відкривається не в браузері (адреса з ?ct= лишилась би в історії й синхронізації),
// а завантажується з заголовком Authorization у кеш і йде в системну програму через content://.
async function openAttachment(att) {
  const id = att?.url?.match(/\/files\/([^/?]+)/)?.[1] || "f";
  const target = `${FileSystem.cacheDirectory}chat-${id}-${safeName(att?.name)}`;
  const r = await downloadWithAuth(() => api.chatFileRequest(att.url), target);
  if (r.status !== 200) {
    if (r.status === 401) throw new Error("Посилання застаріло або сесія закінчилась — оновіть чат");
    if (r.status === 404) throw new Error("Файл не знайдено");
    throw new Error(`Сервер відповів ${r.status} — файл не завантажено`);
  }
  const mime = att?.mime || r.headers?.["Content-Type"] || r.headers?.["content-type"];
  await openWithSystem(target, mime, "На телефоні немає програми для цього типу файлу");
}

function Attachment({ att, s }) {
  const [ratio, setRatio] = useState(1);
  const [opening, setOpening] = useState(false);
  const url = api.chatFileUrl(att?.url);
  if (!url) return null;
  const open = async () => {
    if (opening) return;
    setOpening(true);
    try {
      await openAttachment(att);
    } catch (e) {
      Alert.alert("Не вдалося відкрити файл", e?.message || "");
    } finally {
      setOpening(false);
    }
  };
  if (isImage(att)) {
    return (
      <Pressable onPress={open}>
        <Image
          source={{ uri: url }}
          style={[s.image, { aspectRatio: ratio }]}
          resizeMode="cover"
          onLoad={(e) => {
            const { width, height } = e.nativeEvent?.source || {};
            if (width && height) setRatio(Math.min(2, Math.max(0.5, width / height)));
          }}
        />
      </Pressable>
    );
  }
  return (
    <Pressable style={s.fileChip} onPress={open}>
      <Text style={s.fileIcon}>📎</Text>
      <View style={{ flexShrink: 1 }}>
        <Text style={s.fileName} numberOfLines={2}>{att.name}</Text>
        <Text style={s.fileMeta}>{fmtSize(att.size)} · {opening ? "завантаження…" : "відкрити"}</Text>
      </View>
    </Pressable>
  );
}

function MessageBubble({ msg, myId, canDelete, onDelete }) {
  const fontScale = useSettingsStore((s) => s.fontScale);
  const s = useMemo(() => makeStyles(fontScale), [fontScale]);
  const isOwn = msg.senderId === myId;
  const isAI  = msg.senderId === "ai";
  const time = new Date(msg.createdAt).toLocaleTimeString("uk-UA", { hour: "2-digit", minute: "2-digit" });
  const name = isAI ? "🤖 AI" : msg.senderEmail?.split("@")[0];
  // Довге натискання на своє повідомлення — «Видалити»
  return (
    <Pressable
      onLongPress={canDelete ? () => onDelete(msg) : undefined}
      delayLongPress={350}
      style={({ pressed }) => [s.bubble, isOwn ? s.bubbleOwn : isAI ? s.bubbleAI : s.bubbleOther, pressed && canDelete && s.bubblePressed]}
    >
      {!isOwn && <Text style={[s.bubbleName, isAI && s.bubbleNameAI]}>{name}</Text>}
      {msg.attachment && <Attachment att={msg.attachment} s={s} />}
      {!!msg.text && <Text style={s.bubbleText}>{msg.text}</Text>}
      <Text style={s.bubbleTime}>{time}</Text>
    </Pressable>
  );
}

function DaySeparator({ label }) {
  const fontScale = useSettingsStore((s) => s.fontScale);
  const s = useMemo(() => makeStyles(fontScale), [fontScale]);
  return <View style={s.daySep}><Text style={s.daySepText}>{label}</Text></View>;
}

function UserPicker({ visible, onClose, onSelect }) {
  const fontScale = useSettingsStore((s) => s.fontScale);
  const s = useMemo(() => makeStyles(fontScale), [fontScale]);
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState("");

  useEffect(() => {
    if (!visible) return;
    api.getChatUsers(search).then(setUsers).catch(logQuiet("Чат: пошук"));
  }, [visible, search]);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: "#111827" }}>
        <View style={s.pickerHeader}>
          <TouchableOpacity onPress={onClose}><Text style={s.pickerClose}>✕</Text></TouchableOpacity>
          <Text style={s.pickerTitle}>Новий діалог</Text>
          <View style={{ width: 24 }} />
        </View>
        <View style={{ padding: 12 }}>
          <TextInput
            style={s.searchInput}
            value={search}
            onChangeText={setSearch}
            placeholder="Пошук за email..."
            placeholderTextColor="#6b7280"
            autoCapitalize="none"
          />
        </View>
        <ScrollView contentContainerStyle={{ padding: 12, gap: 6 }}>
          {users.map((u) => (
            <TouchableOpacity key={u._id} style={s.userItem} onPress={() => { onSelect(u); onClose(); }}>
              <Text style={s.userEmail}>👤 {u.email}</Text>
            </TouchableOpacity>
          ))}
          {users.length === 0 && (
            <Text style={{ color: "#6b7280", textAlign: "center", marginTop: 20 }}>Не знайдено</Text>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

export default function ChatScreen() {
  const user = useAuthStore((s) => s.user);
  // Вхід і оновлення сесії віддають користувача як { id }, /auth/me — як { _id }
  const myId = user?._id || user?.id;
  const isAdmin = user?.role === "admin";
  const fontScale = useSettingsStore((s) => s.fontScale);
  const s = useMemo(() => makeStyles(fontScale), [fontScale]);

  const [selectedUser, setSelectedUser] = useState(null);
  const [messages, setMessages] = useState([]);
  const [users, setUsers] = useState([]);
  const [unread, setUnread] = useState({});
  const [text, setText] = useState("");
  const [inputHeight, setInputHeight] = useState(42);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const [uploading, setUploading] = useState(false);
  const listRef = useRef(null);
  const kb = useKeyboardInset();

  const isAIChat = selectedUser?._id === "ai";

  // Список співрозмовників (не для AI чату)
  useEffect(() => {
    if (isAIChat) return;
    api.getChatUsers().then(setUsers).catch(logQuiet("Чат: список"));
  }, [isAIChat]);

  // Непрочитані — раз на 10 с, лише поки вкладка відкрита (бекоф при помилках)
  usePolling(async () => {
    const data = await api.getChatUnread();
    const map = {};
    data.forEach((d) => { map[d._id] = d.count; });
    setUnread(map);
  }, 10000, { enabled: !isAIChat, label: "Чат: непрочитані" });

  // Повідомлення — раз на 3 с; при зміні діалогу список очищається
  const dialogId = selectedUser?._id || null;
  useEffect(() => {
    if (isAIChat) { setLoading(false); return; }
    setLoading(true);
    setMessages([]);
  }, [dialogId, isAIChat]);

  const dialogRef = useRef(dialogId);
  dialogRef.current = dialogId;
  usePolling(async () => {
    const asked = dialogId;
    try {
      const data = await api.getChatMessages(asked || undefined);
      if (dialogRef.current !== asked) return; // відповідь для попереднього діалогу
      setMessages([...data].sort(byTime));
      if (asked) setUnread((prev) => ({ ...prev, [asked]: 0 }));
    } finally {
      if (dialogRef.current === asked) setLoading(false);
    }
  }, 3000, { enabled: !isAIChat, label: "Чат", resetKey: dialogId });

  async function send() {
    const msg = text.trim();
    if (!msg || sending) return;
    setText("");
    setInputHeight(42); // Android після очищення не завжди шле onContentSizeChange — поле лишалось високим
    setSending(true);

    if (isAIChat) {
      const userMsg = {
        _id: `user-${Date.now()}`,
        senderId: myId,
        senderEmail: user?.email,
        text: msg,
        createdAt: new Date().toISOString(),
      };
      const currentMessages = [...messages, userMsg];
      setMessages(currentMessages);
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);
      try {
        const { response } = await api.agentChat(msg, currentMessages);
        setMessages((prev) => [...prev, {
          _id: `ai-${Date.now()}`,
          senderId: "ai",
          senderEmail: "ai@agent.local",
          text: response,
          createdAt: new Date().toISOString(),
        }]);
        setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);
      } catch (err) {
        setMessages((prev) => [...prev, {
          _id: `ai-err-${Date.now()}`,
          senderId: "ai",
          senderEmail: "ai@agent.local",
          text: `❌ Помилка: ${err.message}`,
          createdAt: new Date().toISOString(),
        }]);
        setText(msg);
      } finally {
        setSending(false);
      }
      return;
    }

    try {
      const newMsg = await api.sendChatMessage(msg, selectedUser?._id);
      setMessages((prev) => [...prev.filter((m) => m._id !== newMsg._id), newMsg].sort(byTime));
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);
    } catch (err) {
      setText(msg);
      if (!err?.silent) Alert.alert("Не надіслано", err.network ? "Немає зв'язку з сервером. Спробуйте ще раз." : err.message);
    } finally {
      setSending(false);
    }
  }

  function confirmDelete(m) {
    Alert.alert("Видалити повідомлення?", "Його не буде видно нікому — ні тут, ні на сайті.", [
      { text: "Скасувати", style: "cancel" },
      {
        text: "Видалити",
        style: "destructive",
        onPress: async () => {
          try {
            await api.deleteChatMessage(m._id);
            setMessages((prev) => prev.filter((x) => x._id !== m._id));
          } catch (err) {
            if (!err?.silent) Alert.alert("Не видалено", err.network ? "Немає зв'язку з сервером." : err.message);
          }
        },
      },
    ]);
  }

  // Файл: будь-який (фото — з галереї через системний вибір файлів), до 20 МБ.
  // Підпис — те, що вже набрано в полі.
  async function pickAndSend() {
    if (uploading) return;
    let picked;
    try {
      picked = await DocumentPicker.getDocumentAsync({ type: "*/*", copyToCacheDirectory: true, multiple: false });
    } catch (err) {
      Alert.alert("Не вдалося вибрати файл", err.message);
      return;
    }
    const f = picked?.assets?.[0];
    if (picked?.canceled || !f) return;
    if (f.size && f.size > MAX_FILE) { Alert.alert("Файл завеликий", "Не більше 20 МБ."); return; }

    const caption = text.trim();
    setUploading(true);
    try {
      const doUpload = async () => {
        const { url, headers } = await api.chatUploadRequest({ name: f.name, mime: f.mimeType, recipientId: selectedUser?._id, text: caption });
        const r = await FileSystem.uploadAsync(url, f.uri, {
          httpMethod: "POST",
          uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
          headers,
        });
        return { r, token: headers.Authorization?.slice(7) };
      };
      let { r, token } = await doUpload();
      if (r.status === 401 && token && (await refreshToken(token)) === "ok") ({ r } = await doUpload());
      let body = null;
      try { body = JSON.parse(r.body); } catch {}
      if (r.status !== 201 || !body?._id) throw new Error(body?.error || `HTTP ${r.status}`);
      setMessages((prev) => [...prev.filter((m) => m._id !== body._id), body].sort(byTime));
      if (caption) { setText(""); setInputHeight(42); }
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 150);
    } catch (err) {
      Alert.alert("Файл не надіслано", /network|connect|timeout/i.test(err.message) ? "Немає зв'язку з сервером. Спробуйте ще раз." : err.message);
    } finally {
      setUploading(false);
    }
  }

  function selectUser(u) {
    setSelectedUser(u);
    setMessages([]);
    setLoading(u?._id !== "ai");
  }

  return (
    // Безпечні зони вже враховані: верх — макетом вкладок, низ — нижньою панеллю
    <View style={s.container}>
      {/* Таби розмов — зовні KAV, щоб не зміщувались при клавіатурі */}
      <View style={s.header}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: "row", gap: 6, alignItems: "center", paddingRight: 8 }}>
          <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
            <TouchableOpacity
              style={[s.tab, !selectedUser && s.tabActive]}
              onPress={() => selectUser(null)}
            >
              <Text style={[s.tabText, !selectedUser && s.tabTextActive]}>💬 Загальний</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[s.tab, isAIChat && s.tabAI]}
              onPress={() => selectUser(AI_USER)}
            >
              <Text style={[s.tabText, isAIChat && s.tabTextActive]}>🤖 AI</Text>
            </TouchableOpacity>

            {users.map((u) => {
              const unreadCount = unread[u._id] || 0;
              const isActive = selectedUser?._id === u._id;
              return (
                <TouchableOpacity
                  key={u._id}
                  style={[s.tab, isActive && s.tabActive]}
                  onPress={() => selectUser(u)}
                >
                  <Text style={[s.tabText, isActive && s.tabTextActive]}>
                    {u.email.split("@")[0]}
                  </Text>
                  {unreadCount > 0 && (
                    <View style={s.badge}><Text style={s.badgeText}>{unreadCount}</Text></View>
                  )}
                </TouchableOpacity>
              );
            })}
            {!isAIChat && (
              <TouchableOpacity style={s.tab} onPress={() => setShowPicker(true)}>
                <Text style={s.tabText}>+ Новий</Text>
              </TouchableOpacity>
            )}
          </View>
        </ScrollView>
      </View>

      {/* Повідомлення + поле вводу. Відступ від клавіатури рахує useKeyboardInset (KeyboardAvoidingView
          на Android edge-to-edge лишав поле під клавіатурою) */}
      <View ref={kb.ref} onLayout={kb.onLayout} style={{ flex: 1 }} collapsable={false}>
      <View style={{ flex: 1, paddingBottom: kb.inset }}>
        <FlatList
          ref={listRef}
          data={withDays(messages)}
          keyExtractor={(m) => m._id}
          contentContainerStyle={{ padding: 12, gap: 6, flexGrow: 1 }}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
          onLayout={() => listRef.current?.scrollToEnd({ animated: false })}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => item.day ? <DaySeparator label={item.label} /> : (
            <MessageBubble
              msg={item}
              myId={myId}
              canDelete={!isAIChat && !!myId && (item.senderId === myId || isAdmin)}
              onDelete={confirmDelete}
            />
          )}
          ListEmptyComponent={
            !loading && (
              <Text style={s.empty}>
                {isAIChat
                  ? "Привіт! Я можу:\n📋 Переглядати та створювати задачі\n🔍 Шукати інформацію в інтернеті\n💡 Допомагати з рішеннями для дому"
                  : "Немає повідомлень. Напишіть перше!"}
              </Text>
            )
          }
        />

        {/* "Думаю..." для AI */}
        {sending && isAIChat && (
          <View style={{ paddingHorizontal: 12, paddingBottom: 6 }}>
            <View style={s.bubbleAI}>
              <Text style={s.bubbleNameAI}>🤖 AI</Text>
              <Text style={s.bubbleText}>Думаю...</Text>
            </View>
          </View>
        )}

        <View style={s.inputRow}>
          {!isAIChat && (
            <TouchableOpacity
              style={[s.attachBtn, uploading && s.sendBtnDisabled]}
              onPress={pickAndSend}
              disabled={uploading}
              accessibilityLabel="Надіслати файл"
            >
              {uploading ? <ActivityIndicator size="small" color="#9ca3af" /> : <Text style={s.attachIcon}>📎</Text>}
            </TouchableOpacity>
          )}
          <TextInput
            style={[s.input, isAIChat && s.inputAI, { height: Math.min(Math.max(fs(42, fontScale), inputHeight), fs(120, fontScale)) }]}
            value={text}
            onChangeText={setText}
            onContentSizeChange={(e) => setInputHeight(e.nativeEvent.contentSize.height)}
            placeholder={isAIChat ? "Запитай AI агента..." : "Повідомлення..."}
            placeholderTextColor="#6b7280"
            multiline
            maxLength={2000}
          />
          <TouchableOpacity
            style={[s.sendBtn, isAIChat && s.sendBtnAI, (!text.trim() || sending) && s.sendBtnDisabled]}
            onPress={send}
            disabled={!text.trim() || sending}
          >
            {sending ? <ActivityIndicator size="small" color="#fff" /> : <Text style={s.sendIcon}>▶</Text>}
          </TouchableOpacity>
        </View>
      </View>
      </View>

      <UserPicker
        visible={showPicker}
        onClose={() => setShowPicker(false)}
        onSelect={(u) => {
          if (!users.find((x) => x._id === u._id)) setUsers((prev) => [...prev, u]);
          selectUser(u);
        }}
      />
    </View>
  );
}
