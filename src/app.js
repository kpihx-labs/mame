import {showPiDialog} from "./pi-shell.js";
import {themeControl} from "./theme.js";
import {readConfig, settingsBundle, translator, validate, withSettings} from "./config.js";
import {exchangeState, readSaveFile, saveFile} from "./states.js";
import {importStore, inspectZip, previewUrl} from "./imports.js";

const $ = id => document.getElementById(id);
const ui = Object.fromEntries([...document.querySelectorAll("[id]")].map(node => [node.id, node]));
const shell = themeControl(ui.theme);
const root = new URL("../", import.meta.url);
const params = new URLSearchParams(location.search);
const probe = params.get("probe") === "1";
const storage = {
  read(key) { try { return localStorage.getItem(key); } catch { return null; } },
  write(key, value) { try { localStorage.setItem(key, value); } catch { /* private browsing */ } }
};
const settingsKey = "arcade-settings-v1";

let base, config, t, language, selected, session, frame, launchController, noticeTimer;
let groups = new Map(), catalog = new Map(), dependencies = new Map(), listButtons = [];
let paused = false, autoPaused = false, captureKey = null, cacheAbsent = false;
let volume, pendingSave = Promise.resolve(), saveImport;
let corePreferences = {};
let imported = [], importIndex = {}, importIndexReady, importing = false;
const active = new Map();

function text(id, value) { $(id).textContent = value; }
function make(tag, label) {
  const element = document.createElement(tag);
  if (label !== undefined) element.textContent = label;
  return element;
}

function populate(select, choices, current) {
  select.replaceChildren(...choices.map(([value, name]) => {
    const option = make("option", name);
    option.value = value;
    return option;
  }));
  if (choices.some(([value]) => value === current)) select.value = current;
}

function status(state, detail = "") {
  document.body.dataset.state = state;
  document.body.dataset.detail = detail;
}

function announce(message) {
  text("notice", message);
  ui.notice.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { ui.notice.hidden = true; }, 7000);
}

function idle(title, message, setup = false) {
  ui["selection-preview"].hidden = true;
  ui.idle.hidden = false;
  ui.screen.hidden = true;
  text("idle-title", title);
  text("idle-message", message);
  ui.setup.hidden = !setup;
}

function previewTile(entry, selected = false) {
  const tile = make("div");
  tile.className = "art-tile";
  const art = entry.preview;
  if (!art) return tile;
  const image = make("img");
  image.alt = selected ? t(`preview.${art.kind}`) : "";
  image.loading = selected ? "eager" : "lazy";
  image.decoding = "async";
  image.width = art.width;
  image.height = art.height;
  tile.dataset.kind = art.kind;
  tile.dataset.pixelated = art.kind === "snap" || art.kind === "title";
  image.onload = () => tile.classList.add("loaded");
  image.onerror = () => {
    image.remove();
    tile.classList.remove("loaded");
    if (selected && tile.isConnected && !ui["selection-preview"].hidden) {
      text("preview-kind", t("preview.unavailable"));
    }
  };
  image.src = art.data ?? endpoint(art.path);
  tile.append(image);
  return tile;
}

function showPreview(entry, message = "", setup = false) {
  ui.idle.hidden = true;
  ui.screen.hidden = true;
  ui["selection-preview"].hidden = false;
  ui["preview-media"].replaceChildren(previewTile(entry, true));
  text("preview-kind", t(entry.preview ? `preview.${entry.preview.kind}` : "preview.unavailable"));
  text("preview-detail", message);
  ui["preview-setup"].hidden = !setup;
}

function activePack() {
  const packs = groups.get(selected);
  return packs?.find(pack => pack.profile === ui.core.value) ?? packs?.find(playable) ?? packs?.[0];
}

const independent = {status: "ready", options: [], missing: []};
function dependency(pack) { return pack.localFirmware ?? (pack.dependency === null ? independent : dependencies.get(pack.dependency)); }
function playable(pack) { return (pack.local || !cacheAbsent) && dependency(pack)?.status === "ready"; }
function verified(pack) { return playable(pack) && pack.verified === true; }
const cleanKey = code => code.replace(/^Key|^Digit|^Arrow/, "");

function renderLanguage() {
  t = translator(config.i18n, language);
  document.documentElement.lang = language;
  shell.refresh();
  document.title = t("app.title");
  for (const node of document.querySelectorAll("[data-text]")) node.textContent = t(node.dataset.text);
  const oldMode = ui.filter.value;
  populate(ui.filter, [["ready", t("library.ready")], ["all", t("library.all")], ["blocked", t("library.blocked")]], oldMode);
  ui.filter.setAttribute("aria-label", t("library.title"));
  ui.search.placeholder = t("library.search");
  ui.search.setAttribute("aria-label", t("library.search"));
  ui.language.setAttribute("aria-label", t("settings.language"));
  ui.slot.setAttribute("aria-label", t("save.slot", {number: ""}).trim());
  populate(ui.slot, Array.from({length: config.core.save.slots}, (_, index) =>
    [String(index + 1), t("save.slot", {number: index + 1})]), ui.slot.value);
  renderSelection();
  renderLibrary();
  if (ui.settings.open) renderSettings();
}

