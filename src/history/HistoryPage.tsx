import "./history.css";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "../i18n/I18nProvider";
import { locales, outcomeParts, pluralKey } from "../i18n/messages";
import { Board } from "../Board";
import { Icon } from "../Icon";
import { levelAt } from "../stockfish";
import { restoreArchive, type ArchiveCursor, type ArchiveFilter, type ArchiveSummary, type ArchivedGame } from "./archive";
import { listArchivedGames, loadArchivedGame } from "./repository";
import type { Mode } from "../Menu";
import type { GameOutcome } from "../../supabase/functions/_shared/game-result.mjs";

const filterOptions=["all","bot","local","online"] as const;
const modeKey = {bot:"mode.computer",local:"mode.local",online:"mode.online"} as const;

export type CurrentGame = { id:string; mode:Mode; over:boolean; outcome:GameOutcome|null; moveCount:number; minutes:number; increment:number; depth:number };
type Props = {
  current:CurrentGame|null; revision:number; onResume:()=>void; onNew:()=>void;
  selectedId:string|null; onSelect:(id:string|null)=>void; showCoordinates:boolean;
};
export function HistoryPage({current,revision,onResume,onNew,selectedId,onSelect,showCoordinates}:Props){
  const {t,locale}=useI18n();
  const [filter,setFilter]=useState<ArchiveFilter>("all");
  const [items,setItems]=useState<ArchiveSummary[]>([]);
  const [next,setNext]=useState<ArchiveCursor|null>(null);
  const [loading,setLoading]=useState(true);
  const [failed,setFailed]=useState(false);
  const [retry,setRetry]=useState(0);
  const generation=useRef(0), pending=useRef(false);
  const previousScroll=useRef(0), previousRecord=useRef<string|null>(null);
  const reviewHeading=useRef<HTMLHeadingElement>(null);
  useLayoutEffect(()=>{
    if(selectedId){
      previousRecord.current=selectedId;
      window.scrollTo({top:0,behavior:"instant"});
      reviewHeading.current?.focus({preventScroll:true});
    }else if(previousRecord.current){
      window.scrollTo({top:previousScroll.current,behavior:"instant"});
      const row=Array.from(document.querySelectorAll<HTMLButtonElement>(".history-row")).find(el=>el.dataset.archiveId===previousRecord.current);
      row?.focus({preventScroll:true});
      previousRecord.current=null;
    }
  },[selectedId]);
  // Filter changes and new archival events invalidate in-flight pages.
  useEffect(()=>{
    const version=++generation.current;
    pending.current=true;setLoading(true);setFailed(false);setItems([]);setNext(null);
    void listArchivedGames(filter,null,current?.id).then(page=>{
      if(generation.current!==version)return;
      setItems(page.items);setNext(page.next);
    }).catch(()=>{if(generation.current===version)setFailed(true);}).finally(()=>{
      if(generation.current===version){pending.current=false;setLoading(false);}
    });
    return ()=>{generation.current++;pending.current=false;};
  },[filter,revision,current?.id,retry]);
  async function loadMore(){
    if(!next||pending.current)return;
    const version=generation.current;
    pending.current=true;setLoading(true);setFailed(false);
    try{
      const page=await listArchivedGames(filter,next,current?.id);
      if(generation.current!==version)return;
      setItems(old=>[...old,...page.items.filter(row=>!old.some(x=>x.id===row.id))]);setNext(page.next);
    }catch{if(generation.current===version)setFailed(true);}
    finally{if(generation.current===version){pending.current=false;setLoading(false);}}
  }
  // The summary list is kept mounted while a record is reviewed, preserving the loaded pages.
  const dateFormat=useMemo(()=>new Intl.DateTimeFormat(locales[locale].intl,{dateStyle:"medium",timeStyle:"short"}),[locale]);
  const cadence=(row:{minutes:number;increment:number})=>row.minutes?(row.increment?row.minutes+" + "+row.increment:t("setup.minutes",{count:row.minutes})):t("setup.unlimited");
  const moves=(n:number)=>t(`game.moveCount.${pluralKey(locale,n)}`,{count:n});
  return <main className="history-screen">
    <div hidden={!!selectedId} className="history-library">
      <div className="history-heading"><h1>{t("archive.title")}</h1><button className="primary" onClick={onNew}>{t("game.new")}</button></div>
      {current&&<section className="history-current" aria-label={t(current.over?"archive.latest":"archive.current")}>
        <div className="history-current-info">
          <span className="history-kicker">{t(current.over?"archive.latest":"archive.current")}</span>
          <strong>{t(modeKey[current.mode])}</strong>
          {current.over&&current.outcome&&<span>{outcomeParts(current.outcome,t).summary}</span>}
          <span>{cadence(current)} · {moves(current.moveCount)}{current.mode==="bot"?" · "+t(`level.${levelAt(current.depth).id}`):""}</span>
        </div>
        <button className="primary" onClick={onResume}>{t(current.over?"game.viewBoard":"home.resume")}</button>
      </section>}
      <section className="history-archive" aria-label={t("archive.previous")}>
        <h2>{t("archive.previous")}</h2>
        <div className="history-filters" role="group" aria-label={t("archive.filter")}>
          {filterOptions.map(f=><button key={f} aria-pressed={filter===f} onClick={()=>setFilter(f)}>{t(f==="all"?"archive.all":modeKey[f])}</button>)}
        </div>
        {!items.length&&!loading&&!failed&&<p className="history-empty">{t("archive.empty")}</p>}
        <ul className="history-rows" aria-busy={loading}>
          {items.map(row=>{
            const result=row.outcome?outcomeParts(row.outcome,t).summary:t("archive.interrupted");
            const resultClass=row.outcome?.status==="finished"&&row.color ? row.outcome.winner===null?"draw":row.outcome.winner===row.color?"won":"lost":"neutral";
            return <li key={row.id}><button className="history-row" onClick={()=>{previousScroll.current=window.scrollY;onSelect(row.id);}} data-archive-id={row.id}>
              <span className="history-row-info"><strong>{t(modeKey[row.mode])}{row.mode==="bot"&&row.depth!==null?" · "+t(`level.${levelAt(row.depth).id}`):""}</strong><span>{dateFormat.format(row.archivedAt)} · {cadence(row)} · {moves(row.moveCount)}</span></span>
              <span className={"history-result "+resultClass}>{result}</span>
              <span className="history-open">{t("game.reviewGame")}</span>
            </button></li>;
          })}
        </ul>
        {failed&&<div className="history-feedback" role="alert"><span>{t("archive.readFailed")}</span><button onClick={()=>next?void loadMore():setRetry(n=>n+1)}>{t("archive.retry")}</button></div>}
        {loading&&<p className="history-feedback" role="status">{t("archive.loading")}</p>}
        {next&&!loading&&!failed&&<button className="history-more" onClick={()=>void loadMore()}>{t("archive.more")}</button>}
      </section>
    </div>
    {selectedId&&<ArchivedReview key={selectedId} id={selectedId} onBack={()=>onSelect(null)} showCoordinates={showCoordinates} headingRef={reviewHeading}/>}
  </main>;
}
function ArchivedReview({id,onBack,showCoordinates,headingRef}:{id:string;onBack:()=>void;showCoordinates:boolean;headingRef:React.Ref<HTMLHeadingElement>}){
  const {t}=useI18n();
  const [record,setRecord]=useState<ArchivedGame|null>(null);
  const [chess,setChess]=useState<ReturnType<typeof restoreArchive>|null>(null);
  const [loading,setLoading]=useState(true);
  const [ply,setPly]=useState(0),[flip,setFlip]=useState(false),[showPgn,setShowPgn]=useState(false);
  useEffect(()=>{
    let live=true;
    void loadArchivedGame(id).then(data=>{
      if(!data)throw new Error("Missing archive");
      const game=restoreArchive(data);
      if(live){setRecord(data);setChess(game);setPly(data.moveCount);setFlip(data.color==="b");}
    }).catch(()=>{if(live){setRecord(null);setChess(null);}}).finally(()=>{if(live)setLoading(false);});
    return()=>{live=false;};
  },[id]);
  const moves=useMemo(()=>chess?.history({verbose:true})??[],[chess]);
  const navigate=(n:number)=>setPly(Math.max(0,Math.min(moves.length,n)));
  useEffect(()=>{
    const keys=(e:KeyboardEvent)=>{
      if(e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement)?.tagName??""))return;
      if(["ArrowLeft","ArrowRight","Home","End"].includes(e.key)){
        e.preventDefault();
        setPly(p=>Math.max(0,Math.min(moves.length,e.key==="Home"?0:e.key==="End"?moves.length:p+(e.key==="ArrowLeft"?-1:1))));
      }
    };
    window.addEventListener("keydown",keys);
    return()=>window.removeEventListener("keydown",keys);
  },[moves.length]);
  function download(){
    if(!record)return;
    const blob=new Blob([record.pgn],{type:"application/x-chess-pgn"});
    const url=URL.createObjectURL(blob),a=document.createElement("a");
    a.href=url;a.download="square-chess-"+record.archivedAt+".pgn";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <section className="archive-review" aria-label={t("archive.review")}>
    <div className="history-heading"><h1 ref={headingRef} tabIndex={-1}>{t("archive.review")}</h1><button onClick={onBack}>{t("archive.back")}</button></div>
    {loading?<p role="status">{t("archive.loading")}</p>:!record||!chess?<p role="alert">{t("archive.readFailed")}</p>:<>
      <div className="archive-review-meta"><strong>{t(modeKey[record.mode])}</strong><span>{record.outcome?outcomeParts(record.outcome,t).summary:t("archive.interrupted")} · {t("archive.readOnly")}</span></div>
      <div className="archive-review-grid">
        <div className="archive-board">
          <div className="board-frame"><Board fen={ply===0?moves[0]?.before??chess.fen():moves[ply-1].after} last={moves[ply-1]} canPlay={false} premoves={[]} flip={flip} showHints={false} animate={false} showCoordinates={showCoordinates} highlightLast drawEnabled={false} drawMode={false} ink="gold" clearToken={0} onMove={()=>false}/></div>
          <div className="board-tools" aria-label={t("game.boardTools")}><div className="review-controls" aria-label={t("game.review")}>
            <button aria-label={t("game.first")} disabled={ply===0} onClick={()=>navigate(0)}><Icon name="first" size={17}/></button>
            <button aria-label={t("game.previous")} disabled={ply===0} onClick={()=>navigate(ply-1)}><Icon name="previous" size={19}/></button>
            <button aria-label={t("game.next")} disabled={ply===moves.length} onClick={()=>navigate(ply+1)}><Icon name="next" size={19}/></button>
            <button aria-label={t("game.last")} disabled={ply===moves.length} onClick={()=>navigate(moves.length)}><Icon name="last" size={17}/></button>
          </div><button aria-label={t("game.flip")} onClick={()=>setFlip(x=>!x)}><Icon name="flip" size={18}/></button></div>
          <p className="archive-ply" role="status">{t("game.ply",{current:ply,total:moves.length})}</p>
        </div>
        <div className="archive-moves">
          <h2>{t("game.history")}</h2>
          <ol className="archive-move-list">{moves.map((m,i)=><li key={i}><button aria-current={ply===i+1?"step":undefined} aria-label={t("game.moveAria",{number:i+1,san:m.san})} onClick={()=>navigate(i+1)}>{Math.floor(i/2)+1}{m.color==="w"?".":"…"} {m.san}</button></li>)}</ol>
          <div className="archive-export"><button onClick={()=>setShowPgn(x=>!x)} aria-expanded={showPgn}>{t("dialog.pgn")}</button><button onClick={download}>{t("common.downloadPgn")}</button></div>
          {showPgn&&<textarea className="archive-pgn" aria-label={t("dialog.pgnNotation")} readOnly value={record.pgn} rows={7}/>}
        </div>
      </div>
    </>}
  </section>;
}
