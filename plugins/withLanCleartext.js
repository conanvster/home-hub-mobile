// Config-plugin: відкритий HTTP (cleartext) дозволено лише для домашнього сервера.
// Замість глобального android:usesCleartextTraffic="true" — network_security_config.xml:
// усе інше (хмара mytracking.com.ua, unpkg, OSM) — лише HTTPS.
// Параметр hosts — список адрес без схеми й порту (типово 192.168.1.34).
const fs = require("fs");
const path = require("path");
const { withAndroidManifest, withDangerousMod, AndroidConfig } = require("expo/config-plugins");

const XML_NAME = "network_security_config";

function buildXml(hosts) {
  const domains = hosts
    .map((h) => `    <domain includeSubdomains="false">${h}</domain>`)
    .join("\n");
  return `<?xml version="1.0" encoding="utf-8"?>
<!-- Згенеровано plugins/withLanCleartext.js — не редагувати вручну -->
<network-security-config>
  <base-config cleartextTrafficPermitted="false">
    <trust-anchors>
      <certificates src="system" />
    </trust-anchors>
  </base-config>
  <domain-config cleartextTrafficPermitted="true">
${domains}
  </domain-config>
</network-security-config>
`;
}

const DEBUG_XML = `<?xml version="1.0" encoding="utf-8"?>
<!-- Згенеровано plugins/withLanCleartext.js: лише для debug-збірок (Metro по HTTP) -->
<network-security-config>
  <base-config cleartextTrafficPermitted="true" />
</network-security-config>
`;

module.exports = function withLanCleartext(config, props = {}) {
  const hosts = (props.hosts && props.hosts.length ? props.hosts : ["192.168.1.34"])
    .map((h) => String(h).trim())
    .filter((h) => /^[a-zA-Z0-9.\-]+$/.test(h));

  config = withDangerousMod(config, [
    "android",
    async (cfg) => {
      const dir = path.join(cfg.modRequest.platformProjectRoot, "app/src/main/res/xml");
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `${XML_NAME}.xml`), buildXml(hosts));
      // Налагоджувальні збірки (expo run:android, dev client) ходять до Metro на ПК по HTTP:
      // для них — окремий ресурс із дозволом cleartext (у release не потрапляє)
      for (const variant of ["debug", "debugOptimized"]) {
        const vdir = path.join(cfg.modRequest.platformProjectRoot, `app/src/${variant}/res/xml`);
        fs.mkdirSync(vdir, { recursive: true });
        fs.writeFileSync(path.join(vdir, `${XML_NAME}.xml`), DEBUG_XML);
      }
      return cfg;
    },
  ]);

  config = withAndroidManifest(config, (cfg) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults);
    app.$["android:networkSecurityConfig"] = `@xml/${XML_NAME}`;
    // глобальний дозвіл прибираємо: діє лише network_security_config
    delete app.$["android:usesCleartextTraffic"];
    return cfg;
  });

  return config;
};
