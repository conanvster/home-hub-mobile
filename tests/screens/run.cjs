#!/usr/bin/env node
// Тести екранів: кожен файл маршруту з app/ рендериться в Node (react-test-renderer) і на ньому
// натискаються всі кнопки, перемикачі, вводиться текст. Три сценарії: «дані» (fixtures.cjs),
// «сервер 500», «без мережі». Падіння = те, що на телефоні закриває застосунок:
//   • виняток під час рендеру / натискання;
//   • неперехоплений виняток у таймері чи колбеку (у RN — фатальна помилка);
//   • рядок або число поза <Text> (RN: «Text strings must be rendered within a <Text>»).
// Код екранів, src/ і zustand — справжні; підмінено лише нативне (mocks.cjs) і мережу (fetch).
//
//   npm run test:screens            усі екрани
//   npm run test:screens -- chat    лише маршрути, що містять «chat»
// Перед збіркою APK запускається автоматично (eas-build-post-install і scripts/build-apk.sh).
"use strict";
const path = require("path"), fs = require("fs"), Module = require("module");

const ROOT = path.resolve(__dirname, "../..");
const babel = require(require.resolve("@babel/core", { paths: [ROOT] }));
const plug = (n) => require.resolve(n, { paths: [ROOT] });
const BABEL_PLUGINS = [
  [plug("@babel/plugin-transform-react-jsx"), { runtime: "automatic" }],
  plug("@babel/plugin-transform-export-namespace-from"),
  plug("@babel/plugin-transform-modules-commonjs"),
];

const mocks = require("./mocks.cjs");
const { routes, makeToken } = require("./fixtures.cjs");

// ── компіляція коду застосунку (app/, src/, plugins/) на льоту ───────────────────
const inRepo = (f) => f.startsWith(ROOT + path.sep) && !f.includes(`${path.sep}node_modules${path.sep}`) && !f.startsWith(__dirname);
for (const ext of [".js", ".jsx"]) {
  const orig = Module._extensions[ext] || Module._extensions[".js"];
  Module._extensions[ext] = function (mod, filename) {
    if (!inRepo(filename)) return orig(mod, filename);
    const src = fs.readFileSync(filename, "utf8");
    const out = babel.transformSync(src, { filename, babelrc: false, configFile: false, sourceMaps: "inline", plugins: BABEL_PLUGINS });
    mod._compile(out.code, filename);
  };
}
const origLoad = Module._load;
Module._load = function (req, parent, isMain) {
  if (Object.prototype.hasOwnProperty.call(mocks.modules, req)) return mocks.modules[req];
  return origLoad.apply(this, arguments);
};
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (req, parent, ...rest) {
  try { return origResolve.call(this, req, parent, ...rest); }
  catch (e) { // імпорт без розширення .jsx
    for (const ext of [".jsx", "/index.jsx"]) { try { return origResolve.call(this, req + ext, parent, ...rest); } catch {} }
    throw e;
  }
};

const React = require(require.resolve("react", { paths: [ROOT] }));
const TR = require(require.resolve("react-test-renderer", { paths: [ROOT] }));
global.IS_REACT_ACT_ENVIRONMENT = true;
global.__DEV__ = false;
const origConsoleError = console.error;
console.error = (...a) => { const s = String(a[0] || ""); if (/react-test-renderer is deprecated|not wrapped in act|act\(\.\.\.\)/.test(s)) return; mocks.state.log.push(["console.error", s.slice(0, 200)]); };
console.warn = () => {};
console.log = ((orig) => (...a) => { if (process.env.SCREENS_VERBOSE) orig(...a); })(console.log);
const say = (...a) => process.stdout.write(a.join(" ") + "\n");

// ── мережа ───────────────────────────────────────────────────────────────────
let scenario = "ok";
global.fetch = async (url, opts = {}) => {
  if (scenario === "offline") throw new TypeError("Network request failed");
  const u = new URL(String(url));
  const method = (opts.method || "GET").toUpperCase();
  const p = u.pathname.replace(/^\/api/, "");
  if (scenario === "error") return resp(500, { error: "Внутрішня помилка (тест)" });
  let body = null;
  try { body = opts.body && typeof opts.body === "string" ? JSON.parse(opts.body) : null; } catch {}
  for (const [m, re, r] of routes) {
    if (m === method && re.test(p)) return resp(200, typeof r === "function" ? r(u.href, body) : r);
  }
  return resp(404, { error: `немає в fixtures: ${method} ${p}` });
};
function resp(status, data) {
  const text = JSON.stringify(data);
  return { ok: status >= 200 && status < 300, status, statusText: String(status), headers: { get: (k) => (/content-type/i.test(k) ? "application/json" : null) },
    json: async () => JSON.parse(text), text: async () => text, blob: async () => ({}), arrayBuffer: async () => new ArrayBuffer(0) };
}
global.AbortController = global.AbortController || class { constructor() { this.signal = {}; } abort() {} };

