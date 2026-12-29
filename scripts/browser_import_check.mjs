#!/usr/bin/env node
import assert from "node:assert/strict";
import {readFile, mkdir} from "node:fs/promises";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {parseArgs} from "node:util";
import {chromium, devices} from "../work/node_modules/playwright-core/index.mjs";

const {values} = parseArgs({options: {url: {type: "string", default: "http://127.0.0.1:8000/"}, chromium: {type: "string"}}});
const root = fileURLToPath(new URL("../", import.meta.url));
const output = resolve(root, "work/proofs/import");
const tmp = resolve(output, "tmp");
await mkdir(tmp, {recursive: true});
for (const name of ["TMPDIR", "TMP", "TEMP", "XDG_CACHE_HOME", "XDG_CONFIG_HOME"]) process.env[name] = tmp;
const browser = await chromium.launch({executablePath: values.chromium});
const file = resolve(root, "assets/roms/gridlee.zip");
const local = page => page.locator('#games button[data-source^="import/"]');
const status = (page, name) => page.waitForFunction(value => document.body.dataset.state === value, name, {timeout: 65000});

try {
  const page = await browser.newPage({viewport: {width: 1440, height: 940}});
  const failures = [];
  page.on("pageerror", error => { if (!error.message.includes("Wake Lock")) failures.push(error.message); });
  await page.goto(values.url);
  await status(page, "idle");
  assert.equal(await page.locator("#filter").inputValue(), "ready");
  await page.locator("#filter").selectOption("blocked");
  await page.locator('#games button[data-source="dino.zip"]').waitFor();
  await page.locator("#filter").selectOption("all");
  assert.equal(await page.locator("#filter").inputValue(), "all");

  const data = (await readFile(file)).toString("base64");
  await page.locator("#zip-drop").evaluate((element, payload) => {
    const event = new DataTransfer();
    const bytes = Uint8Array.from(atob(payload), char => char.charCodeAt(0));
    event.items.add(new File([bytes], "gridlee.zip", {type: "application/zip"}));
    element.dispatchEvent(new DragEvent("drop", {dataTransfer: event, bubbles: true, cancelable: true}));
  }, data);
  await local(page).waitFor();
  await page.locator("#play").click();
  await status(page, "running");
  await page.screenshot({path: resolve(output, "playing.png")});
  await page.reload();
  await status(page, "idle");
  await local(page).waitFor();
  assert.equal(await local(page).count(), 1);
  assert.match(await local(page).locator("img").getAttribute("src"), /^data:image\/png/);

  const [dialog] = await Promise.all([page.waitForEvent("filechooser"), page.locator("#zip-select").click()]);
  await dialog.setFiles(file);
  await page.getByText("1 ZIP saved in this browser.", {exact: true}).waitFor();
  assert.equal(await local(page).count(), 1);
  await page.locator("#zip-files").setInputFiles({name: "broken.zip", mimeType: "application/zip", buffer: Buffer.alloc(40)});
  await page.getByText(/This ZIP is damaged/).waitFor();
  const damagedMember = await readFile(file);
  const dataOffset = 30 + damagedMember.readUInt16LE(26) + damagedMember.readUInt16LE(28);
  damagedMember[dataOffset] ^= 0x40;
  await page.locator("#zip-files").setInputFiles({name: "badcrc.zip", mimeType: "application/zip", buffer: damagedMember});
  await page.getByText(/badcrc\.zip.*This ZIP is damaged/).waitFor();
  assert.equal(await local(page).count(), 1);
  await page.locator("#search").fill("Gridlee");
  await page.screenshot({path: resolve(output, "imported-preview.png")});
  assert.deepEqual(failures, []);

  const mobile = await browser.newPage(devices["Pixel 7"]);
  await mobile.goto(values.url);
  await status(mobile, "idle");
  await mobile.locator("#zip-select").scrollIntoViewIfNeeded();
  await mobile.screenshot({path: resolve(output, "mobile-import.png")});
  console.log(`Chromium ${browser.version()}: Playable default, drop, boot, preview, reload, ZIP picker, deduplication, malformed ZIP and corrupted member passed.`);
} finally { await browser.close(); }