function renderLibrary() {
  const query = ui.search.value.trim().toLocaleLowerCase(language);
  const mode = ui.filter.value;
  const rows = [...catalog.values()].filter(entry => {
    const packs = groups.get(entry.source) ?? [];
    const ready = packs.some(verified);
    if ((mode === "ready" && !ready) || (mode === "blocked" && ready)) return false;
    return [entry, ...packs].some(({title, source, driver, year}) =>
      `${title} ${source} ${driver} ${year}`.toLocaleLowerCase(language).includes(query));
  });
  const activeElement = document.activeElement;
  const focused = listButtons.includes(activeElement) ? activeElement.dataset.source : null;
  listButtons = rows.map(entry => {
    const button = make("button");
    button.type = "button";
    button.dataset.source = entry.source;
    button.setAttribute("aria-pressed", entry.source === selected);
    button.title = entry.title;
    const packs = groups.get(entry.source) ?? [];
    const ready = packs.some(verified);
    const metadata = make("small", [entry.year, entry.local ? t("library.local") : "", t(ready ? "library.ready"
      : packs.some(playable) ? "library.try" : "library.blocked")].filter(Boolean).join(" · "));
    metadata.className = "tile-meta";
    metadata.dataset.ready = Boolean(ready);
    button.append(previewTile(entry), make("span", entry.title), metadata);
    button.onclick = () => select(entry.source);
    return button;
  });
  ui.games.replaceChildren(...listButtons.map(button => {
    const row = make("li");
    const play = make("button", t("player.launch"));
    play.type = "button";
    play.className = "tile-play";
    play.setAttribute("aria-label", `${t("player.launch")} · ${button.title}`);
    play.onclick = () => {
      select(button.dataset.source);
      ui.play.scrollIntoView({block: "nearest"});
      void start();
    };
    row.append(button, play);
    return row;
  }));
  if (focused) listButtons.find(button => button.dataset.source === focused)?.focus();
  text("count", t("library.count", {count: rows.length}));
  ui["no-results"].hidden = Boolean(rows.length) || !catalog.size;
}

function select(source, profile) {
  if (session && source !== selected) void stop();
  selected = source;
  if (!probe && source) storage.write("arcade-game", source);
  const packs = groups.get(source) ?? [];
  const best = packs.find(playable) ?? packs[0];
  const choices = best ? [["auto", t("settings.automatic", {core: config.core.profiles[best.profile].label})],
    ...packs.map(pack => [pack.profile, config.core.profiles[pack.profile].label])] : [];
  populate(ui.core, choices, profile ?? corePreferences[source]);
  populate(ui["settings-core"], choices, ui.core.value);
  ui["settings-core-control"].hidden = !best;
  renderSelection();
  for (const button of listButtons) button.setAttribute("aria-pressed", button.dataset.source === selected);
}

function renderSelection() {
  const pack = session?.pack ?? activePack();
  const firmware = pack && dependency(pack);
  const entry = catalog.get(selected);
  text("selected", entry?.title ?? t("player.idle"));
  text("metadata", [pack?.year || entry?.year, pack?.driver || entry?.driver,
    pack?.family && pack.family !== "arcade" ? pack.family.toUpperCase() : "",
    pack ? config.core.profiles[pack.profile].label : ""].filter(Boolean).join(" · "));
  ui["core-control"].hidden = !pack;
  ui["bios-control"].hidden = !firmware?.options.length;
  if (firmware) populate(ui.bios, firmware.options.map(choice => [choice.id, choice.label]), ui.bios.value);
  ui.play.disabled = Boolean(session && !session.ready);
  ui.play.textContent = t(probe ? "player.probe" : "player.launch");
  ui.stop.hidden = !session;
  ui.core.disabled = Boolean(session);
  ui.bios.disabled = Boolean(session);
  ui.pause.hidden = !session?.ready;
  ui.fullscreen.hidden = config.display.fullscreen === false || !session?.ready;
  ui["state-controls"].hidden = !(session?.ready && config.rules.allowSaveStates && runtime()?.supportsSave());
  ui["sram-controls"].hidden = !session?.ready;
  if (session) return;
  if (!entry) {
    idle(t("bootstrap.missing"), t("bootstrap.hint"), true);
    status("empty");
  } else if (!pack?.local && (!groups.size || cacheAbsent)) {
    showPreview(entry, t("bootstrap.missing"), true);
    status("empty");
  } else if (!pack) {
    showPreview(entry, t(entry.inputNeeded ? "preview.inputNeeded" : "preview.catalogOnly", {source: entry.source}), true);
    status("catalog-only");
  } else if (firmware?.status !== "ready") {
    const missing = firmware.missing.join(", ");
    showPreview(entry, t("player.firmwareHint", {files: missing}));
    status("blocked", missing);
  } else {
    showPreview(entry);
    status("idle");
  }
}

function currentDisplay() {
  return config.display.profiles.find(profile => profile.id === ui.display.value)
    ?? config.display.profiles.find(profile => profile.id === config.display.defaultProfile);
}

function resize() {
  const pack = session?.pack;
  if (!pack) return;
  const profile = currentDisplay();
  const raster = {...config.display.fallbackRaster, ...pack.video};
  const aspect = profile.aspect === "cabinet" ? raster.aspectx / raster.aspecty : raster.width / raster.height;
  const box = ui.stage.getBoundingClientRect();
  let height = Math.min(box.height - 2, box.width / aspect);
  const multiple = Math.floor(height / raster.height);
  if (profile.scale === "integer" && multiple > 0) height = multiple * raster.height;
  ui.screen.style.width = `${Math.max(1, Math.floor(height * aspect))}px`;
  ui.screen.style.height = `${Math.max(1, Math.floor(height))}px`;
  ui.screen.dataset.filter = profile.filter;
  runtime()?.setFilter(profile.filter);
}

