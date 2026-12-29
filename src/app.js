import {readConfig, settingsBundle, translator, validate, withSettings} from "./config.js";
import {exchangeState} from "./states.js";

const $ = id => document.getElementById(id);
const ui = Object.fromEntries([...document.querySelectorAll("[id]")].map(node => [node.id, node]));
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
  image.src = endpoint(art.path);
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
  return packs?.find(pack => pack.profile === ui.core.value) ?? packs?.[0];
}

function dependency(pack) { return dependencies.get(pack.dependency); }
function playable(pack) { return dependency(pack)?.status === "ready"; }
const cleanKey = code => code.replace(/^Key|^Digit|^Arrow/, "");

function renderLanguage() {
  t = translator(config.i18n, language);
  document.documentElement.lang = language;
  document.title = t("app.title");
  for (const node of document.querySelectorAll("[data-text]")) node.textContent = t(node.dataset.text);
  const oldMode = ui.filter.value;
  populate(ui.filter, [["all", t("library.all")], ["ready", t("library.ready")], ["blocked", t("library.blocked")]], oldMode);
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
    const ready = packs.some(playable);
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
    const ready = groups.get(entry.source)?.some(playable);
    const metadata = make("small", [entry.year, t(ready ? "library.ready" : "library.blocked")].filter(Boolean).join(" · "));
    metadata.className = "tile-meta";
    metadata.dataset.ready = Boolean(ready);
    button.append(previewTile(entry), make("span", entry.title), metadata);
    button.onclick = () => select(entry.source);
    return button;
  });
  ui.games.replaceChildren(...listButtons.map(button => {
    const row = make("li");
    row.append(button);
    return row;
  }));
  if (focused) listButtons.find(button => button.dataset.source === focused)?.focus();
  text("count", t("library.count", {count: rows.length}));
  ui["no-results"].hidden = Boolean(rows.length) || !catalog.size;
}

function select(source, profile) {
  if (session && source !== selected) void stop();
  selected = source;
  const packs = groups.get(source);
  if (packs) {
    const preferred = profile ?? packs.find(playable)?.profile ?? packs[0].profile;
    populate(ui.core, packs.map(pack => [pack.profile, config.core.profiles[pack.profile].label]), preferred);
  }
  if (!packs) ui.core.replaceChildren();
  renderSelection();
  for (const button of listButtons) button.setAttribute("aria-pressed", button.dataset.source === selected);
}

