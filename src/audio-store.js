/* audio-store.js — IndexedDB persistence for imported audio files
   ----------------------------------------------------------------
   Sessions are saved to localStorage as JSON, which can't hold an
   AudioBuffer. So imported wav/mp3 files are stored here as their
   original Blob, keyed by the same id used as the clip's sampleId.
   On load the engine re-reads and re-decodes them.
   ---------------------------------------------------------------- */
const DB_NAME = "looper-audio";
const STORE = "samples";
const DB_VERSION = 1;

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// Store one audio file. `blob` is the original File/Blob.
export async function saveAudioBlob(id, name, blob) {
  const db = await openDB();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put({ id, name, blob });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

// Return every stored audio file: [{ id, name, blob }].
export async function getAllAudioBlobs() {
  const db = await openDB();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

// Remove one stored audio file.
export async function deleteAudioBlob(id) {
  const db = await openDB();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
