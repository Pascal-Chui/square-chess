import { ARCHIVE_PAGE_SIZE, cursorOf, shouldReplace, summaryOf, type ArchiveCursor, type ArchiveFilter, type ArchivePage, type ArchiveSummary, type ArchivedGame } from "./archive.ts";

export const ARCHIVE_DB = "square-chess-history";
const SUMMARIES="summaries", DETAILS="details";
let connection:Promise<IDBDatabase>|null=null;
function openDatabase():Promise<IDBDatabase> {
  if(connection) return connection;
  const attempt=new Promise<IDBDatabase>((resolve,reject)=>{
    let req:IDBOpenDBRequest;
    try { req=indexedDB.open(ARCHIVE_DB,1); } catch(e) { reject(e);return; }
    req.onupgradeneeded=()=>{
      const db=req.result, summary=db.createObjectStore(SUMMARIES,{keyPath:"id"});
      summary.createIndex("date",["archivedAt","id"]);
      summary.createIndex("modeDate",["mode","archivedAt","id"]);
      db.createObjectStore(DETAILS,{keyPath:"id"});
    };
    req.onerror=()=>reject(req.error);
    req.onblocked=()=>reject(new Error("Archive database blocked"));
    req.onsuccess=()=>{
      const db=req.result;
      db.onversionchange=()=>{db.close();connection=null;};
      resolve(db);
    };
  });
  connection=attempt;
  void attempt.catch(()=>{if(connection===attempt) connection=null;});
  return attempt;
}
export async function saveArchivedGame(game:ArchivedGame):Promise<void> {
  const db=await openDatabase();
  return new Promise<void>((resolve,reject)=>{
    const tx=db.transaction([SUMMARIES,DETAILS],"readwrite");
    const summaries=tx.objectStore(SUMMARIES), details=tx.objectStore(DETAILS);
    tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??new Error("Archive write aborted"));
    const req=summaries.get(game.id);
    req.onsuccess=()=>{
      const summary=summaryOf(game);
      if(shouldReplace(req.result,summary)){
        summaries.put(summary);
        details.put({id:game.id,pgn:game.pgn});
      }
    };
  });
}
export async function listArchivedGames(filter:ArchiveFilter, after:ArchiveCursor|null=null, excludeId?:string, limit=ARCHIVE_PAGE_SIZE):Promise<ArchivePage> {
  const db=await openDatabase();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(SUMMARIES,"readonly"), store=tx.objectStore(SUMMARIES);
    const index=store.index(filter==="all"?"date":"modeDate");
    // Read only limit+1 summaries in reverse chronological order. Never load PGN bodies here.
    const lower:IDBValidKey=filter==="all"?[0,""]:[filter,0,""];
    const upper:IDBValidKey=filter==="all"?(after?[after.archivedAt,after.id]:[Number.MAX_SAFE_INTEGER,"\uffff"]):(after?[filter,after.archivedAt,after.id]:[filter,Number.MAX_SAFE_INTEGER,"\uffff"]);
    const req=index.openCursor(IDBKeyRange.bound(lower,upper,false,!!after),"prev");
    const items:ArchiveSummary[]=[];
    let next:ArchiveCursor|null=null;
    req.onsuccess=()=>{
      const cursor=req.result;
      if(!cursor)return;
      const summary=cursor.value as ArchiveSummary;
      if(summary.id===excludeId){cursor.continue();return;}
      if(items.length>=limit){next=cursorOf(items[items.length-1]);return;}
      items.push(summary);cursor.continue();
    };
    tx.oncomplete=()=>resolve({items,next});
    tx.onabort=()=>reject(tx.error??new Error("Archive read aborted"));
  });
}
export async function loadArchivedGame(id:string):Promise<ArchivedGame|null> {
  const db=await openDatabase();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction([SUMMARIES,DETAILS],"readonly");
    const summary=tx.objectStore(SUMMARIES).get(id), detail=tx.objectStore(DETAILS).get(id);
    tx.oncomplete=()=>resolve(summary.result && typeof detail.result?.pgn==="string"?{...summary.result,pgn:detail.result.pgn}:null);
    tx.onabort=()=>reject(tx.error??new Error("Archive read aborted"));
  });
}
