const domains = ["core", "packs", "controls", "display", "rules", "i18n"];
const editable = ["controls", "display", "rules", "i18n"];
const safeId = /^[a-z0-9][a-z0-9_-]*$/;
const identifier = value => typeof value === "string" && safeId.test(value);
const safePath = /^(?:[\w.+()-]+\/)*[\w.+()-]+\/?$/;
const digest = /^[a-f0-9]{64}$/;
const color = /^#[a-fA-F0-9]{6}$/;
const keyCode = /^(?:Key[A-Z]|Digit[0-9]|Arrow(?:Up|Down|Left|Right)|[A-Z][A-Za-z0-9]{1,23})$/;
const root = new URL("../", import.meta.url);

const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
const between = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
const enumOf = (value, choices) => choices.includes(value);
const text = value => typeof value === "string" && value.trim().length > 0;
const mapOf = (value, check) => object(value) && Object.entries(value).every(([key, item]) => safeId.test(key) && check(item));
const bools = (value, keys) => keys.every(key => typeof value[key] === "boolean");

function requireValue(condition, path, expected) {
  if (!condition) throw new Error(`${path} requires ${expected}`);
}

function pathIs(value, prefix) {
  return typeof value === "string" && value.startsWith(prefix) && safePath.test(value)
    && value.split("/").filter(Boolean).every(part => part !== "." && part !== "..");
}

function options(value) {
  return object(value) && Object.entries(value).every(([key, item]) =>
    /^[\w .()+/-]+$/.test(key) && ["string", "boolean", "number"].includes(typeof item));
}

function video(value) {
  return object(value) && ["width", "height", "aspectx", "aspecty"].every(key =>
    value[key] === undefined || between(value[key], 1, 8192));
}