const runtime = () => frame?.contentWindow?.arcadeRuntime;
const endpoint = path => new URL(path, root);
const hex = data => Array.from(new Uint8Array(data), byte => byte.toString(16).padStart(2, "0")).join("");

async function checkedAsset(entry, signal) {
  let body;
  if (entry.file) body = await entry.file.arrayBuffer();
  else {
    const response = await fetch(endpoint(entry.path), {signal, cache: "no-store"});
    if (!response.ok) throw new Error(t("bootstrap.pack", {path: entry.path}));
    body = await response.arrayBuffer();
  }
  if (body.byteLength !== entry.bytes || ((entry.file || config.rules.requireDigest)
      && hex(await crypto.subtle.digest("SHA-256", body)) !== entry.sha256)) {
    throw new Error(t("bootstrap.pack", {path: entry.path ?? entry.file.name}));
  }
  return body;
}

async function requireRuntime(url, signal) {
  const response = await fetch(url, {method: "HEAD", signal});
  if (!response.ok) throw new Error(t("bootstrap.vendor"));
}

function loadedFrame(signal) {
  const element = make("iframe");
  frame = element;
  element.src = endpoint("src/frame.html");
  element.title = t("player.viewport");
  element.allow = "autoplay; gamepad; fullscreen; screen-wake-lock";
  const loaded = new Promise((resolve, reject) => {
    element.onload = () => element.contentWindow?.arcadeRuntime ? resolve(element) : reject(new Error(t("bootstrap.vendor")));
    element.onerror = () => reject(new Error(t("bootstrap.vendor")));
    signal.addEventListener("abort", () => reject(signal.reason), {once: true});
  });
  ui.screen.replaceChildren(element);
  return loaded;
}

async function start(attempt) {
  if (session) {
    if (session.ready) { setPaused(false); frame?.focus(); }
    return;
  }
  const pack = attempt ?? activePack();
  if (!pack || (!probe && !playable(pack))) {
    announce(ui["selection-preview"].hidden ? ui["idle-message"].textContent : ui["preview-detail"].textContent);
    return;
  }
  const ordered = groups.get(pack.source);
  const next = !probe && ui.core.value === "auto"
    ? ordered.slice(ordered.indexOf(pack) + 1).find(playable) : undefined;
  const profile = config.core.profiles[pack.profile];
  const firmware = dependency(pack);
  const choice = firmware.options.find(item => item.id === ui.bios.value);
  const identity = [pack.profile, pack.sha256, firmware.sha256, choice?.id];
  if (pack.parentFile) identity.push(pack.parentFile.sha256);
  const ticket = {pack, ready: false, key: JSON.stringify(identity)};
  session = ticket;
  const controller = new AbortController();
  launchController = controller;
  const signal = controller.signal;
  status("loading");
  idle(pack.title, t("player.loading"));
  renderSelection();
  const dataPath = endpoint(config.core.dataPath);
  const timeout = setTimeout(() => {
    if (session === ticket && !ticket.ready) {
      controller.abort();
      fail(t("bootstrap.timeout"));
    }
  }, config.core.bootTimeoutMs);

  function fail(error) {
    if (ticket.failed || ticket.ready || session !== ticket) return;
    clearTimeout(timeout);
    ticket.failed = true;
    status("error", error);
    if (probe) {
      text("idle-message", error);
      return;
    }
    void stop(false);
    if (next) {
      announce(t("player.fallback", {core: config.core.profiles[next.profile].label}));
      void start(next);
      return;
    }
    if (pack.local) text("zip-status", t("import.failed"));
    idle(pack.title, t(pack.local ? "import.failed" : error));
    status("error", error);
  }
  try {
    const [rom, bios, parent, sram] = await Promise.all([
      checkedAsset(pack, signal),
      firmware.path || firmware.file ? checkedAsset(firmware, signal) : undefined,
      pack.parentFile ? checkedAsset(pack.parentFile, signal) : undefined,
      probe ? undefined : pendingSave.then(() => exchangeState(sramKey(ticket))).catch(error => {
        announce(error.message);
        return undefined;
      }),
      requireRuntime(new URL(profile.coreFile, dataPath), signal),
      requireRuntime(new URL("emulator.min.js", dataPath), signal),
      loadedFrame(signal)
    ]);
    if (session !== ticket || ticket.failed) return;
    ui.idle.hidden = true;
    ui.screen.hidden = false;
    resize();
    frame.contentWindow.addEventListener("keydown", handleKey, true);
    frame.contentWindow.addEventListener("keyup", handleKey, true);
    frame.contentWindow.addEventListener("blur", releaseKeyboard);
    await runtime().boot({
      profile, pack, rom, bios, biosName: firmware.name ?? firmware.path?.split("/").at(-1), parent, sram,
      dataPath, audit: probe, volume, filter: currentDisplay().filter, color: config.display.theme.accent,
      settings: {...profile.options, ...choice?.settings, rewindEnabled: config.rules.allowRewind ? "enabled" : "disabled"}
    }, {
      error: fail,
      saveError(error) { if (session === ticket) announce(t(error)); },
      async ready() {
        if (pack.local && !pack.verified) {
          text("zip-status", t("import.boot"));
          try {
            const image = await runtime().verifyBoot(signal);
            if (session !== ticket || ticket.failed) return;
            const record = pack.local;
            const preview = {data: await previewUrl(image.blob), width: image.width, height: image.height, kind: "capture"};
            if (session !== ticket || ticket.failed) return;
            const updated = {...record, verification: {...record.verification, [pack.profile]: ticket.key}, preview};
            await importStore("readwrite", store => store.put(updated));
            Object.assign(record, updated);
            pack.verified = true;
            catalog.get(pack.source).preview = preview;
            ordered.sort((left, right) => Number(Boolean(right.verified)) - Number(Boolean(left.verified)));
            text("zip-status", "");
            renderLibrary();
          } catch (error) { fail(error.message); return; }
        }
        if (session !== ticket || ticket.failed) return;
        clearTimeout(timeout);
        ticket.ready = true;
        ticket.sram = sram;
        if (!probe) ticket.saveTimer = setInterval(() => persistSram(ticket), 5000);
        status("running");
        renderSelection();
        renderTouch();
        frame.focus();
      }
    });
  } catch (error) {
    fail(error.message);
  }
}

