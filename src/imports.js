const firmwareNames = new Set(["neogeo", "pgm", "qsound", "qsound_hle"]);
const maxExpanded = 512 * 1024 * 1024;
const crcTable = Uint32Array.from({length: 256}, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
  return value;
});

async function checkMember(file, offset, compressed, method, size, expected) {
  const raw = file.slice(offset, offset + compressed).stream();
  const stream = method === 8 ? raw.pipeThrough(new DecompressionStream("deflate-raw")) : raw;
  const reader = stream.getReader();
  let bytes = 0;
  let crc = 0xffffffff;
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > size) throw new Error("import.invalid");
      for (const byte of value) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
    }
  } catch {
    await reader.cancel().catch(() => {});
    throw new Error("import.invalid");
  } finally { reader.releaseLock(); }
  if (bytes !== size || ((crc ^ 0xffffffff) >>> 0) !== expected) throw new Error("import.invalid");
}

export async function inspectZip(file, maxBytes) {
  const match = /^([a-z0-9][a-z0-9_-]{0,63})\.zip$/i.exec(file.name);
  if (!match) throw new Error("import.filename");
  if (file.size < 22 || file.size > maxBytes) throw new Error("import.size");
  const buffer = await file.arrayBuffer();
  const view = new DataView(buffer);
  const u16 = at => view.getUint16(at, true);
  const u32 = at => view.getUint32(at, true);
  let end = buffer.byteLength - 22;
  const bound = Math.max(0, end - 65535);
  while (end >= bound && !(u32(end) === 0x06054b50 && end + 22 + u16(end + 20) === buffer.byteLength)) end--;
  if (end < bound || u16(end + 4) || u16(end + 6) || u16(end + 8) !== u16(end + 10)) throw new Error("import.invalid");
  const count = u16(end + 10);
  let cursor = u32(end + 16);
  if (!count || count > 4096 || cursor + u32(end + 12) !== end) throw new Error("import.invalid");
  const start = cursor;
  const names = new Set();
  const members = [];
  const decoder = new TextDecoder();
  let total = 0;
  let files = 0;
  for (let index = 0; index < count; index++) {
    if (cursor + 46 > end || u32(cursor) !== 0x02014b50) throw new Error("import.invalid");
    const flags = u16(cursor + 8);
    const method = u16(cursor + 10);
    const compressed = u32(cursor + 20);
    const size = u32(cursor + 24);
    const length = u16(cursor + 28);
    const offset = u32(cursor + 42);
    const next = cursor + 46 + length + u16(cursor + 30) + u16(cursor + 32);
    if (!length || length > 512 || next > end || flags & 1 || ![0, 8].includes(method) || u16(cursor + 34)
        || offset + 30 > start || u32(offset) !== 0x04034b50 || flags !== u16(offset + 6) || method !== u16(offset + 8)
        || length !== u16(offset + 26) || offset + 30 + length + u16(offset + 28) + compressed > start) {
      throw new Error("import.invalid");
    }
    const name = decoder.decode(new Uint8Array(buffer, cursor + 46, length));
    const localName = decoder.decode(new Uint8Array(buffer, offset + 30, length));
    if (name !== localName || /[\\:\x00-\x1f]/.test(name) || name.startsWith("/")
        || name.split("/").some(part => part === ".." || part === ".") || names.has(name)) throw new Error("import.invalid");
    names.add(name);
    total += size;
    if (!name.endsWith("/") && size) files++;
    if (total > maxExpanded || size > 64 * 1024 * 1024) throw new Error("import.size");
    members.push([offset + 30 + length + u16(offset + 28), compressed, method, size, u32(cursor + 16)]);
    cursor = next;
  }
  if (cursor !== end || !files) throw new Error("import.invalid");
  for (const member of members) await checkMember(file, ...member);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", buffer));
  const sha256 = Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
  const driver = match[1].toLowerCase();
  return {sha256, driver, bytes: file.size, file, firmware: firmwareNames.has(driver)};
}

export async function importStore(mode, action) {
  const database = await new Promise((resolve, reject) => {
    const request = indexedDB.open("arcade-imports", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("zips", {keyPath: "id"});
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction("zips", mode);
      const request = action(transaction.objectStore("zips"));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally { database.close(); }
}

export function previewUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
