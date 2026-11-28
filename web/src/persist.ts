// Tiny IndexedDB key-value store (state JSON + photo blob). Falls back to memory.
const DB = "pinsha";
const STORE = "kv";
let dbP: Promise<IDBDatabase | null> | null = null;
const mem = new Map<string, unknown>();

function db(): Promise<IDBDatabase | null> {
  if (!dbP) {
    dbP = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(STORE);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return dbP;
}

export async function kvGet<T>(key: string): Promise<T | undefined> {
  const d = await db();
  if (!d) return mem.get(key) as T | undefined;
  return new Promise((resolve) => {
    const r = d.transaction(STORE).objectStore(STORE).get(key);
    r.onsuccess = () => resolve(r.result as T | undefined);
    r.onerror = () => resolve(undefined);
  });
}

export async function kvSet(key: string, value: unknown): Promise<void> {
  const d = await db();
  if (!d) {
    mem.set(key, value);
    return;
  }
  return new Promise((resolve, reject) => {
    const tx = d.transaction(STORE, "readwrite");
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error("本机存储写入失败"));
    tx.objectStore(STORE).put(value, key);
  });
}

export async function kvClear(): Promise<void> {
  const d = await db();
  mem.clear();
  if (!d) return;
  return new Promise((resolve) => {
    const tx = d.transaction(STORE, "readwrite");
    tx.objectStore(STORE).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

/** Remove photo blobs after the new inventory has been committed. */
export async function kvDelete(keys: string[]): Promise<void> {
  if (!keys.length) return;
  const d = await db();
  if (!d) { keys.forEach(key => mem.delete(key)); return; }
  return new Promise(resolve => {
    const tx = d.transaction(STORE, "readwrite");
    for (const key of keys) tx.objectStore(STORE).delete(key);
    tx.oncomplete = tx.onerror = () => resolve();
  });
}

interface PhotoBytes { type: string; bytes: ArrayBuffer }

/** WebKit can store byte buffers even on devices where IndexedDB refuses Blob writes. */
export async function savePhoto(key: string, blob: Blob): Promise<void> {
  const photo: PhotoBytes = { type: blob.type, bytes: await blob.arrayBuffer() };
  await kvSet(key, photo);
}

export async function loadPhoto(key: string): Promise<Blob | undefined> {
  const photo = await kvGet<PhotoBytes | Blob>(key);
  if (!photo || photo instanceof Blob) return photo;
  return new Blob([photo.bytes], { type: photo.type });
}