function stateKey(current, slot = ui.slot.value) { return JSON.stringify([current.key, slot]); }
function sramKey(current) { return JSON.stringify([current.key, "sram"]); }

function persistSram(current) {
  if (!current.ready || current.restoring || probe) return;
  try {
    const data = runtime()?.getSram();
    if (!data?.length || (current.sram?.length === data.length
      && data.every((byte, index) => byte === current.sram[index]))) return;
    pendingSave = pendingSave.then(async () => {
      await exchangeState(sramKey(current), data);
      current.sram = data;
    }).catch(error => announce(error.message));
  } catch (error) { announce(error.message); }
}

async function stateAction(saving) {
  const current = session;
  if (!current?.ready || current.restoring || !config.rules.allowSaveStates || !runtime()?.supportsSave()) return;
  try {
    const key = stateKey(current);
    const stored = await exchangeState(key, saving ? runtime().getState() : undefined);
    if (session !== current || current.restoring) return;
    if (!saving && stored) await restoreState(current, stored);
    if (session !== current) return;
    if (saving || stored) persistSram(current);
    text("state-status", t(saving ? "save.stored" : stored ? "save.loaded" : "save.empty"));
  } catch (error) {
    if (session === current) text("state-status", t(error.message));
  }
}

async function restoreState(current, data) {
  current.restoring = true;
  releaseAll();
  try { await runtime().loadState(new Uint8Array(data)); }
  finally { current.restoring = false; }
}

async function exportSave(type) {
  const current = session;
  if (!current?.ready || current.restoring) return;
  try {
    const data = type === "state" ? runtime().getState() : runtime().getSram();
    if (!data?.length) throw new Error("save.noSram");
    const file = await saveFile(type, current.key, data);
    if (session !== current) return;
    download(file, `${current.pack.driver}-${type}.arcade-save`);
    persistSram(current);
  } catch (error) { text("state-status", t(error.message)); }
}

function chooseSave(type) {
  if (!session?.ready || session.restoring) return;
  saveImport = {type, current: session, slot: ui.slot.value};
  ui["save-file"].click();
}

async function importSave() {
  const input = ui["save-file"];
  const [file] = input.files;
  input.value = "";
  if (!file || !saveImport) return;
  const {type, current, slot} = saveImport;
  saveImport = null;
  try {
    const data = await readSaveFile(file, type, current.key);
    if (session !== current || current.restoring) return;
    if (type === "state") {
      await restoreState(current, data);
      await exchangeState(stateKey(current, slot), data);
    } else {
      current.restoring = true;
      try {
        await pendingSave;
        if (session !== current) return;
        runtime().loadSram(data);
        await exchangeState(sramKey(current), data);
        current.sram = data;
      } finally { current.restoring = false; }
    }
    if (session === current) text("state-status", t("save.imported"));
  } catch (error) {
    if (session === current) text("state-status", t(error.message));
  }
}

async function stop(restore = true) {
  const current = session;
  if (!current) return;
  const save = current.ready && config.rules.saveOnExit && config.rules.allowSaveStates && runtime()?.supportsSave();
  clearInterval(current.saveTimer);
  persistSram(current);
  const key = stateKey(current);
  let state;
  try { if (save) state = runtime().getState(); } catch (error) { announce(error.message); }
  session = null;
  launchController?.abort();
  releaseAll();
  frame?.remove();
  frame = null;
  ui.touch.hidden = true;
  ui.screen.hidden = true;
  paused = false;
  autoPaused = false;
  text("state-status", "");
  if (restore) renderSelection();
  else {
    ui.stop.hidden = true;
    ui.play.hidden = false;
    ui.play.disabled = false;
    ui.core.disabled = false;
    ui.bios.disabled = false;
  }
  if (state) {
    try { await exchangeState(key, state); } catch (error) { announce(error.message); }
  }
}

function drive(source, player, action, held) {
  const input = config.controls.actions[action];
  const id = `${player}/${input}`;
  if (!session?.ready || session.restoring || paused || input === undefined) return;
  const inputs = active.get(id) ?? new Set();
  const before = inputs.size > 0;
  if (held) inputs.add(source); else inputs.delete(source);
  if (inputs.size) active.set(id, inputs); else active.delete(id);
  if (before !== (inputs.size > 0)) runtime()?.input(player, input, inputs.size > 0);
}

