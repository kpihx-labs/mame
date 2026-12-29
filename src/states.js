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
