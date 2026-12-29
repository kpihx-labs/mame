function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("arcade-states", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("slots");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function exchangeState(key, state) {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction("slots", state === undefined ? "readonly" : "readwrite");
      const store = transaction.objectStore("slots");
      const request = state === undefined ? store.get(key) : store.put(state, key);
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

const maxSaveBytes = 64 * 1024 * 1024;
const headerLimit = 1024;

async function checksum(data) {
  const result = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(result), byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function saveFile(type, identity, data) {
  const header = JSON.stringify({version: 1, type, identity, bytes: data.byteLength, sha256: await checksum(data)});
  return new Blob([header, "\n", data], {type: "application/octet-stream"});
}

export async function readSaveFile(file, type, identity) {
  if (file.size > maxSaveBytes + headerLimit) throw new Error("save.invalid");
  const prefix = new Uint8Array(await file.slice(0, headerLimit).arrayBuffer());
  const end = prefix.indexOf(10);
  if (end < 0) throw new Error("save.invalid");
  let header;
  try { header = JSON.parse(new TextDecoder().decode(prefix.subarray(0, end))); }
  catch { throw new Error("save.invalid"); }
  if (header?.version !== 1 || header.type !== type || header.identity !== identity) {
    throw new Error("save.incompatible");
  }
  if (header.bytes !== file.size - end - 1 || header.bytes < 1 || header.bytes > maxSaveBytes) {
    throw new Error("save.invalid");
  }
  const data = new Uint8Array(await file.slice(end + 1).arrayBuffer());
  if (await checksum(data) !== header.sha256) throw new Error("save.invalid");
  return data;
}
