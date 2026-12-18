import { editionLanguage, isBetterEdition, t } from "./i18n.js";

const DB_NAME = "workout-tracker";
const STORE = "tracker";
const KEY = "state";
const ACTIVE = "active";
const SPLIT = 2;
// v3 retains the v2 layout. Older code cannot review the new per-set drafts.
const REVIEW_ENTRIES = 3;
// v4 keeps both records intact. Previous writers cannot validate a frozen
// comparison after the workout it cites has had a date correction.
const AUDITED_DATES = 4;
// Older writers cannot inspect or maintain private coaching references.
const COACHING = 5;
// Mapping, decisions and the history of target changes need a compatible writer.
const COACH_HISTORY = 6;
// The split layout stays intact. A v6 writer could infer origins on imported sessions.
const START_ORIGINS = 7;

export class StaleStateError extends Error {
  constructor() {
    super("Another tab saved a change. Reload the latest entry before trying again.");
  }
}

function databaseName() {
  return isBetterEdition() ? DB_NAME+"-better" : editionLanguage()==="zh-CN" ? DB_NAME+"-zh-CN" : DB_NAME;
}

function putState(store,record) {
  const {version,state}=record;
  if (store.transaction.db.version===1) {
    store.put(record,KEY);
    return;
  }
  if (!Number.isSafeInteger(version) || version<1 || !state || !Array.isArray(state.sessions)) {
    throw new Error("Unrecognized Tracker data. The saved version has been kept.");
  }
  store.put({generation:version,state:{...state,draft:null}},KEY);
  store.put({generation:version,version,draft:state.draft??null},ACTIVE);
}

function connect(recovery=false) {
  return new Promise((resolve,reject)=>{
    const schema=isBetterEdition()?START_ORIGINS:1;
    const request=recovery ? indexedDB.open(databaseName()) : indexedDB.open(databaseName(),schema);
    let blocked=false;
    request.onupgradeneeded=event=>{
      const tx=request.transaction;
      if (recovery || blocked) { tx.abort(); return; }
      if (!event.oldVersion) {
        request.result.createObjectStore(STORE);
        return;
      }
      if (event.oldVersion>=SPLIT) return;
      // Version change and both records commit together. On quota, abort, or
      // an unreadable old state IndexedDB leaves the original database intact.
      const store=tx.objectStore(STORE);
      const old=store.get(KEY);
      old.onsuccess=()=>{
        if (old.result===undefined) return;
        try { putState(store,old.result); }
        catch { tx.abort(); }
      };
    };
    request.onsuccess=()=>{
      const db=request.result;
      if (blocked) { db.close(); return; }
      if (recovery && ![1,SPLIT,REVIEW_ENTRIES,AUDITED_DATES,COACHING,COACH_HISTORY,START_ORIGINS].includes(db.version)) {
        db.close();
        reject(new Error("Open this backup with the newer Tracker version."));
        return;
      }
      db.onversionchange=()=>db.close();
      resolve(db);
    };
    request.onerror=()=>reject(request.error);
    request.onblocked=()=>{
      blocked=true;
      reject(new Error(t("Close other workout tracker tabs to open the saved data.",
        "请关闭其他训练记录标签页，再打开已保存的数据。")));
    };
  });
}

export function openDatabase() {
  return connect();
}

// An export-only fallback must never initiate an upgrade or initialize a
// missing database. The old writer cannot reopen schema 2 with open(name,1).
export async function readForRecovery() {
  const db=await connect(true);
  try { return await readState(db); }
  finally { db.close(); }
}

function combine(base,active) {
  if (!base && !active) return null;
  if (!base?.state || !active || base.generation!==active.generation ||
      !Number.isSafeInteger(active.version) || active.version<base.generation ||
      !Object.hasOwn(active,"draft")) throw new Error("Incomplete saved workout. No data has been changed.");
  return {version:active.version,state:{...base.state,draft:active.draft}};
}

function transaction(db,mode,operation) {
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(STORE,mode);
    let output,failure;
    tx.oncomplete=()=>resolve(output);
    tx.onabort=()=>reject(failure ?? tx.error ?? new Error("The save was interrupted."));
    const store=tx.objectStore(STORE);
    const get=(key,then)=>{
      const request=store.get(key);
      request.onsuccess=()=>{
        try { output=then(request.result); }
        catch(error) { failure=error;tx.abort(); }
      };
    };
    operation(store,get);
  });
}

function whole(db,mode,apply) {
  return transaction(db,mode,(store,get)=>{
    if (db.version===1) {
      get(KEY,record=>apply(record??null,store));
      return;
    }
    const base=store.get(KEY);
    get(ACTIVE,active=>apply(combine(base.result,active),store));
  });
}

export function readState(db) {
  return whole(db,"readonly",state=>state);
}

export function writeState(db,expectedVersion,change) {
  return whole(db,"readwrite",(current,store)=>{
    if ((current?.version??null)!==expectedVersion) throw new StaleStateError();
    const updated={version:(current?.version??0)+1,state:change(current?.state)};
    putState(store,updated);
    return updated;
  });
}

// This path is restricted to mutations of the existing active draft. Pause,
// finish, import, reset and any other cross-record edit use writeState.
export function writeDraft(db,saved,change) {
  if (db.version===1) return writeState(db,saved.version,change);
  return transaction(db,"readwrite",(store,get)=>{
    get(ACTIVE,active=>{
      if (!active?.draft || active.version!==saved.version ||
          saved.state.draft?.transferId!==active.draft.transferId ||
          saved.state.draft?.id!==active.draft.id) throw new StaleStateError();
      const {id,transferId}=active.draft;
      const {draft}=change({draft:active.draft});
      if (!draft || draft.id!==id || draft.transferId!==transferId) throw new StaleStateError();
      const version=active.version+1;
      store.put({...active,version,draft},ACTIVE);
      return {version,state:{...saved.state,draft}};
    });
  });
}