export function validate(config) {
  requireValue(object(config), "configuration", "an object");
  for (const name of domains) {
    requireValue(object(config[name]) && config[name].schemaVersion === 1, name, "schemaVersion 1");
  }
  const {core, packs, controls, display, rules, i18n} = config;
  requireValue(core.engine === "emulatorjs" && pathIs(core.dataPath, "vendor/") && core.dataPath.endsWith("/"),
    "core", "an EmulatorJS cache directory");
  requireValue(between(core.bootTimeoutMs, 1000, 180000) && typeof core.volume === "number" && core.volume >= 0 && core.volume <= 1,
    "core", "bootTimeoutMs from 1000 to 180000 and volume from 0 to 1");
  requireValue(object(core.save) && core.save.backend === "indexedDB" && between(core.save.slots, 1, 16),
    "core.save", "indexedDB and 1 to 16 slots");
  requireValue(mapOf(core.profiles, value => object(value) && text(value.label) && identifier(value.core)
    && identifier(value.controlScheme) && pathIs(value.coreFile, "cores/") && options(value.options))
    && Object.keys(core.profiles).length > 0, "core.profiles", "one or more complete runtime profiles");
  requireValue(pathIs(packs.root, "work/") && Array.isArray(packs.packs) && Array.isArray(packs.dependencies),
    "packs", "a work/ root and pack and dependency arrays");
  requireValue(bools(rules, ["allowSaveStates", "allowRewind", "pauseWhenHidden", "saveOnExit", "requireDigest"])
    && between(rules.maxZipBytes, 1, 1073741824) && between(rules.maxPlayers, 1, 4), "rules", "valid limits and behavior flags");
  const file = value => pathIs(value.path, packs.root.replace(/\/$/, "") + "/") && value.path.endsWith(".zip")
    && typeof value.sha256 === "string" && digest.test(value.sha256) && between(value.bytes, 1, rules.maxZipBytes);
  const dependencyIds = new Map();
  for (const entry of packs.dependencies) {
    requireValue(object(entry) && identifier(entry.id) && Object.hasOwn(core.profiles, entry.profile ?? entry.id) && !dependencyIds.has(entry.id)
      && enumOf(entry.status, ["ready", "missing-firmware"]) && Array.isArray(entry.missing)
      && entry.missing.every(text) && Array.isArray(entry.options) && (entry.path === undefined || file(entry)),
      "packs.dependencies", "unique dependencies with firmware status and options");
    dependencyIds.set(entry.id, entry.profile ?? entry.id);
    const optionIds = new Set();
    for (const choice of entry.options) {
      requireValue(object(choice) && identifier(choice.id) && !optionIds.has(choice.id) && text(choice.label)
        && text(choice.member) && options(choice.settings), `packs.dependencies.${entry.id}.options`, "unique BIOS options");
      optionIds.add(choice.id);
    }
    requireValue(entry.status !== "ready" || (entry.path && entry.missing.length === 0),
      `packs.dependencies.${entry.id}`, "a complete firmware archive when ready");
  }
  const packIds = new Set();
  for (const entry of packs.packs) {
    requireValue(object(entry) && identifier(entry.id) && !packIds.has(entry.id) && identifier(entry.driver)
      && Object.hasOwn(core.profiles, entry.profile)
      && (entry.dependency === null || dependencyIds.get(entry.dependency) === entry.profile)
      && (entry.family === undefined || identifier(entry.family))
      && (entry.verified === undefined || typeof entry.verified === "boolean")
      && text(entry.title) && text(entry.source) && typeof entry.year === "string" && typeof entry.parent === "string"
      && video(entry.video) && file(entry) && entry.path.endsWith(`/${entry.driver}.zip`),
      `packs.packs.${entry?.id ?? "entry"}`, "unique identity, driver, runtime, metadata and checksummed ZIP");
    packIds.add(entry.id);
  }

  if (packs.catalog !== undefined) {
    requireValue(Array.isArray(packs.catalog), "packs.catalog", "an array of discovered games");
    const sources = new Set();
    for (const entry of packs.catalog) {
      requireValue(object(entry) && /^[^/\\]+\.zip$/i.test(entry.source) && !sources.has(entry.source)
        && text(entry.title) && (entry.driver === "" || identifier(entry.driver)) && typeof entry.year === "string"
        && (entry.inputNeeded === undefined || typeof entry.inputNeeded === "boolean"),
        "packs.catalog", "unique source archives with display metadata");
      sources.add(entry.source);
      const art = entry.preview;
      requireValue(art === undefined || (object(art) && pathIs(art.path, "work/previews/")
        && /^work\/previews\/[a-f0-9]{64}\.png$/.test(art.path)
        && enumOf(art.kind, ["snap", "title", "box", "capture"])
        && between(art.width, 1, 8192) && between(art.height, 1, 8192)),
        `packs.catalog.${entry.source}.preview`, "verified local image path, dimensions and type");
    }
  }

  requireValue(mapOf(controls.actions, value => between(value, 0, 15))
    && Object.keys(controls.actions).length > 0
    && new Set(Object.values(controls.actions)).size === Object.keys(controls.actions).length,
    "controls.actions", "unique virtual inputs from 0 to 15");
  requireValue(Array.isArray(controls.players) && controls.players.length >= 1 && controls.players.length <= rules.maxPlayers,
    "controls.players", "a supported number of players");
  const keyboards = new Set();
  const pads = new Set();
  const playerIds = new Set();
  const checkActions = (value, predicate) => mapOf(value, predicate)
    && Object.keys(value).every(action => Object.hasOwn(controls.actions, action));
  for (const player of controls.players) {
    requireValue(object(player) && between(player.index, 0, rules.maxPlayers - 1) && !playerIds.has(player.index),
      "controls.players", "unique valid player indexes");
    playerIds.add(player.index);
    requireValue(checkActions(player.keyboard, value => typeof value === "string" && keyCode.test(value)),
      `controls.players.${player.index}.keyboard`, "physical keyboard codes mapped to declared actions");
    for (const code of Object.values(player.keyboard)) {
      requireValue(!keyboards.has(code), "controls.keyboard", `unique binding for ${code}`);
      keyboards.add(code);
    }
    const pad = player.gamepad;
    requireValue(object(pad) && between(pad.index, 0, 31) && !pads.has(pad.index)
      && typeof pad.deadzone === "number" && pad.deadzone >= 0 && pad.deadzone < 1
      && checkActions(pad.buttons, value => between(value, 0, 63))
      && checkActions(pad.axes, value => Array.isArray(value) && value.length === 2 && between(value[0], 0, 31) && [-1, 1].includes(value[1]))
      && new Set(Object.values(pad.buttons)).size === Object.keys(pad.buttons).length
      && new Set(Object.values(pad.axes).map(String)).size === Object.keys(pad.axes).length,
      `controls.players.${player.index}.gamepad`, "a unique gamepad, valid deadzone and distinct bindings");
    pads.add(pad.index);
  }
  requireValue(Array.isArray(controls.touchGroups) && controls.touchGroups.every(group => Array.isArray(group)
    && group.every(action => action === null || (typeof action === "string" && Object.hasOwn(controls.actions, action)))),
    "controls.touchGroups", "arrays of declared actions or null slots");

  requireValue(Array.isArray(display.profiles) && display.profiles.length > 0 && display.profiles.every(entry =>
    object(entry) && identifier(entry.id) && text(entry.label) && enumOf(entry.aspect, ["native", "cabinet"])
    && enumOf(entry.scale, ["integer", "fit"]) && enumOf(entry.filter, ["nearest", "linear", "crt"]))
    && new Set(display.profiles.map(entry => entry.id)).size === display.profiles.length
    && display.profiles.some(entry => entry.id === display.defaultProfile), "display.profiles", "unique display profiles including the default");
  requireValue(video(display.fallbackRaster) && Object.keys(display.fallbackRaster).length >= 4
    && ["width", "height", "aspectx", "aspecty"].every(key => typeof display.fallbackRaster[key] === "number")
    && enumOf(display.touch, ["auto", "always", "never"]) && typeof display.fullscreen === "boolean",
    "display", "fallback raster, touch mode and fullscreen flag");
  requireValue(object(display.theme) && ["background", "surface", "line", "ink", "muted", "accent", "warning"]
    .every(key => typeof display.theme[key] === "string" && color.test(display.theme[key])), "display.theme", "six-digit theme colors");

  requireValue(object(i18n.catalogs) && Array.isArray(i18n.fallbackChain) && text(i18n.canonicalLanguage)
    && [i18n.canonicalLanguage, ...i18n.fallbackChain].every(lang => object(i18n.catalogs[lang]))
    && Object.entries(i18n.catalogs).every(([lang, catalog]) => /^[a-zA-Z0-9-]+$/.test(lang)
      && object(catalog) && Object.values(catalog).every(text)), "i18n", "defined locales and non-empty translations");
  return config;
}