function releaseMatching(check) {
  for (const [id, sources] of active) {
    for (const source of sources) if (check(source)) sources.delete(source);
    if (!sources.size) {
      active.delete(id);
      const [player, input] = id.split("/").map(Number);
      runtime()?.input(player, input, false);
    }
  }
}

const releaseAll = () => releaseMatching(() => true);
const releaseKeyboard = () => releaseMatching(source => source.startsWith("key:"));

function handleKey(event) {
  if (!session?.ready || ui.settings.open || event.metaKey || event.ctrlKey || event.altKey
      || event.composedPath().some(node => /^(INPUT|SELECT|BUTTON|TEXTAREA)$/.test(node.tagName))) return;
  for (const player of config.controls.players) {
    const action = Object.keys(player.keyboard).find(name => player.keyboard[name] === event.code);
    if (!action) continue;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat) drive(`key:${event.code}`, player.index, action, event.type === "keydown");
    break;
  }
}

function gamepads() {
  if (!config) return;
  const pads = navigator.getGamepads?.() ?? [];
  if (ui.settings.open) {
    text("pad-status", t("settings.connected", {number: [...pads].filter(Boolean).length}));
  }
  if (session?.ready && !ui.settings.open && !document.hidden) {
    for (const player of config.controls.players) {
      const pad = pads[player.gamepad.index];
      const {buttons, axes, deadzone} = player.gamepad;
      for (const [action, index] of Object.entries(buttons)) {
        drive(`pad:${player.index}:button:${index}`, player.index, action, Boolean(pad?.buttons[index]?.pressed));
      }
      for (const [action, [index, direction]] of Object.entries(axes)) {
        drive(`pad:${player.index}:axis:${index}:${direction}`, player.index, action, (pad?.axes[index] ?? 0) * direction > deadzone);
      }
    }
  }
  requestAnimationFrame(gamepads);
}

function renderTouch() {
  const {touch} = config.display;
  ui.touch.hidden = !session?.ready || touch === "never";
  ui.touch.classList.toggle("auto", touch === "auto");
  const player = config.controls.players[0].index;
  ui.touch.replaceChildren(...config.controls.touchGroups.map(group => {
    const row = make("div");
    for (const action of group) {
      if (action === null) continue;
      const button = make("button", t(`action.${action}`));
      button.type = "button";
      button.onpointerdown = event => {
        button.setPointerCapture(event.pointerId);
        button.dataset.held = "true";
        drive(`touch:${event.pointerId}`, player, action, true);
      };
      button.onpointerup = button.onpointercancel = button.onlostpointercapture = event => {
        button.dataset.held = "false";
        drive(`touch:${event.pointerId}`, player, action, false);
      };
      row.append(button);
    }
    return row;
  }));
}

function setPaused(next) {
  if (!session?.ready || session.restoring || paused === next) return;
  paused = next;
  if (paused) releaseAll();
  runtime()?.setPaused(paused);
  text("pause", t(paused ? "player.resume" : "player.pause"));
  status(paused ? "paused" : "running");
}

function updateSetting(change) {
  const candidate = structuredClone(config);
  try {
    change(candidate);
    validate(candidate);
    releaseAll();
    config = candidate;
    storage.write(settingsKey, JSON.stringify(settingsBundle(config)));
    text("settings-status", "");
    return true;
  } catch (error) {
    text("settings-status", t("settings.invalid", {error: error.message}));
    return false;
  }
}

