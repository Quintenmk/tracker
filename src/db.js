import { editionLanguage, isBetterEdition, t } from "./i18n.js";

const DB_NAME = "workout-tracker";
const STORE = "tracker";
const KEY = "state";

export class StaleStateError extends Error {
  constructor() {
    super("Another tab saved a change. Reload the latest entry before trying again.");
  }
}

export function openDatabase() {
  return new Promise((resolve, reject) => {
    const name = isBetterEdition() ? DB_NAME + "-better" : editionLanguage() === "zh-CN" ? DB_NAME + "-zh-CN" : DB_NAME;
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error(t("Close other workout tracker tabs to open the saved data.",
      "请关闭其他训练记录标签页，再打开已保存的数据。")));
  });
}

export function readState(db) {
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE).objectStore(STORE).get(KEY);
    request.onsuccess = () => resolve(request.result ?? null);
    request.onerror = () => reject(request.error);
  });
}

export function writeState(db, expectedVersion, change) {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, "readwrite");
    const store = transaction.objectStore(STORE);
    const request = store.get(KEY);
    let updated;
    let failure;
    request.onsuccess = () => {
      try {
        const current = request.result;
        if ((current?.version ?? null) !== expectedVersion) throw new StaleStateError();
        const state = change(current?.state);
        updated = { version: (current?.version ?? 0) + 1, state };
        store.put(updated, KEY);
      } catch (error) {
        failure = error;
        transaction.abort();
      }
    };
    transaction.oncomplete = () => resolve(updated);
    transaction.onabort = () => reject(failure ?? transaction.error ?? new Error("The save was interrupted."));
  });
}