export async function readConfig() {
  const values = await Promise.all(domains.map(async name => {
    const response = await fetch(new URL(`config/${name}.json`, root), {cache: "no-store"});
    if (!response.ok) throw new Error(`config/${name}.json · HTTP ${response.status}`);
    return [name, await response.json()];
  }));
  return validate(Object.fromEntries(values));
}

export function withSettings(base, bundle) {
  requireValue(object(bundle) && bundle.schemaVersion === 1, "settings", "schemaVersion 1");
  const config = {...base};
  for (const name of editable) {
    if (Object.hasOwn(bundle, name)) config[name] = bundle[name];
  }
  if (object(config.controls?.actions)) {
    config.controls = structuredClone(config.controls);
    for (const [action, input] of Object.entries(base.controls.actions)) {
      if (!Object.hasOwn(config.controls.actions, action) && !Object.values(config.controls.actions).includes(input)) {
        config.controls.actions[action] = input;
      }
    }
  }
  return validate(config);
}

export function settingsBundle(config) {
  return {schemaVersion: 1, ...Object.fromEntries(editable.map(name => [name, config[name]]))};
}

export function translator(i18n, requested) {
  const catalogs = [requested, requested?.split("-")[0], ...i18n.fallbackChain, i18n.canonicalLanguage]
    .map(lang => i18n.catalogs[lang]).filter(Boolean);
  return (key, values = {}) => {
    const found = catalogs.find(catalog => Object.hasOwn(catalog, key))?.[key] ?? key;
    return found.replace(/\{(\w+)\}/g, (original, name) => Object.hasOwn(values, name) ? String(values[name]) : original);
  };
}