function renderSettings() {
  const rules = ui["settings-rules"];
  rules.replaceChildren();
  for (const name of ["allowSaveStates", "allowRewind", "pauseWhenHidden", "saveOnExit"]) {
    const caption = make("label", t(`settings.${name}`));
    const input = make("input");
    input.type = "checkbox";
    input.setAttribute("role", "switch");
    input.checked = config.rules[name];
    input.onchange = () => {
      if (!updateSetting(candidate => { candidate.rules[name] = input.checked; })) {
        input.checked = config.rules[name];
        return;
      }
      renderSelection();
      if (name === "allowRewind" && session?.ready) text("settings-status", t("player.restart"));
    };
    caption.append(input);
    rules.append(caption);
  }
  const entries = config.controls.players.map(player => {
    const group = make("details");
    group.append(make("summary", t("settings.player", {number: player.index + 1})));
    const columns = make("div");
    columns.className = "bind-row";
    columns.append(make("span"), ...["key", "button", "axis"].map(name => make("small", t(`settings.${name}`))));
    group.append(columns);
    for (const action of Object.keys(config.controls.actions)) {
      const row = make("div");
      row.className = "bind-row";
      const label = t(`action.${action}`);
      const key = make("button", cleanKey(player.keyboard[action] ?? t("settings.none")));
      key.type = "button";
      key.setAttribute("aria-label", `${label} · ${t("settings.key")}`);
      key.onclick = () => {
        if (captureKey) captureKey.button.textContent = captureKey.previous;
        captureKey = {player: player.index, action, button: key, previous: key.textContent};
        key.textContent = t("settings.record");
      };
      key.onblur = () => {
        if (captureKey?.button !== key) return;
        key.textContent = captureKey.previous;
        captureKey = null;
      };
      const pad = make("input");
      pad.type = "number";
      pad.min = "0";
      pad.max = "63";
      pad.value = player.gamepad.buttons[action] ?? "";
      pad.setAttribute("aria-label", `${label} · ${t("settings.button")}`);
      pad.onchange = () => {
        if (!updateSetting(candidate => {
          const map = candidate.controls.players.find(item => item.index === player.index).gamepad.buttons;
          if (pad.value === "") delete map[action]; else map[action] = Number(pad.value);
        })) pad.value = player.gamepad.buttons[action] ?? "";
      };
      const axis = make("select");
      axis.setAttribute("aria-label", `${label} · ${t("settings.axis")}`);
      populate(axis, [["", t("settings.none")], ...Array.from({length: 32}, (_, index) => [index, -1, 1])
        .flatMap(([index, ...directions]) => directions.map(direction => [`${index},${direction}`, `${index} ${direction > 0 ? "+" : "−"}`]))],
      player.gamepad.axes[action]?.toString() ?? "");
      axis.onchange = () => {
        if (!updateSetting(candidate => {
          const map = candidate.controls.players.find(item => item.index === player.index).gamepad.axes;
          if (!axis.value) delete map[action]; else map[action] = axis.value.split(",").map(Number);
        })) axis.value = player.gamepad.axes[action]?.toString() ?? "";
      };
      row.append(make("span", label), key, pad, axis);
      group.append(row);
    }
    const label = make("label", t("settings.deadzone") + " ");
    const deadzone = make("input");
    deadzone.type = "range";
    deadzone.min = "0";
    deadzone.max = ".99";
    deadzone.step = ".01";
    deadzone.value = player.gamepad.deadzone;
    const output = make("output", deadzone.value);
    deadzone.oninput = () => { output.value = deadzone.value; };
    deadzone.onchange = () => {
      if (!updateSetting(candidate => {
        candidate.controls.players.find(item => item.index === player.index).gamepad.deadzone = Number(deadzone.value);
      })) deadzone.value = player.gamepad.deadzone;
    };
    label.append(deadzone, output);
    group.append(label);
    const padLabel = make("label", t("settings.padIndex") + " ");
    const padIndex = make("input");
    Object.assign(padIndex, {type: "number", min: "0", max: "31", value: player.gamepad.index});
    padIndex.onchange = () => {
      if (!updateSetting(candidate => {
        candidate.controls.players.find(item => item.index === player.index).gamepad.index = padIndex.valueAsNumber;
      })) padIndex.value = player.gamepad.index;
    };
    padLabel.append(padIndex);
    group.append(padLabel);
    return group;
  });
  const touch = make("details");
  touch.append(make("summary", t("settings.touch")));
  const actions = [["", t("settings.none")], ...Object.keys(config.controls.actions)
    .map(action => [action, t(`action.${action}`)])];
  config.controls.touchGroups.forEach((group, rowIndex) => {
    const row = make("div");
    row.className = "touch-bindings";
    group.forEach((action, slot) => {
      const label = make("label", String(slot + 1) + " ");
      const picker = make("select");
      picker.setAttribute("aria-label", `${t("settings.touch")} ${rowIndex + 1} · ${slot + 1}`);
      populate(picker, actions, action ?? "");
      picker.onchange = () => {
        if (updateSetting(candidate => {
          candidate.controls.touchGroups[rowIndex][slot] = picker.value || null;
        })) renderTouch();
        else picker.value = config.controls.touchGroups[rowIndex][slot] ?? "";
      };
      label.append(picker);
      row.append(label);
    });
    touch.append(row);
  });
  ui.bindings.replaceChildren(...entries, touch);
}

function addImportedPacks() {
  const files = new Map([...imported].sort((a, b) => a.addedAt - b.addedAt).map(record => [record.driver, record]));
  for (const record of imported) {
    if (record.firmware) continue;
    const source = `import/${record.sha256}/${record.driver}`;
    const candidates = Object.hasOwn(importIndex, record.driver) ? importIndex[record.driver] : undefined;
    const fallback = config.packs.packs.filter(pack => pack.driver === record.driver);
    const profiles = candidates ? Object.keys(candidates) : [...new Set([
      ...fallback.map(pack => pack.profile), ...Object.keys(config.core.profiles)
    ])];
    const packs = profiles.filter(profile => Object.hasOwn(config.core.profiles, profile)).map(profile => {
      const meta = candidates?.[profile] ?? fallback.find(pack => pack.profile === profile) ?? {};
      const bios = files.get(meta.firmware);
      const dependencyId = meta.dependency ?? (meta.firmware === "neogeo" ? profile
        : meta.firmware ? `${profile}-${meta.firmware}` : null);
      const builtIn = !cacheAbsent && dependencies.get(dependencyId);
      const localFirmware = bios ? {...independent, ...bios, name: `${bios.driver}.zip`,
        options: builtIn?.options ?? []} : builtIn || (dependencyId
        ? {status: "missing-firmware", missing: [`${meta.firmware ?? "neogeo"}.zip`], options: []}
        : independent);
      const parentFile = files.get(meta.parent);
      const choice = localFirmware.options[0]?.id;
      const identity = [profile, record.sha256, localFirmware.sha256, choice];
      if (parentFile) identity.push(parentFile.sha256);
      return {...meta, source, profile, dependency: null, localFirmware, parentFile, local: record,
        driver: record.driver, title: meta.title ?? record.driver, video: meta.video ?? {},
        verified: record.verification?.[profile] === JSON.stringify(identity),
        file: record.file, bytes: record.bytes, sha256: record.sha256};
    }).sort((left, right) => Number(Boolean(right.verified)) - Number(Boolean(left.verified)));
    groups.set(source, packs);
    const first = packs[0];
    catalog.set(source, {source, driver: record.driver, local: true, title: first?.title ?? record.driver,
      year: first?.year ?? "", preview: record.preview
        ?? [...catalog.values()].find(entry => entry.driver === record.driver && entry.source !== source)?.preview});
  }
}

