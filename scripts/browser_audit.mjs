#!/usr/bin/env node
import {parseArgs} from "node:util";
import {createHash} from "node:crypto";
import {mkdir, readFile, rename, writeFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {resolve} from "node:path";
import {chromium} from "../work/node_modules/playwright-core/index.mjs";

const {values} = parseArgs({options: {
  url: {type: "string", default: "http://127.0.0.1:8000/"},
  chromium: {type: "string"},
  workers: {type: "string", default: "3"},
  source: {type: "string", multiple: true},
  resume: {type: "boolean"},
  "probe-incomplete": {type: "boolean"},
  proofs: {type: "boolean"},
  screenshots: {type: "boolean"}
}});
const root = fileURLToPath(new URL("../", import.meta.url));
const dir = path => resolve(root, path);
const read = async path => JSON.parse(await readFile(dir(path), "utf8"));
const workers = Number(values.workers);
if (!Number.isInteger(workers) || workers < 1 || workers > 8) throw new Error("--workers must be between 1 and 8");
const manifest = await read("config/packs.json");
const compatibility = await read("research/compatibility.json");
const coreConfig = await read("config/core.json");
const {bootTimeoutMs} = coreConfig;
const proof = await read("config/proofs.json");
const controls = await read("config/controls.json");
if ([manifest, compatibility, proof, controls].some(config => config.schemaVersion !== 1)) {
  throw new Error("Unsupported config schema");
}
const directory = dir("work/browser");
const tmp = resolve(directory, "tmp");
await mkdir(tmp, {recursive: true});
for (const name of ["TMPDIR", "TMP", "TEMP", "XDG_CACHE_HOME", "XDG_CONFIG_HOME"]) process.env[name] = tmp;
const launch = () => chromium.launch({
  executablePath: values.chromium,
  args: [
    "--disable-dev-shm-usage", "--autoplay-policy=no-user-gesture-required",
    "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding",
    "--disable-background-timer-throttling"
  ],
  env: process.env
});
const viewport = proof.viewport;
const dependencies = new Map(manifest.dependencies.map(item => [item.id, item]));
const base = new URL(values.url);
if (!["http:", "https:"].includes(base.protocol)) throw new Error("--url must be an HTTP(S) origin");
let browserVersion;
const method = sha(JSON.stringify({version: 3, coreConfig, controls, viewport}));
const coreDigests = new Map(await Promise.all(Object.entries(coreConfig.profiles).map(async ([id, profile]) => {
  const body = await readFile(dir(coreConfig.dataPath + profile.coreFile)).catch(() => undefined);
  return [id, body && sha(body)];
})));
const assetLock = await read("config/fetch.json");
const lockedProfiles = Object.fromEntries(Object.entries(coreConfig.profiles).filter(([id, profile]) =>
  assetLock.files.some(asset => asset.path === coreConfig.dataPath + profile.coreFile && asset.sha256 === coreDigests.get(id))));
const lockedMethod = sha(JSON.stringify({version: 3, coreConfig: {...coreConfig, profiles: lockedProfiles}, controls, viewport}));
const previous = await read("research/boot-audit.json").catch(() => ({archives: []}));
const previousAttempts = new Map(previous.archives.flatMap(row => row.attempts.map(item => [item.id, item])));
// These driver-specific limits are backed by Chromium captures of the games.
// Only use them when MAME confirms the requested driver.
const lowPalette = {
  btlecity: {colors: 8, litRatio: 0.1},
  cstlevna: {colors: 9, litRatio: 0.1},
  iceclmbj: {colors: 5, litRatio: 0.06},
  invad2ct: {colors: 6, litRatio: 0.06},
  pacplus: {colors: 7, litRatio: 0.06},
  robby: {colors: 4, litRatio: 0.1},
  spiders: {colors: 5, litRatio: 0.015}
};

function frameLimits(pack) {
  if (pack.profile === "mame2003plus" && Object.hasOwn(lowPalette, pack.driver)) return lowPalette[pack.driver];
}

function packMethod(pack) {
  const limits = frameLimits(pack);
  return limits ? sha(JSON.stringify({method, limits})) : method;
}

function visibleFrames(pack, frames, drivers) {
  const confirmed = drivers.some(line => line.endsWith(`Matched game driver: ${pack.driver}`));
  const limits = (confirmed && frameLimits(pack)) || {colors: 12, litRatio: 0.06};
  return frames.filter(frame => frame.colors >= limits.colors && frame.litRatio >= limits.litRatio);
}

function sha(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

async function writeJSON(relative, value) {
  const full = dir(relative);
  const next = full + ".next";
  await writeFile(next, JSON.stringify(value, null, 2) + "\n");
  await rename(next, full);
}

function collectDiagnostics(page, diagnostics = {fatal: [], warnings: [], driver: [], files: []}) {
  page.on("pageerror", error => {
    if (/WakeLock.*denied/.test(error.message)) return;
    diagnostics.fatal.push(error.message.slice(0, 420));
  });
  page.on("console", message => {
    const body = message.text().replace(/\s+/g, " ").trim();
    if (/Matched game driver:|Loading game:|Using game:|Git Version|build date/i.test(body)) diagnostics.driver.push(body);
    if (/\[INFO\] \[Content\]:|\.\w{1,5} NOT FOUND|missing rom|bad checksum|CRC mismatch/i.test(body)) diagnostics.files.push(body);
    if (/failed to (?:start game|load content|load (?:the )?rom)|cannot load content|romset (?:is )?(?:unknown|not compatible)|required files are missing|ERROR.+(?:ROM|fatal)|FAILED AUDIT/i.test(body)) {
      diagnostics.fatal.push(body.slice(0, 420));
    } else if (message.type() === "error" && diagnostics.warnings.length < 8) {
      diagnostics.warnings.push(body.slice(0, 420));
    }
  });
  return diagnostics;
}

async function sample(page, canvas) {
  const pixels = await canvas.screenshot({timeout: 5000});
  const signature = await page.evaluate(async content => {
    const data = Uint8Array.from(atob(content), character => character.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([data], {type: "image/png"}));
    const output = document.createElement("canvas");
    output.width = 100;
    output.height = 75;
    const context = output.getContext("2d");
    context.imageSmoothingEnabled = false;
    context.drawImage(bitmap, 0, 0, output.width, output.height);
    const rgba = context.getImageData(0, 0, output.width, output.height).data;
    const colors = new Set();
    let lit = 0;
    for (let index = 0; index < rgba.length; index += 4) {
      const [red, green, blue] = rgba.subarray(index, index + 3);
      if (Math.max(red, green, blue) > 24) lit++;
      colors.add((red >> 4) * 256 + (green >> 4) * 16 + (blue >> 4));
    }
    const result = {width: bitmap.width, height: bitmap.height, colors: colors.size, litRatio: lit / (rgba.length / 4)};
    bitmap.close();
    return result;
  }, pixels.toString("base64"));
  return {...signature, sha256: sha(pixels)};
}

async function bind(page, pack) {
  const url = new URL(base);
  url.searchParams.set("pack", pack.id);
  url.searchParams.set("probe", "1");
  await page.goto(url.href, {waitUntil: "domcontentloaded"});
  await page.waitForFunction(() => document.body.dataset.state, null, {timeout: 7500});
  const first = await page.locator("body").getAttribute("data-state");
  if (first === "configuration-error" || first === "empty") {
    throw new Error(await page.locator("#idle-message").textContent());
  }
  await page.locator("#play").click({timeout: 5000});
  await page.waitForFunction(() => ["running", "error"].includes(document.body.dataset.state), null, {timeout: bootTimeoutMs + 5000});
  const status = await page.locator("body").getAttribute("data-state");
  const detail = await page.locator("body").getAttribute("data-detail");
  return {status, detail, canvas: page.frameLocator("#screen iframe").locator("#game canvas").first()};
}

async function audit(pack, browser) {
  const diagnostics = {fatal: [], warnings: [], driver: [], files: []};
  const start = Date.now();
  const result = {id: pack.id, driver: pack.driver, profile: pack.profile, source: pack.source,
    method: packMethod(pack), coreSha256: coreDigests.get(pack.profile), packSha256: pack.sha256, firmwareSha256: dependencies.get(pack.dependency)?.sha256,
    firmwareStatus: dependencies.get(pack.dependency)?.status ?? "ready", frames: [], diagnostics};
  if (result.firmwareStatus !== "ready" && !values["probe-incomplete"]) {
    return {...result, status: "missing-firmware", skipped: true, detail: dependencies.get(pack.dependency).missing.join(", ")};
  }
  let context;
  try {
    browserVersion = browser.version();
    context = await browser.newContext({viewport});
    const page = await context.newPage();
    collectDiagnostics(page, diagnostics);
    const run = await bind(page, pack);
    result.detail = run.detail;
    if (run.status === "error") {
      result.status = result.firmwareStatus !== "ready" ? "missing-firmware"
        : /timeout/i.test(run.detail) || run.detail.includes("did not start") ? "timeout" : "core-error";
      return result;
    }
    const input = controls.players[0].keyboard;
    const hold = frameLimits(pack) ? 250 : 95;
    for (const [index, delay] of [3200, 1500, 1600, 1800, 1300, 1500, 3200, 3200, 4000].entries()) {
      if (diagnostics.fatal.length) break;
      await page.waitForTimeout(delay);
      if (index < 4 || index >= 6) {
        await page.keyboard.press(input.coin, {delay: hold});
        await page.keyboard.press(input.start, {delay: hold});
      }
      result.frames.push(await sample(page, run.canvas));
      const playableFrames = visibleFrames(pack, result.frames, diagnostics.driver);
      if (new Set(playableFrames.map(frame => frame.sha256)).size >= 2) break;
    }
    const visible = visibleFrames(pack, result.frames, diagnostics.driver);
    const independent = new Set(visible.map(frame => frame.sha256));
    const fatal = result.firmwareStatus !== "ready" ? "missing-firmware" : "core-error";
    result.status = diagnostics.fatal.length ? fatal : visible.length < 2 ? "black-or-low-detail"
      : independent.size < 2 ? "static-frame" : "booted";
    if (result.status === "booted") {
      const path = `work/browser/previews/${pack.id}.png`;
      const image = await run.canvas.screenshot({path: dir(path)});
      result.preview = {path, sha256: sha(image)};
    }
  } catch (error) {
    result.detail = error.message.slice(0, 450);
    result.status = result.firmwareStatus !== "ready" && diagnostics.fatal.length ? "missing-firmware" : "harness-error";
  } finally {
    result.elapsedMs = Date.now() - start;
    await context?.close().catch(error => diagnostics.warnings.push(error.message.slice(0, 420)));
  }
  return result;
}

async function runAudit() {
  const rows = compatibility.sources.filter(item => !values.source || values.source.includes(item.source));
  const jobs = manifest.packs.filter(item => rows.some(row => row.source === item.source));
  const results = new Map();
  await mkdir(dir("work/browser/results"), {recursive: true});
  await mkdir(dir("work/browser/previews"), {recursive: true});
  let next = 0;
  await Promise.all(Array.from({length: Math.min(workers, jobs.length)}, async () => {
    let browser;
    try {
      for (;;) {
        const index = next++;
        if (index >= jobs.length) return;
        const pack = jobs[index];
        const resultPath = `work/browser/results/${pack.id}.json`;
        const cached = await read(resultPath).catch(() => null);
        const historical = previousAttempts.get(pack.id);
        const lockedBoot = !frameLimits(pack) && Object.hasOwn(lockedProfiles, pack.profile) && historical?.method === lockedMethod
          && historical.status === "booted" && historical.packSha256 === pack.sha256
          && historical.firmwareSha256 === dependencies.get(pack.dependency)?.sha256 && !values.screenshots;
        const reusable = cached?.packSha256 === pack.sha256 && cached.firmwareSha256 === dependencies.get(pack.dependency)?.sha256
          && cached.coreSha256 === coreDigests.get(pack.profile)
          && cached.method === packMethod(pack)
          && (["booted", "missing-firmware"].includes(cached.status)
            || (values.resume && ["black-or-low-detail", "static-frame", "core-error"].includes(cached.status)))
          && (!values["probe-incomplete"] || !cached.skipped)
          && (!values.screenshots || cached.status !== "booted" || cached.preview);
        let item;
        if (reusable) item = cached;
        else if (lockedBoot) item = {...historical, method, coreSha256: coreDigests.get(pack.profile)};
        else {
          const skip = dependencies.get(pack.dependency)?.status === "missing-firmware" && !values["probe-incomplete"];
          if (!skip && !browser?.isConnected()) browser = await launch();
          item = await audit(pack, browser);
        }
        browserVersion ??= item.browser;
        item.browser = browserVersion;
        await writeJSON(resultPath, item);
        results.set(item.id, item);
        console.log(`[${results.size}/${jobs.length}] ${item.id} ${item.status}`);
      }
    } finally { await browser?.close().catch(() => {}); }
  }));
  const outcome = rows.map(row => {
    const attempts = jobs.filter(item => item.source === row.source).map(item => results.get(item.id));
    const preparation = Object.fromEntries(Object.entries(compatibility.profiles).map(([id, profile]) =>
      [id, profile.archives.find(entry => entry.source === row.source)?.status]));
    const statuses = Object.values(preparation);
    const status = attempts.some(item => item.status === "booted") ? "booted"
      : attempts.length ? "boot-failed" : statuses.every(item => item === "unreadable-archive") ? "unreadable-archive"
        : statuses.includes("missing-chips") ? "missing-chips" : statuses.includes("ambiguous-driver") ? "ambiguous-driver" : "unrecognized";
    const candidateGaps = Object.fromEntries(Object.entries(compatibility.profiles).flatMap(([id, profile]) => {
      const closest = profile.archives.find(entry => entry.source === row.source)?.candidates?.[0];
      return closest?.missing.length ? [[id, {driver: closest.driver, missing: closest.missing.length}]] : [];
    }));
    return {source: row.source, status, preparation,
      sourceEvidence: {container: row.container, readableMembers: row.validEntries, recognizedMembers: row.recognizedMembers,
        localHeaderFound: row.zipSignatures ? row.zipSignatures["504b0304"]?.first >= 0 : undefined,
        candidateGaps},
      attempts};
  });
  const count = items => Object.fromEntries([...new Set(items.map(item => item.status))].sort().map(status =>
    [status, items.filter(item => item.status === status).length]));
  const report = {schemaVersion: 1, browser: browserVersion, sourceCount: outcome.length, attemptCount: results.size,
    counts: count(outcome), attemptCounts: count([...results.values()]), archives: outcome};
  await writeJSON(values.source ? "work/boot-audit-sample.json" : "research/boot-audit.json", report);
  if (!values.source) {
    for (const pack of manifest.packs) {
      pack.verified = results.get(pack.id)?.status === "booted";
    }
    await writeJSON("config/packs.json", manifest);
  }
  console.log(JSON.stringify({sources: report.counts, attempts: report.attemptCounts}));
}

async function waitFrames(page, frames) {
  const count = await page.locator("#screen iframe").evaluate(node => node.contentWindow.arcadeRuntime.frameCount());
  await page.waitForFunction(target => {
    const player = document.querySelector("#screen iframe")?.contentWindow?.arcadeRuntime;
    return player?.frameCount() >= target;
  }, count + frames, {timeout: 120000});
}

async function captureProof(flag, attempts) {
  const candidates = attempts.get(flag.source);
  const good = candidates?.attempts.find(item => item.status === "booted");
  if (!good) return {source: flag.source, status: candidates?.status ?? "unaudited"};
  const pack = manifest.packs.find(item => item.id === good.id);
  if (!pack || pack.sha256 !== good.packSha256) {
    return {source: flag.source, status: "stale-audit"};
  }
  const folder = `work/proofs/${pack.source.replace(/\.zip$/i, "")}`;
  await mkdir(dir(folder), {recursive: true});
  const captureMethod = sha(JSON.stringify({version: 3, pack: pack.sha256, core: good.coreSha256,
    firmware: good.firmwareSha256, proof, controls, method: packMethod(pack)}));
  const checkpoint = await read(`${folder}/capture.json`).catch(() => null);
  if (checkpoint?.captureMethod === captureMethod && !values.screenshots) {
    return checkpoint;
  }
  const browser = await launch();
  try {
    const context = await browser.newContext({viewport, deviceScaleFactor: proof.deviceScaleFactor,
      recordVideo: {dir: dir(folder), size: proof.recordSize}});
    const page = await context.newPage();
    const diagnostics = collectDiagnostics(page);
    const record = page.video();
    const paths = {title: `${folder}/before-input.png`, gameplay: `${folder}/gameplay.png`, video: `${folder}/session.webm`};
    const run = await bind(page, pack);
    if (run.status !== "running") throw new Error(`${pack.id}: ${run.detail}`);
    const nominalFrames = ms => Math.ceil(ms * proof.nominalFramesPerSecond / 1000);
    await waitFrames(page, nominalFrames(proof.bootDelayMs));
    await run.canvas.screenshot({path: dir(paths.title)});
    const before = await sample(page, run.canvas);
    const actions = controls.players[0].keyboard;
    for (const [index, step] of proof.scripts[flag.sequence].entries()) {
      if (step.tap) {
        await page.keyboard.down(actions[step.tap]);
        await waitFrames(page, nominalFrames(100));
        await page.keyboard.up(actions[step.tap]);
        await waitFrames(page, nominalFrames(step.wait));
      } else {
        for (const action of step.hold) await page.keyboard.down(actions[action]);
        await waitFrames(page, nominalFrames(step.ms));
        for (const action of step.hold) await page.keyboard.up(actions[action]);
      }
      if (values.screenshots && index >= 2) {
        await run.canvas.screenshot({path: dir(`${folder}/step-${index}.png`)});
      }
    }
    const after = await sample(page, run.canvas);
    await run.canvas.screenshot({path: dir(paths.gameplay)});
    await context.close();
    await record.saveAs(dir(paths.video));
    await record.delete();
    const result = {source: flag.source, status: "captured", profile: pack.profile, driver: pack.driver,
      paths, before, after, sequence: flag.sequence, diagnostics, captureMethod};
    await writeJSON(`${folder}/capture.json`, result);
    console.log(`${pack.id} captured`);
    return result;
  } catch (error) {
    console.error(`${pack.id}: ${error.message}`);
    return {source: flag.source, status: "capture-error", detail: error.message};
  } finally {
    await browser.close().catch(error => console.error(error.message));
  }
}

async function runProofs() {
  const result = await read("research/boot-audit.json");
  const sample = values.source ? await read("work/boot-audit-sample.json").catch(() => ({archives: []})) : {archives: []};
  const attempts = new Map([...result.archives, ...sample.archives].map(row => [row.source, row]));
  const flags = proof.flagships.filter(item => !values.source || values.source.includes(item.source));
  const rows = new Array(flags.length);
  let next = 0;
  await Promise.all(Array.from({length: Math.min(workers, flags.length, 2)}, async () => {
    for (;;) {
      const index = next++;
      if (index >= flags.length) return;
      rows[index] = await captureProof(flags[index], attempts);
    }
  }));
  await writeJSON(values.source ? "work/proof-sample.json" : "work/proofs/results.json", rows);
}

if (values.proofs) await runProofs();
else await runAudit();
