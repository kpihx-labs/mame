#!/usr/bin/env node
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {mkdir, readFile, writeFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {parseArgs} from "node:util";
import {chromium, devices} from "../work/node_modules/playwright-core/index.mjs";

const {values} = parseArgs({options: {url: {type: "string", default: "http://127.0.0.1:8000/"}, chromium: {type: "string"}}});
const root = new URL("../", import.meta.url);
const folder = new URL("work/proofs/player-check/", root);
const path = name => fileURLToPath(new URL(name, folder));
const read = async name => JSON.parse(await readFile(new URL(name, root)));
const manifest = await read("config/packs.json");
const controls = await read("config/controls.json");
const proof = await read("config/proofs.json");
const input = controls.players[0].keyboard;
await mkdir(path("tmp"), {recursive: true});
for (const name of ["TMPDIR", "TMP", "TEMP", "XDG_CACHE_HOME", "XDG_CONFIG_HOME"]) process.env[name] = path("tmp");
const browser = await chromium.launch({executablePath: values.chromium, args: ["--autoplay-policy=no-user-gesture-required"]});
const result = {browser: browser.version(), games: {}};
const sha = data => createHash("sha256").update(data).digest("hex");
const state = (page, target) => page.waitForFunction(value => document.body.dataset.state === value, target, {timeout: 35000});
const runtime = page => page.locator("#screen iframe");
const canvas = page => page.frameLocator("#screen iframe").locator("#game canvas").first();
const snapshot = page => runtime(page).evaluate(node => node.contentWindow.arcadeRuntime.getState().toBase64())
  .then(value => Buffer.from(value, "base64"));

async function frames(page, count) {
  const iframe = runtime(page);
  const target = await iframe.evaluate(node => node.contentWindow.arcadeRuntime.frameCount()) + count;
  await page.waitForFunction(value => document.querySelector("#screen iframe")?.contentWindow.arcadeRuntime.frameCount() >= value,
    target, {timeout: 45000});
}

async function press(page, action) {
  await page.keyboard.down(input[action]);
  await frames(page, 7);
  await page.keyboard.up(input[action]);
}

async function bind(page, source, profile, tile = false) {
  const pack = manifest.packs.find(row => row.source === source && row.profile === profile);
  assert.ok(pack, `Missing audit fixture ${source} for ${profile}`);
  const url = new URL(values.url);
  url.searchParams.set("pack", pack.id);
  await page.goto(url.href);
  await state(page, "idle");
  if (tile) {
    await page.locator("#search").fill("Gridlee");
    await page.getByRole("button", {name: /Play game · Gridlee/}).click();
  } else await page.locator("#play").click();
  await state(page, "running");
  result.games[source] ??= {profile, driver: pack.driver};
  return pack;
}

try {
  const context = await browser.newContext({viewport: {width: 1440, height: 940}, acceptDownloads: true});
  const page = await context.newPage();
  const fatal = [];
  page.on("pageerror", error => { if (!error.message.includes("Wake Lock")) fatal.push(error.message); });
  await bind(page, "gridlee.zip", "fbneo", true);
  await frames(page, 340);
  await press(page, "coin");
  await frames(page, 32);
  await press(page, "start");
  await frames(page, 75);
  await press(page, "start");
  await frames(page, 105);
  await press(page, "primary");
  await frames(page, 60);
  await mkdir(new URL("work/proofs/gridlee/", root), {recursive: true});
  await canvas(page).screenshot({path: fileURLToPath(new URL("work/proofs/gridlee/gameplay.png", root))});
  await page.locator("#settings-open").click();
  await page.locator("#settings-core").selectOption("mame2003plus");
  await state(page, "running");
  assert.match(await page.locator("#metadata").textContent(), /MAME 2003-Plus/);
  result.games["gridlee.zip"].manualSwitch = "mame2003plus";
  const metal = await bind(page, "metalslug1.zip", "mame2003plus");
  await frames(page, 490);
  for (const step of proof.scripts.platform.slice(0, 10)) {
    if (step.tap) {
      await press(page, step.tap);
      await frames(page, Math.ceil(step.wait * .06));
    } else {
      for (const action of step.hold) await page.keyboard.down(input[action]);
      await frames(page, Math.ceil(step.ms * .06));
      for (const action of step.hold) await page.keyboard.up(input[action]);
    }
  }
  await page.locator("#pause").click();
  const saved = await snapshot(page);
  await canvas(page).screenshot({path: path("metal-slug-saved.png")});
  await page.locator("#save").click();
  await page.getByText("State saved.", {exact: true}).waitFor();
  const [backup] = await Promise.all([page.waitForEvent("download"), page.locator("#state-export").click()]);
  const backupPath = path("metal-slug.arcade-save");
  await backup.saveAs(backupPath);
  const backupBytes = await readFile(backupPath);
  assert.equal(sha(backupBytes.subarray(backupBytes.indexOf(10) + 1)), sha(saved));

  await page.reload();
  await state(page, "idle");
  await page.locator("#play").click();
  await state(page, "running");
  await frames(page, 490);
  await page.locator("#pause").click();
  const before = await snapshot(page);
  await canvas(page).screenshot({path: path("metal-slug-fresh-boot.png")});
  await page.locator("#load").click();
  await page.getByText("State loaded.", {exact: true}).waitFor();
  const after = await snapshot(page);
  await canvas(page).screenshot({path: path("metal-slug-restored.png")});
  const distance = (left, right) => left.reduce((count, byte, index) => count + Number(byte !== right[index]), 0);
  assert.ok(distance(saved, after) < distance(saved, before) / 4, "Restored machine state did not return to the saved scene");

  await page.locator("#slot").selectOption("2");
  // Set the import target through the same file picker a player uses.
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.locator("#state-import").click()]);
  await chooser.setFiles(backupPath);
  await page.getByText("Save imported and restored.", {exact: true}).waitFor();
  const corrupted = Buffer.from(backupBytes);
  corrupted[corrupted.length - 1] ^= 1;
  const [rejected] = await Promise.all([page.waitForEvent("filechooser"), page.locator("#state-import").click()]);
  await rejected.setFiles({name: "corrupted.arcade-save", mimeType: "application/octet-stream", buffer: corrupted});
  await page.getByText("This save file is incomplete or invalid.", {exact: true}).waitFor();
  result.games[metal.source].state = {
    savedDigest: sha(saved), freshDigest: sha(before), restoredDigest: sha(after),
    bytes: saved.length, changedBytesAfterReload: distance(saved, before), changedBytesAfterRestore: distance(saved, after)
  };
  result.games[metal.source].sramBytes = await runtime(page).evaluate(node => node.contentWindow.arcadeRuntime.getSram()?.length ?? 0);
  await page.locator("#display").selectOption("crt");
  assert.equal(await page.locator("#screen").getAttribute("data-filter"), "crt");
  await page.locator("#fullscreen").click();
  await page.waitForFunction(() => document.fullscreenElement?.id === "stage");
  await page.evaluate(() => document.exitFullscreen());

  await page.locator("#settings-open").click();
  const action = page.getByRole("button", {name: "A · Keyboard", exact: true}).first();
  await action.click();
  await page.keyboard.press("KeyG");
  const button = page.getByRole("spinbutton", {name: "A · Gamepad button", exact: true}).first();
  await button.fill("24");
  await button.press("Tab");
  await page.locator("#volume").focus();
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowRight");
  await page.screenshot({path: path("desktop-settings.png")});
  await page.reload();
  await state(page, "idle");
  await page.locator("#settings-open").click();
  assert.equal(await action.textContent(), "G");
  assert.equal(await button.inputValue(), "24");
  assert.equal(await page.locator("#volume").inputValue(), "0.05");
  await page.getByRole("button", {name: "Done", exact: true}).click();
  await page.locator("#play").click();
  await state(page, "running");
  await page.evaluate(() => {
    const player = document.querySelector("#screen iframe").contentWindow.arcadeRuntime;
    const input = player.input.bind(player);
    window.playerCheckInput = [];
    player.input = (...event) => {
      window.playerCheckInput.push(event);
      input(...event);
    };
    const buttons = Array.from({length: 25}, () => ({pressed: false}));
    Object.defineProperty(navigator, "getGamepads", {value: () => [{buttons, axes: [0, 0]}]});
    window.playerCheckButtons = buttons;
  });
  await page.evaluate(() => { window.playerCheckButtons[24].pressed = true; });
  await page.waitForFunction(() => window.playerCheckInput.some(([player, action, held]) => player === 0 && action === 8 && held));
  await page.evaluate(() => { window.playerCheckButtons[24].pressed = false; });
  await page.waitForFunction(() => window.playerCheckInput.some(([player, action, held]) => player === 0 && action === 8 && !held));
  assert.deepEqual(fatal, []);
  await context.close();

  const mobile = await browser.newPage(devices["Pixel 7"]);
  await bind(mobile, "metalslug1.zip", "mame2003plus");
  await frames(mobile, 490);
  assert.ok(await mobile.locator("#play").isVisible());
  assert.ok(await mobile.locator("#touch").isVisible());
  await mobile.screenshot({path: path("mobile-playing.png")});
  await mobile.locator("#settings-open").click();
  await mobile.screenshot({path: path("mobile-settings.png")});

  const missing = new URL(values.url);
  missing.searchParams.set("game", "dino.zip");
  await mobile.goto(missing.href);
  await state(mobile, "catalog-only");
  await mobile.locator("#play").click();
  assert.match(await mobile.locator("#notice").textContent(), /dino\.zip/);
  await mobile.screenshot({path: path("mobile-missing-dino.png")});
  await writeFile(path("result.json"), JSON.stringify({...result, controlsPersisted: true, simulatedGamepad: true,
    rejectsCorruptSave: true, crt: true, fullscreen: true, touchDeck: true}, null, 2) + "\n");
  console.log(JSON.stringify(result));
} finally {
  await browser.close();
}