function loadImportIndex() {
  importIndexReady ??= fetch(endpoint("work/import-index.json"))
    .then(response => response.ok ? response.json() : {})
    .then(index => { importIndex = index; })
    .catch(() => {});
  return importIndexReady;
}

async function importFiles(files) {
  if (!files.length || importing) return;
  importing = true;
  text("zip-status", t("import.loading"));
  const errors = [];
  const games = [];
  let count = 0;
  try {
    await loadImportIndex();
    for (const file of files) {
      try {
        const record = await inspectZip(file, config.rules.maxZipBytes);
        const existing = imported.find(entry => entry.sha256 === record.sha256 && entry.driver === record.driver);
        if (!existing) {
          record.id = `${record.driver}/${record.sha256}`;
          record.addedAt = Date.now();
          await importStore("readwrite", store => store.put(record));
          imported.push(record);
        }
        count++;
        if (!record.firmware) games.push(`import/${record.sha256}/${record.driver}`);
      } catch (error) { errors.push(`${file.name} · ${t(error.message)}`); }
    }
    addImportedPacks();
    if (games.length) {
      ui.filter.value = "all";
      ui.search.value = "";
      if (!session) select(games[0]);
    } else if (selected && !session) select(selected);
    renderLibrary();
    const summary = count ? t(count === 1 ? "import.successOne" : "import.success", {count}) : "";
    text("zip-status", [summary, ...errors].filter(Boolean).join(" "));
  } finally { importing = false; }
}

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = make("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function setCore(value) {
  const previous = session?.pack.profile;
  ui.core.value = ui["settings-core"].value = value;
  corePreferences[selected] = value;
  storage.write("arcade-core-choices", JSON.stringify(corePreferences));
  if (previous && previous !== activePack()?.profile) {
    ui.settings.close();
    void stop();
    void start();
  } else renderSelection();
}

function bindEvents() {
  ui["zip-select"].onclick = () => ui["zip-files"].click();
  ui["zip-files"].onchange = () => {
    void importFiles([...ui["zip-files"].files]);
    ui["zip-files"].value = "";
  };
  for (const type of ["dragover", "drop"]) {
    document.addEventListener(type, event => {
      if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
    });
  }
  ui["zip-drop"].ondragover = event => {
    if (!event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    ui["zip-drop"].dataset.drag = "true";
  };
  ui["zip-drop"].ondragleave = event => {
    if (!ui["zip-drop"].contains(event.relatedTarget)) delete ui["zip-drop"].dataset.drag;
  };
  ui["zip-drop"].ondrop = event => {
    event.preventDefault();
    delete ui["zip-drop"].dataset.drag;
    void importFiles([...event.dataTransfer.files]);
  };
  ui.play.onclick = () => start();
  ui.stop.onclick = () => stop();
  ui.core.onchange = () => setCore(ui.core.value);
  ui["settings-core"].onchange = () => setCore(ui["settings-core"].value);
  ui.volume.oninput = () => {
    volume = ui.volume.valueAsNumber;
    storage.write("arcade-volume", String(volume));
    runtime()?.setVolume(probe ? 0 : volume);
  };
  ui.pause.onclick = () => { setPaused(!paused); if (!paused) frame?.focus(); };
  ui.fullscreen.onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await ui.stage.requestFullscreen();
    } catch (error) { announce(error.message); }
  };
  ui.display.onchange = () => { storage.write("arcade-display", ui.display.value); resize(); };
  ui.search.oninput = ui.filter.onchange = renderLibrary;
  ui.language.onchange = () => {
    language = ui.language.value;
    storage.write("arcade-language", language);
    renderLanguage();
    renderTouch();
  };
  ui.save.onclick = () => stateAction(true);
  ui.load.onclick = () => stateAction(false);
  ui["state-export"].onclick = () => exportSave("state");
  ui["sram-export"].onclick = () => exportSave("sram");
  ui["state-import"].onclick = () => chooseSave("state");
  ui["sram-import"].onclick = () => chooseSave("sram");
  ui["save-file"].onchange = importSave;
  ui["settings-open"].onclick = () => {
    releaseAll();
    renderSettings();
    void showPiDialog(ui.settings, "shape:joystick");
  };
  ui.settings.onclose = () => {
    if (captureKey) captureKey.button.textContent = captureKey.previous;
    captureKey = null;
  };
  window.addEventListener("keydown", event => {
    if (!captureKey || !ui.settings.open || event.repeat || event.isComposing || event.code === "Tab") return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const {player, action, button} = captureKey;
    captureKey = null;
    if (event.code !== "Escape") updateSetting(candidate => {
      const bindings = candidate.controls.players.find(item => item.index === player).keyboard;
      if (event.code === "Backspace") delete bindings[action]; else bindings[action] = event.code;
    });
    button.textContent = cleanKey(config.controls.players.find(item => item.index === player).keyboard[action] ?? t("settings.none"));
  }, true);
  ui.export.onclick = () => {
    download(new Blob([JSON.stringify(settingsBundle(config), null, 2) + "\n"], {type: "application/json"}), "arcade-settings.json");
  };
  ui.import.onclick = () => ui["import-file"].click();
  ui["import-file"].onchange = async () => {
    const [file] = ui["import-file"].files;
    if (!file) return;
    try {
      if (file.size > 1_000_000) throw new Error("JSON exceeds 1 MB");
      const bundle = withSettings(base, JSON.parse(await file.text()));
      storage.write(settingsKey, JSON.stringify(settingsBundle(bundle)));
      text("settings-status", t("player.restart"));
    } catch (error) {
      text("settings-status", t("settings.invalid", {error: error.message}));
    } finally { ui["import-file"].value = ""; }
  };
  ui.reset.onclick = () => {
    storage.write(settingsKey, "null");
    text("settings-status", t("player.restart"));
  };
  window.addEventListener("keydown", handleKey, true);
  window.addEventListener("keyup", handleKey, true);
  window.addEventListener("blur", releaseKeyboard);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      if (session) persistSram(session);
      releaseAll();
      if (!probe && config.rules.pauseWhenHidden && session?.ready && !paused) {
        autoPaused = true;
        setPaused(true);
      }
    } else if (autoPaused) {
      autoPaused = false;
      setPaused(false);
    }
  });
  new ResizeObserver(resize).observe(ui.stage);
}