// ── таймери: усе, що екран лишив, прибираємо після нього ───────────────────────────
const timers = new Set();
const T = { setTimeout: global.setTimeout, setInterval: global.setInterval, clearTimeout: global.clearTimeout, clearInterval: global.clearInterval };
let fatal = [];
const guard = (fn) => function (...a) { try { return fn.apply(this, a); } catch (e) { fatal.push(e); } };
global.setTimeout = (fn, ms, ...a) => { const id = T.setTimeout(guard(() => { timers.delete(id); fn(...a); }), Math.min(ms || 0, 200)); timers.add(id); return id; };
global.setInterval = (fn, ms, ...a) => { const id = T.setInterval(guard(() => fn(...a)), Math.max(ms || 0, 50)); timers.add(id); return id; };
global.clearTimeout = (id) => { timers.delete(id); T.clearTimeout(id); };
global.clearInterval = (id) => { timers.delete(id); T.clearInterval(id); };
global.requestAnimationFrame = (f) => global.setTimeout(() => f(Date.now()), 16);
global.cancelAnimationFrame = (id) => global.clearTimeout(id);
const clearTimers = () => { for (const id of timers) { T.clearTimeout(id); T.clearInterval(id); } timers.clear(); };
process.on("uncaughtException", (e) => fatal.push(e));
process.on("unhandledRejection", (e) => mocks.state.log.push(["unhandledRejection", String(e?.message || e)]));
const sleep = (ms) => new Promise((r) => T.setTimeout(r, ms));

// ── перевірки дерева ─────────────────────────────────────────────────────────
const TEXT_HOSTS = new Set(["Text", "Animated.Text"]);
function strayText(node, parent, out) {
  if (node == null || typeof node === "boolean") return;
  if (typeof node === "string" || typeof node === "number") {
    if (!TEXT_HOSTS.has(parent) && String(node) !== "") out.push(`«${String(node).slice(0, 40)}» у <${parent}>`);
    return;
  }
  if (Array.isArray(node)) return node.forEach((c) => strayText(c, parent, out));
  for (const c of node.children || []) strayText(c, node.type, out);
}
const textOf = (inst) => {
  try {
    return inst.findAll((x) => TEXT_HOSTS.has(x.type)).map((t) => [].concat(t.props.children).filter((c) => typeof c === "string" || typeof c === "number").join("")).join(" ").replace(/\s+/g, " ").slice(0, 50)
      || inst.props.accessibilityLabel || inst.props.title || "";
  } catch { return ""; }
};

// ── маршрути ─────────────────────────────────────────────────────────────────
function routeFiles(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...routeFiles(f));
    else if (/\.(jsx|js)$/.test(e.name)) out.push(f);
  }
  return out.sort();
}
const PARAMS = { "kb-doc": { path: "home/note.md" } };
const SKIP_PRESS = /Вийти|Вихід|Вийти з акаунта/; // вихід лишаємо на кінець — інакше решта кнопок уже без сесії

async function seedStorage() {
  mocks.mem.clear(); mocks.secure.clear();
  mocks.secure.set("homehub.jwt", makeToken());
  mocks.mem.set("auth", JSON.stringify({ user: { id: "u1", _id: "u1", email: "test@example.com", role: "admin" } }));
  mocks.mem.set("settings", JSON.stringify({ localUrl: "http://192.168.1.34", fontScale: 1, showKnowledge: true, showJob: true }));
}

async function act(fn) {
  await TR.act(async () => { await fn(); await sleep(15); });
}

