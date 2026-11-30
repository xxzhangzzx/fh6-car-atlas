/* FH6 atlas loader.
 * 1. Reads data/manifest.json (file names and SHA-256 of every dataset).
 * 2. Loads the core datasets, checks each against its hash and a shape test, and falls back to the copy in
 *    data/last-good/ when a file is missing, damaged or malformed. The site keeps working on the last good data.
 * 3. Fetches the app scripts listed in js/app/files.json and runs them as one script, in order, so the code
 *    behaves exactly like the former single-file page while living in separate files.
 * Tunes, recommendations, liveries and rankings load on demand.
 */
(function () {
  "use strict";

  const SHAPES = {
    catalog: d => d && typeof d === "object" && d.series && d.cars && Array.isArray(d.rewards),
    roster: d => Array.isArray(d) && d.length > 0 && d.every(car => typeof car?.name === "string"),
    tunes: d => d && Array.isArray(d.cars) && d.tunes && typeof d.tunes === "object",
    recommendations: d => d && Array.isArray(d.records),
    i18n: d => d && d.strings && d.cars,
    map: d => d && d.image && Array.isArray(d.points),
    liveries: d => Array.isArray(d),
    rankings: d => d && Array.isArray(d.tracks) && Array.isArray(d.boards)
  };
  const sets = Object.create(null);
  const pending = Object.create(null);
  const fallbacks = [];
  let manifest = null;
  let backup = null;
  const core = ["catalog","roster","i18n","map"];

  function resolveLanguage(mode) {
    if (mode === "zh" || mode === "en") return mode;
    return /^zh(?:[-_]|$)/i.test(navigator.languages?.[0] || navigator.language || "") ? "zh" : "en";
  }

  let preference;
  try { preference = localStorage.getItem("fh6-language"); } catch { /* The system preference still works. */ }
  const initialLanguage = resolveLanguage(preference);
  document.documentElement.lang = initialLanguage === "zh" ? "zh-CN" : "en";
  const loading = document.getElementById("boot-loading");
  if (loading) loading.textContent = initialLanguage === "zh" ? "正在载入图鉴…" : "Loading the atlas…";

  async function text(url, options) {
    const response = await fetch(url, options);
    if (!response.ok) throw new Error(url + " " + response.status);
    return response.text();
  }

  async function sha256(value) {
    if (!window.crypto?.subtle || !window.TextEncoder) return null;
    const bytes = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));
    return [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2,"0")).join("");
  }

  async function readManifest(url) {
    const value = JSON.parse(await text(url,{cache:"no-cache"}));
    if (!value?.datasets || !core.every(name => typeof value.datasets[name]?.file === "string")) {
      throw new Error("bad manifest " + url);
    }
    return value;
  }

  async function readSet(folder, entry, name) {
    if (!entry) throw new Error("no entry for " + name);
    const raw = await text(folder + entry.file + "?v=" + String(entry.sha256 || "").slice(0,12));
    const hash = entry.sha256 ? await sha256(raw) : null;
    if (hash && hash !== entry.sha256) throw new Error(name + ": hash mismatch");
    const value = JSON.parse(raw);
    if (!SHAPES[name] || !SHAPES[name](value)) throw new Error(name + ": unexpected shape");
    return value;
  }

  async function backupManifest() {
    backup ??= readManifest("data/last-good/manifest.json");
    return backup;
  }

  function load(name) {
    if (sets[name]) return Promise.resolve(sets[name]);
    pending[name] ??= (async () => {
      let value;
      try {
        value = await readSet("data/",manifest?.datasets?.[name],name);
      } catch (error) {
        console.warn("FH6 data: using last good copy of " + name,error);
        value = await readSet("data/last-good/",(await backupManifest()).datasets[name],name);
        fallbacks.push(name);
        document.dispatchEvent(new Event("fh6-data-fallback"));
      }
      sets[name] = value;
      return value;
    })();
    pending[name].catch(() => { delete pending[name]; });
    return pending[name];
  }

  window.FH6Data = {
    get(name) {
      if (!sets[name]) throw new Error("FH6 data not loaded: " + name);
      return sets[name];
    },
    peek: name => sets[name] || null,
    load,
    resolveLanguage,
    fallbacks,
    get manifest() { return manifest; }
  };

  function fail(error) {
    console.error(error);
    const box = document.getElementById("results") || document.body;
    const note = document.createElement("p");
    note.className = "data-error";
    note.setAttribute("role","alert");
    note.textContent = initialLanguage === "zh" ? "图鉴数据没有载入，请刷新页面。" : "The atlas data did not load. Please reload the page.";
    loading?.remove();
    box.prepend(note);
  }

  // A tap on the main navigation before the app is ready is remembered and replayed once it is.
  let earlyArea = null;
  const remember = event => {
    const button = event.target.closest?.("[data-area]");
    if (button && document.documentElement.dataset.app !== "ready") earlyArea = button.dataset.area;
  };
  document.addEventListener("click",remember,true);

  async function start() {
    try {
      manifest = await readManifest("data/manifest.json");
    } catch (error) {
      console.warn("FH6 data: manifest unreadable, using last good manifest",error);
      manifest = await backupManifest();
      fallbacks.push("manifest");
    }
    const [files] = await Promise.all([
      text("js/app/files.json",{cache:"no-cache"}).then(JSON.parse),
      ...core.map(load)
    ]);
    const sources = await Promise.all(files.files.map(entry => text("js/app/" + entry.file + "?v=" + String(entry.sha256 || "").slice(0,12))));
    const script = document.createElement("script");
    script.textContent = sources.join("\n") + "\n//# sourceURL=fh6-app.js";
    document.body.append(script);
    document.documentElement.dataset.app = "ready";
    document.removeEventListener("click",remember,true);
    if (earlyArea) document.querySelector(`#primary-nav [data-area="${earlyArea}"]`)?.click();
  }

  start().catch(fail);
})();