async function init() {
  base = await readConfig();
  config = base;
  let invalid;
  try {
    const saved = JSON.parse(storage.read(settingsKey) ?? "null");
    if (saved) config = withSettings(base, saved);
  } catch (error) { invalid = error.message; }
  try {
    const choices = JSON.parse(storage.read("arcade-core-choices") ?? "{}");
    if (choices && typeof choices === "object") corePreferences = {...choices};
  } catch { /* use automatic routing */ }
  const savedVolume = storage.read("arcade-volume");
  volume = savedVolume !== null && Number(savedVolume) >= 0 && Number(savedVolume) <= 1
    ? Number(savedVolume) : config.core.volume;
  ui.volume.value = volume;
  dependencies = new Map(config.packs.dependencies.map(entry => [entry.id, entry]));
  for (const pack of [...config.packs.packs].sort((a, b) => a.title.localeCompare(b.title))) {
    if (!groups.has(pack.source)) groups.set(pack.source, []);
    groups.get(pack.source).push(pack);
  }
  const priority = Object.keys(config.core.profiles);
  for (const packs of groups.values()) {
    packs.sort((a, b) => Number(Boolean(b.verified)) - Number(Boolean(a.verified))
      || priority.indexOf(a.profile) - priority.indexOf(b.profile));
  }
  const displayEntries = new Map((config.packs.catalog ?? []).map(entry => [entry.source, entry]));
  for (const [source, packs] of groups) {
    if (!displayEntries.has(source)) displayEntries.set(source, packs.find(playable) ?? packs[0]);
  }
  catalog = new Map([...displayEntries].sort((a, b) => a[1].title.localeCompare(b[1].title)));
  if (groups.size) {
    // All generated ZIPs take this path family, including the firmware. A
    // checkout with a tracked manifest but no prepared content is common.
    const probes = [
      ...config.packs.dependencies.filter(entry => entry.status === "ready" && entry.path),
      ...config.packs.packs.slice(0, 3)
    ];
    const responses = await Promise.all(probes.map(async entry => {
      try { return (await fetch(endpoint(entry.path), {method: "HEAD", cache: "no-store"})).ok; }
      catch { return false; }
    }));
    cacheAbsent = !responses.some(Boolean);
  }
  const i18n = config.i18n;
  const locales = Object.keys(i18n.catalogs);
  const preference = storage.read("arcade-language") ?? navigator.language;
  language = locales.find(locale => locale === preference || locale === preference.split("-")[0]) ?? i18n.canonicalLanguage;
  populate(ui.language, locales.map(entry => [entry, entry]), language);
  ui.language.hidden = locales.length < 2;
  populate(ui.display, config.display.profiles.map(entry => [entry.id, entry.label]),
    storage.read("arcade-display") ?? config.display.defaultProfile);
  t = translator(i18n, language);
  if (!probe) {
    try { imported = await importStore("readonly", store => store.getAll()); }
    catch (error) { text("zip-status", error.message); }
    if (imported.length) {
      await loadImportIndex();
      addImportedPacks();
    }
  }
  bindEvents();
  const requested = config.packs.packs.find(pack => pack.id === params.get("pack"));
  const firstPlayable = [...catalog.keys()].find(source => groups.get(source)?.some(verified));
  const requestedSource = params.get("game") ?? storage.read("arcade-game");
  select(requested?.source ?? (catalog.has(requestedSource) ? requestedSource : firstPlayable)
    ?? catalog.keys().next().value, requested?.profile);
  renderLanguage();
  if (invalid) announce(t("settings.invalid", {error: invalid}));
  requestAnimationFrame(gamepads);
}

init().catch(error => {
  status("configuration-error", error.message);
  idle("Configuration could not be loaded", error.message, true);
});