async function runScreen(file, scen) {
  const rel = path.relative(ROOT, file);
  const errors = [];
  fatal = []; mocks.state.alerts.length = 0; mocks.state.log.length = 0; scenario = scen;
  await seedStorage();
  // свіжий екземпляр модулів застосунку (стан zustand, кеші) на кожен прогін
  for (const k of Object.keys(require.cache)) if (inRepo(k)) delete require.cache[k];
  // стан сесії, як після запуску: auth-store читає сховище
  try {
    const auth = require(path.join(ROOT, "src/store/useAuthStore.js"));
    const st = auth.useAuthStore?.getState?.();
    if (st?.init) await st.init(); else if (st?.restore) await st.restore(); else if (st?.load) await st.load();
  } catch (e) { errors.push(`ініціалізація сесії: ${e.message}`); }
  let Screen;
  try { Screen = require(file).default; } catch (e) { return [`імпорт: ${e.stack.split("\n").slice(0, 3).join(" | ")}`]; }
  if (typeof Screen !== "function") return errors; // не екран
  mocks.setRouteParams(PARAMS[path.basename(file).replace(/\.jsx?$/, "")] || {});

  let r;
  const fail = (where, e) => errors.push(`${where}: ${String(e?.message || e).split("\n")[0]}${e?.stack ? " @ " + (e.stack.split("\n").find((l) => l.includes(ROOT) && !l.includes("tests/screens")) || "").trim().replace(ROOT + "/", "") : ""}`);
  const checkTree = (where) => { const out = []; try { strayText(r.toJSON(), "root", out); } catch {} if (out.length) errors.push(`текст поза <Text> (${where}): ${out.slice(0, 3).join("; ")}`); };
  const takeFatal = (where) => { for (const e of fatal.splice(0)) fail(`${where} (таймер/колбек)`, e); };

  try { await act(async () => { r = TR.create(React.createElement(Screen)); }); await act(() => sleep(120)); }
  catch (e) { fail("рендер", e); clearTimers(); return errors; }
  takeFatal("рендер"); checkTree("рендер");

  // Натискаємо все, що натискається; після кожного кроку — перевірка. Нові кнопки (розгорнуті
  // картки, вкладки) підхоплюються наступним проходом. Межа — щоб не крутитись вічно.
  const seen = new Set();
  let presses = 0;
  const LIMIT = Number(process.env.SCREENS_PRESS_LIMIT || 400);
  for (let pass = 0; pass < 3 && presses < LIMIT; pass++) {
    let progressed = false;
    for (let k = 0; presses < LIMIT; k++) {
      let all;
      try {
        all = r.root.findAll((x) => typeof x.type === "string" && (
          typeof x.props.onPress === "function" || typeof x.props.onLongPress === "function" ||
          typeof x.props.onChangeText === "function" || typeof x.props.onValueChange === "function" || typeof x.props.onRefresh === "function"));
      } catch { break; }
      const el = all[k];
      if (!el) break;
      const label = `${el.type}:${textOf(el) || k}`;
      const key = `${pass}|${label}|${k}`;
      if (seen.has(label + "|" + k) && pass > 0) continue;
      seen.add(label + "|" + k);
      if (SKIP_PRESS.test(label)) continue;
      presses++; progressed = true;
      try {
        await act(async () => {
          const p = el.props;
          if (typeof p.onChangeText === "function") { await p.onChangeText("12"); p.onSubmitEditing && (await p.onSubmitEditing({ nativeEvent: { text: "12" } })); p.onContentSizeChange && p.onContentSizeChange({ nativeEvent: { contentSize: { width: 300, height: 90 } } }); }
          else if (typeof p.onValueChange === "function") await p.onValueChange(!p.value);
          else if (typeof p.onPress === "function") await p.onPress({ nativeEvent: {}, preventDefault() {}, stopPropagation() {} });
          else if (typeof p.onLongPress === "function") await p.onLongPress({ nativeEvent: {} });
          else if (typeof p.onRefresh === "function") await p.onRefresh();
        });
        // діалог: натиснути першу «не скасувати» кнопку (так перевіряються й підтвердження)
        while (mocks.state.alerts.length) {
          const a = mocks.state.alerts.shift();
          const b = (a.buttons || []).find((x) => x.style !== "cancel" && typeof x.onPress === "function");
          if (b) await act(async () => { await b.onPress(); });
        }
      } catch (e) { fail(`натискання «${label}»`, e); }
      takeFatal(`після «${label}»`);
      checkTree(`після «${label}»`);
    }
    if (!progressed) break;
  }
  try { await act(async () => { r.unmount(); }); } catch (e) { fail("закриття екрана", e); }
  takeFatal("закриття");
  clearTimers();
  return [...new Set(errors)];
}

(async () => {
  const filter = process.argv[2];
  const files = routeFiles(path.join(ROOT, "app")).filter((f) => !filter || f.includes(filter));
  const SCEN = (process.env.SCREENS_SCENARIOS || "ok,error,offline").split(",");
  const failures = [];
  const t0 = Date.now();
  for (const f of files) {
    for (const sc of SCEN) {
      const errs = await runScreen(f, sc);
      failures.push(...[...new Set(errs)].map((e) => `${path.relative(ROOT, f)} [${sc}] ${e}`));
      say(`${errs.length ? "✗" : "✓"} ${path.relative(ROOT, f)} [${sc}]${errs.length ? " — " + errs.length + " помилк." : ""}`);
    }
  }
  say(`\nЕкранів: ${files.length}, сценаріїв: ${SCEN.length}, за ${((Date.now() - t0) / 1000).toFixed(1)} с`);
  if (failures.length) {
    say(`\n✗ ПРОВАЛЕНО (${failures.length}) — збірку зупинено:\n` + failures.map((x) => "  • " + x).join("\n"));
    process.exit(1);
  }
  say("✓ усі екрани відкриваються, натискання без падінь");
  process.exit(0);
})();