function renderSelection() {
  const pack = activePack();
  const firmware = pack && dependency(pack);
  const entry = catalog.get(selected);
  text("selected", entry?.title ?? t("player.idle"));
  text("metadata", [pack?.year || entry?.year, pack?.driver || entry?.driver,
    pack ? config.core.profiles[pack.profile].label : ""].filter(Boolean).join(" · "));
  ui["core-control"].hidden = !pack;
  ui["bios-control"].hidden = !firmware?.options.length;
  if (firmware) populate(ui.bios, firmware.options.map(choice => [choice.id, choice.label]), ui.bios.value);
  ui.play.hidden = Boolean(session || !pack || cacheAbsent);
  ui.play.disabled = !probe && firmware?.status !== "ready";
  ui.play.textContent = t(probe ? "player.probe" : "player.launch");
  ui.stop.hidden = !session;
  ui.core.disabled = Boolean(session);
  ui.bios.disabled = Boolean(session);
  ui.pause.hidden = !session?.ready;
  ui.fullscreen.hidden = config.display.fullscreen === false || !session?.ready;
  ui["state-controls"].hidden = !(session?.ready && config.rules.allowSaveStates && runtime()?.supportsSave());
  if (session) return;
  if (!entry) {
    idle(t("bootstrap.missing"), t("bootstrap.hint"), true);
    status("empty");
  } else if (!groups.size || cacheAbsent) {
    showPreview(entry, t("bootstrap.missing"), true);
    status("empty");
  } else if (!pack) {
    showPreview(entry, t("preview.catalogOnly"));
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
  const response = await fetch(endpoint(entry.path), {signal, cache: "no-store"});
  if (!response.ok) throw new Error(t("bootstrap.pack", {path: entry.path}));
  const body = await response.arrayBuffer();
  if (body.byteLength !== entry.bytes || (config.rules.requireDigest
      && hex(await crypto.subtle.digest("SHA-256", body)) !== entry.sha256)) {
    throw new Error(t("bootstrap.pack", {path: entry.path}));
  }
  return body;
}

async function requireRuntime(url, signal) {
  const response = await fetch(url, {method: "HEAD", signal});
  if (!response.ok) throw new Error(t("bootstrap.vendor"));
}

function loadedFrame() {
  frame = make("iframe");
  frame.src = endpoint("src/frame.html");
  frame.title = t("player.viewport");
  frame.allow = "autoplay; gamepad; fullscreen; screen-wake-lock";
  const loaded = new Promise((resolve, reject) => {
    frame.onload = () => frame?.contentWindow?.arcadeRuntime ? resolve(frame) : reject(new Error(t("bootstrap.vendor")));
    frame.onerror = () => reject(new Error(t("bootstrap.vendor")));
  });
  ui.screen.replaceChildren(frame);
  return loaded;
}

async function start() {
  const pack = activePack();
  if (session || !pack || (!probe && !playable(pack))) return;
  const profile = config.core.profiles[pack.profile];
  const firmware = dependency(pack);
  const choice = firmware.options.find(item => item.id === ui.bios.value);
  const ticket = {pack, ready: false, key: JSON.stringify([pack.profile, pack.sha256, firmware.sha256, choice?.id])};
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
    idle(pack.title, t(error));
    status("error", error);
  }
  try {
    const [rom, bios] = await Promise.all([
      checkedAsset(pack, signal),
      firmware.path ? checkedAsset(firmware, signal) : undefined,
      requireRuntime(new URL(profile.coreFile, dataPath), signal),
      requireRuntime(new URL("emulator.min.js", dataPath), signal),
      loadedFrame()
    ]);
    if (session !== ticket || ticket.failed) return;
    ui.idle.hidden = true;
    ui.screen.hidden = false;
    resize();
    frame.contentWindow.addEventListener("keydown", handleKey, true);
    frame.contentWindow.addEventListener("keyup", handleKey, true);
    frame.contentWindow.addEventListener("blur", releaseKeyboard);
    await runtime().boot({
      core: config.core, profile, pack, rom, bios, biosName: firmware.path?.split("/").at(-1),
      dataPath, audit: probe, filter: currentDisplay().filter, color: config.display.theme.accent,
      settings: {...profile.options, ...choice?.settings, rewindEnabled: config.rules.allowRewind ? "enabled" : "disabled"}
    }, {
      error: fail,
      ready() {
        if (session !== ticket || ticket.failed) return;
        clearTimeout(timeout);
        ticket.ready = true;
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

async function stateAction(saving) {
  const current = session;
  if (!current?.ready || !config.rules.allowSaveStates || !runtime()?.supportsSave()) return;
  try {
    const key = stateKey(current);
    const stored = await exchangeState(key, saving ? runtime().getState() : undefined);
    if (session !== current) return;
    if (!saving && stored) runtime().loadState(new Uint8Array(stored));
    text("state-status", t(saving ? "save.stored" : stored ? "save.loaded" : "save.empty"));
  } catch (error) {
    text("state-status", error.message);
  }
}

async function stop(restore = true) {
  const current = session;
  if (!current) return;
  const save = current.ready && config.rules.saveOnExit && config.rules.allowSaveStates && runtime()?.supportsSave();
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
    ui.core.disabled = false;
    ui.bios.disabled = false;
  }
  if (state) {
    try { await exchangeState(stateKey(current), state); } catch (error) { announce(error.message); }
  }
}

function drive(source, player, action, held) {
  const input = config.controls.actions[action];
  const id = `${player}/${input}`;
  if (!session?.ready || paused || input === undefined) return;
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
  if (!session?.ready || paused === next) return;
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
  const entries = config.controls.players.map(player => {
    const group = make("fieldset");
    group.append(make("legend", t("settings.player", {number: player.index + 1})));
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
      populate(axis, [["", t("settings.none")], ...Array.from({length: 8}, (_, index) => [index, -1, 1])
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
    deadzone.type = "number";
    deadzone.min = "0";
    deadzone.max = ".99";
    deadzone.step = ".01";
    deadzone.value = player.gamepad.deadzone;
    deadzone.onchange = () => {
      if (!updateSetting(candidate => {
        candidate.controls.players.find(item => item.index === player.index).gamepad.deadzone = Number(deadzone.value);
      })) deadzone.value = player.gamepad.deadzone;
    };
    label.append(deadzone);
    group.append(label);
    return group;
  });
  ui.bindings.replaceChildren(...entries);
}

function bindEvents() {
  ui.play.onclick = start;
  ui.stop.onclick = () => stop();
  ui.core.onchange = renderSelection;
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
  ui["settings-open"].onclick = () => {
    releaseAll();
    renderSettings();
    ui.settings.showModal();
  };
  ui.settings.onclose = () => {
    if (captureKey) captureKey.button.textContent = captureKey.previous;
    captureKey = null;
  };
  window.addEventListener("keydown", event => {
    if (!captureKey || !ui.settings.open) return;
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
    const url = URL.createObjectURL(new Blob([JSON.stringify(settingsBundle(config), null, 2) + "\n"], {type: "application/json"}));
    const link = make("a");
    link.href = url;
    link.download = "arcade-settings.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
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
  dependencies = new Map(config.packs.dependencies.map(entry => [entry.id, entry]));
  for (const pack of [...config.packs.packs].sort((a, b) => a.title.localeCompare(b.title))) {
    if (!groups.has(pack.source)) groups.set(pack.source, []);
    groups.get(pack.source).push(pack);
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
  for (const [key, value] of Object.entries(config.display.theme)) {
    if (/^[a-z-]+$/.test(key)) document.documentElement.style.setProperty(`--${key}`, value);
  }
  populate(ui.display, config.display.profiles.map(entry => [entry.id, entry.label]),
    storage.read("arcade-display") ?? config.display.defaultProfile);
  t = translator(i18n, language);
  bindEvents();
  const requested = config.packs.packs.find(pack => pack.id === params.get("pack"));
  const firstPlayable = [...catalog.keys()].find(source => groups.get(source)?.some(playable));
  select(requested?.source ?? firstPlayable ?? catalog.keys().next().value, requested?.profile);
  renderLanguage();
  if (invalid) announce(t("settings.invalid", {error: invalid}));
  requestAnimationFrame(gamepads);
}

init().catch(error => {
  status("configuration-error", error.message);
  idle("Configuration could not be loaded", error.message, true);
});
