import React, {
  lazy, Suspense,
  useCallback,
  useEffect,
  useMemo,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createRoot } from "react-dom/client";
import { I18nProvider, useI18n } from "./i18n/I18nProvider";
import { message, outcomeParts, pluralKey, roomErrorMessage, type Message, type MessageKey } from "./i18n/messages";
import { Chess, type Square, type Color, type PieceSymbol } from "chess.js";
import Peer, { type DataConnection } from "peerjs";
import "./ui/tokens.css";
import "./style.css";
import "./surfaces.css";
import "./layout.css";
import { Board } from "./Board";
import { appendPremove, legalPremove, needsPromotion, plannedMove, premoveLimit, projectPremoves, type Premove, type Promotion } from "./premoves";
import { Piece } from "./Piece";
import { inkColors, type InkColor } from "./annotations";
import { clockRuns, storedSession, saveSession, type LocalSession, validCadence, setupPreference, saveSetupPreference } from "./session";
import { storage, storageKeys } from "./storage";
import { captureArchivedGame, localGameId, onlineGameId } from "./history/archive";
import { saveArchivedGame } from "./history/repository";
import { tickClock, incrementClock, type ClockPair } from "./domain/clock";
import { snapshotPosition, restorePosition, applyLegalMove } from "./domain/game";
import { decodeDirectMessage, type Wire } from "./multiplayer/direct-protocol";
import { createPoller } from "./multiplayer/polling";
import { decodeOutcome, legacyEnded, makeOutcome, timeoutOutcome, type GameOutcome } from "../supabase/functions/_shared/game-result.mjs";
import { material, capturedBy, resolveOutcome, undoAllowed, exportPgn, opening, readEvaluation, evaluationLabel, evaluationPercent, type Evaluation } from "./game-details";
import { configuredEndpoint, readRoom, writeRoom, clearRoom, newRoom, roomRequest, RoomError, serverCode,
  type RoomSession, type RoomState, type RoomAction, type RoomMove } from "./online";
import { defaultLevel, levelAt, engineOptions, positionCommand, parseBestMove } from "./stockfish";
import { Home, Setup, Appearance, type Mode } from "./Menu";
import { Icon } from "./Icon";
import { Dialog } from "./ui/Dialog";
import { initialRoute, nextRoute, readEntry, safeRoute, sameRoute, type Screen, type Route } from "./navigation";
import {
  boards,
  sets,
  getBoard,
  spriteStyle,
  savedPreference,
  type BoardTheme,
  type PieceSet,
} from "./themes";
const roomLink = new URLSearchParams(location.search).get("room") || "";
function setting(key: string, fallback = true) {
  try {
    return storage.read(key) === null
      ? fallback
      : storage.read(key) === "true";
  } catch {
    return fallback;
  }
}
function savedPremoveLimit() {
  try { return premoveLimit(Number(storage.read(storageKeys.premoveLimit))); }
  catch { return premoveLimit(null); }
}
type Time = ClockPair;
const base = import.meta.env.BASE_URL;
const HistoryPage = lazy(()=>import("./history/HistoryPage").then(m=>({default:m.HistoryPage})));
function App() {
  const {t,locale} = useI18n();
  const [saved] = useState(storedSession);
  const [retainedRoom] = useState(readRoom);
  const [initialGameId] = useState(()=>retainedRoom?onlineGameId(retainedRoom.code,retainedRoom.color):saved?.gameId??localGameId());
  const gameIdRef=useRef(initialGameId);
  const archivedFinishedId=useRef<string|null>(null);
  const archiveTransition=useRef(false);
  const [archiveRevision,setArchiveRevision]=useState(0);
  const [librarySelected,setLibrarySelected]=useState<string|null>(null);
  const [serverSession, setServerSession] = useState<RoomSession | null>(retainedRoom);
  const [serverEndpoint, setServerEndpoint] = useState<string | null>(null);
  const [remotePhase, setRemotePhase] = useState<"connecting"|"waiting"|"active"|"finished"|"error">("connecting");
  const [remoteBusy, setRemoteBusy] = useState(false);
  // Direct guests also wait for the authoritative host response, otherwise
  // rerenders could send several queued moves using the same base position.
  const [directBusy, setDirectBusy] = useState(false);
  const directPending = useRef<{ base: string; timer: number } | null>(null);
  const [premoves, setPremoves] = useState<Premove[]>([]);
  const premoveRef = useRef<Premove[]>([]);
  const updatePremoves = useCallback((next: Premove[]) => {
    premoveRef.current = next;
    setPremoves(next);
  }, []);
  const clearPremoves = useCallback(() => {
    if (premoveRef.current.length) updatePremoves([]);
  }, [updatePremoves]);
  function clearDirectPending() {
    if (directPending.current) {
      window.clearTimeout(directPending.current.timer);
      directPending.current = null;
      setDirectBusy(false);
    }
  }
  const [drawOffer, setDrawOffer] = useState<Color | null>(null);
  const remoteRef = useRef<RoomSession | null>(retainedRoom);
  const pendingAction = useRef(retainedRoom?.pending ?? null);
  const remoteSnapshot = useRef<{ state: RoomState; receivedAt: number } | null>(null);
  const remoteWriting = useRef(false);
  const remoteStopped = useRef(false);
  const remoteSyncNow = useRef<() => void>(()=>{});
  useEffect(() => { let live = true; configuredEndpoint().then(url => { if (live) setServerEndpoint(url); }); return () => { live = false; }; }, []);
  const [initialGame] = useState(() => {
    const g = new Chess();
    try { if (!retainedRoom && saved?.pgn) g.loadPgn(saved.pgn); } catch {}
    return g;
  });
  const game = useRef(initialGame),
    [screen, setScreenState] = useState<Screen>(roomLink && !retainedRoom ? "setup" : "home"),
    [setupMode, setSetupMode] = useState<Mode>(roomLink ? "online" : "bot"),
    [setupMinutes, setSetupMinutes] = useState(() => setupPreference(roomLink ? "online":"bot").minutes),
    [setupIncrement, setSetupIncrement] = useState(() => setupPreference(roomLink ? "online":"bot").increment),
    [setupDepth, setSetupDepth] = useState(() => setupPreference(roomLink ? "online":"bot").depth),
    [hasGame, setHasGame] = useState(!!retainedRoom || !!saved),
    [theme, setTheme] = useState<BoardTheme>(() =>
      savedPreference(storageKeys.board, boards, "royal"),
    ),
    [pieceSet, setPieceSet] = useState<PieceSet>(() =>
      savedPreference(storageKeys.pieces, sets, "royal"),
    ),
    [showHints, setShowHints] = useState(() => setting(storageKeys.hints)),
    [animate, setAnimate] = useState(() => setting(storageKeys.animate)),
    [showCoordinates, setShowCoordinates] = useState(() => setting(storageKeys.coordinates)),
    [showLast, setShowLast] = useState(() => setting(storageKeys.last)),
    [drawEnabled, setDrawEnabled] = useState(() => setting(storageKeys.draw)),
    [autoQueen, setAutoQueen] = useState(() => setting(storageKeys.autoQueen, false)),
    [premovesEnabled, setPremovesEnabled] = useState(() => setting(storageKeys.premoves)),
    [maxPremoves, setMaxPremoves] = useState(savedPremoveLimit),
    [drawMode, setDrawMode] = useState(false),
    [ink, setInk] = useState<InkColor>("gold"),
    [clearToken, clearMarks] = useState(0),
    [reviewPly, setReviewPly] = useState<number | null>(null),
    [confirmResign, setConfirmResign] = useState(false),
    [confirmForget, setConfirmForget] = useState(false),
    [confirmDraw, setConfirmDraw] = useState(false),
    [confirmReplace, setConfirmReplace] = useState(false),
    [resultSeen, setResultSeen] = useState(true),
    [pgnPreview, setPgnPreview] = useState(false),
    [evalEnabled, setEvalEnabled] = useState(false),
    [evaluation, setEvaluation] = useState<Evaluation | null>(null),
    [evalFailed, setEvalFailed] = useState(false),
    [rev, refresh] = useState(0),
    [mode, setMode] = useState<Mode>(retainedRoom ? "online" : saved?.mode ?? "local"),
    [flip, setFlip] = useState(retainedRoom ? retainedRoom.color === "b" : saved?.flip ?? false),
    [minutes, setMinutes] = useState(retainedRoom?.minutes ?? saved?.minutes ?? 10),
    [increment, setIncrement] = useState(retainedRoom?.increment ?? saved?.increment ?? 0),
    [clock, setClock] = useState<Time>(retainedRoom ? [retainedRoom.minutes*60,retainedRoom.minutes*60] : saved?.clock ?? [600, 600]),
    [started, setStarted] = useState(retainedRoom ? false : saved?.started ?? false),
    [ended, setEnded] = useState<GameOutcome | null>(retainedRoom ? null : decodeOutcome(saved?.outcome, saved?.ended)),
    [depth, setDepth] = useState(saved?.depth ?? defaultLevel),
    [thinking, setThinking] = useState(false),
    [botError, setBotError] = useState(false),
    [botAttempt, retryBot] = useState(0),
    [promo, setPromo] = useState<{ from: Square; to: Square; premove?: boolean } | null>(null),
    [notice, setNotice] = useState<Message | null>(null),
    [onlineStatus, setOnlineStatus] = useState<Message | null>(retainedRoom ? message("net.reconnecting") : null),
    [room, setRoom] = useState(retainedRoom?.code ?? ""),
    [join, setJoin] = useState(
      new URLSearchParams(location.search).get("room") || "",
    ),
    [role, setRole] = useState<"host" | "guest" | null>(retainedRoom ? (retainedRoom.color === "w" ? "host" : "guest") : null),
    [connected, setConnected] = useState(false),
    [install, setInstall] = useState<any>(null),
    [installHelp, setInstallHelp] = useState(false);
  const peer = useRef<Peer | null>(null),
    conn = useRef<DataConnection | null>(null),
    clockRef = useRef<Time>(clock),
    modeRef = useRef(mode),
    roleRef = useRef(role),
    minutesRef = useRef(minutes),
    incrementRef = useRef(increment),
    clockHistory = useRef<Time[]>(retainedRoom ? [] : saved?.clockHistory ?? []),
    clockAnchor = useRef<number|null>(null),
    drawOfferRef = useRef<Color|null>(null),
    endedRef = useRef(ended),
    connectedRef = useRef(connected),
    startedRef = useRef(started),
    botWorker = useRef<Worker | null>(null);
  const moveListRef = useRef<HTMLDivElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  const g = game.current;
  // Chess history and the legal position are recomputed only when a move changes them.
  const position = useMemo(() => snapshotPosition(game.current), [rev]);
  const { moves, fen } = position;
  const last = moves.at(-1);
  const viewing = reviewPly !== null && reviewPly < moves.length;
  const shownPly = viewing ? Math.min(reviewPly!, moves.length) : moves.length;
  const shownFen = viewing ? (shownPly === 0 ? moves[0]?.before ?? fen : moves[shownPly - 1].after) : fen;
  const shownLast = viewing ? moves[shownPly - 1] : last;
  const shownMoves = useMemo(() => moves.slice(0, shownPly), [moves, shownPly]);
  const shownMaterial = useMemo(() => material(shownFen), [shownFen]);
  const shownOpening = useMemo(() => opening(shownMoves), [shownMoves]);
  const shownCaptures = useMemo(() => ({w:capturedBy(shownMoves,"w"),b:capturedBy(shownMoves,"b")}), [shownMoves]);
  const navigateMove = useCallback((ply: number) => {
    const clamped = Math.max(0, Math.min(ply, moves.length));
    setReviewPly(clamped === moves.length ? null : clamped);
    setPromo(null);
    if (clamped < moves.length) clearPremoves();
  }, [moves.length, clearPremoves]);
  useEffect(() => {
    if (screen !== "game") return;
    const keys = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement)?.tagName ?? "")) return;
      if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) {
        e.preventDefault();
        navigateMove(e.key === "Home" ? 0 : e.key === "End" ? moves.length : shownPly + (e.key === "ArrowLeft" ? -1 : 1));
      }
      if (e.key === "Escape") {
        clearPremoves(); setDrawMode(false); clearMarks(n => n + 1); setPromo(null); setConfirmResign(false); setConfirmForget(false); setConfirmDraw(false); setConfirmReplace(false); setPgnPreview(false);
      }
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [screen, shownPly, moves.length, navigateMove, clearPremoves]);
  useLayoutEffect(() => {
    const list = moveListRef.current;
    if (!list) return;
    if (!viewing) { list.scrollTop = list.scrollHeight; return; }
    const selected = list.querySelector<HTMLElement>(".move-current");
    if (selected) {
      const row = selected.getBoundingClientRect(), viewport = list.getBoundingClientRect();
      if (row.bottom > viewport.bottom) list.scrollTop += row.bottom - viewport.bottom + 5;
      else if (row.top < viewport.top) list.scrollTop -= viewport.top - row.top + 5;
    } else if (shownPly === 0) list.scrollTop = 0;
  }, [shownPly, screen, moves.length, viewing]);
  const gameResult = useMemo(() => resolveOutcome(game.current,ended), [rev,ended]);
  const resultParts = outcomeParts(gameResult,t);
  const result = resultParts.summary;
  const over = position.gameOver || !!ended;
  // A game that ends while it is on screen announces its result over the board,
  // and the sidebar returns to the result card, which is otherwise out of view.
  const wasOver = useRef(over);
  useEffect(() => {
    if (over && !wasOver.current && screen === "game") {
      setResultSeen(false);
      if (sidebarRef.current) sidebarRef.current.scrollTop = 0;
    }
    if (!over) setResultSeen(true);
    wasOver.current = over;
  }, [over, screen]);
  // An analysis worker is permitted only against the computer, in local play by
  // explicit opt-in, or after the online game is over. Never during live online play.
  const analysisAllowed = mode !== "online" || over;
  const canUndo = undoAllowed(game.current,ended,mode,viewing);
  const pgn = useMemo(() => exportPgn(game.current,ended), [rev,ended]);
  const myColor = mode === "online" ? (role === "guest" ? "b" : "w") : "w";
  const liveBoard = screen === "game" && !over && !viewing;
  const onlineReady = connected && (serverSession ? remotePhase === "active" && !remoteBusy : !directBusy);
  const canPlay = liveBoard && (mode === "local" ||
    (mode === "bot" && g.turn() === "w" && !thinking) ||
    (mode === "online" && onlineReady && g.turn() === myColor));
  const canPremove = premovesEnabled && liveBoard && g.turn() !== myColor &&
    (mode === "bot" && !botError || mode === "online" && onlineReady);
  // Queues are intentionally private and ephemeral. Never resume them after a
  // disconnect, review/menu navigation, game replacement or a terminal state.
  useEffect(() => {
    if (!premovesEnabled || !liveBoard || mode === "local" ||
        (mode === "online" && !connected) || (mode === "bot" && botError)) clearPremoves();
  }, [premovesEnabled, liveBoard, mode, connected, botError, clearPremoves]);
  const routeRef = useRef<Route>(initialRoute(!!roomLink, !!retainedRoom));
  const activeRoom = mode === "online" && hasGame && !!role && !over &&
    ((!!serverSession && remotePhase !== "error") || connected || started);
  const navContext = useRef({hasGame,activeRoom});
  navContext.current = {hasGame,activeRoom};
  function commitRoute(route: Route, restoreSetup = false) {
    const former = routeRef.current;
    routeRef.current = route;
    if (restoreSetup && route.setupMode !== former.setupMode) {
      const preference = setupPreference(route.setupMode);
      setSetupMinutes(preference.minutes); setSetupIncrement(preference.increment); setSetupDepth(preference.depth);
    }
    setSetupMode(route.setupMode);
    setScreenState(route.screen);
    // Navigation isn't a move. Never leave a provisional promotion, queue
    // or modal on another page where it might be triggered by accident.
    if (route.screen !== "game") {clearPremoves(); setPromo(null);}
    if (route.screen === "home") {setReviewPly(null);setDrawMode(false);}
    setConfirmDraw(false);setConfirmResign(false);setConfirmForget(false);setConfirmReplace(false);setPgnPreview(false);setInstallHelp(false);
  }
  function setScreen(next: Screen, newMode?: Mode) {
    const former=routeRef.current;
    const route=nextRoute(former,next,newMode);
    if (sameRoute(former,route)) return;
    try {
      history.pushState({...history.state,squareChessNavigation:{route,previous:former}},"");
    } catch { /* navigation remains usable when browser history is unavailable */ }
    commitRoute(route);
  }
  const onPopRef=useRef<(route:Route)=>void>(()=>{});
  onPopRef.current=route=>{
    const context=navContext.current, safe=safeRoute(route,context.hasGame,context.activeRoom);
    if (!sameRoute(route,safe)) {
      try {history.replaceState({...history.state,squareChessNavigation:{route:safe,previous:readEntry(history.state)?.previous ?? null}},"");} catch {}
    }
    commitRoute(safe,true);
  };
  useEffect(()=>{
    const previousScrollRestoration=history.scrollRestoration;
    try {history.scrollRestoration="manual";history.replaceState({...history.state,squareChessNavigation:{route:routeRef.current,previous:null}},"");} catch {}
    const pop=(e:PopStateEvent)=>{
      const entry=readEntry(e.state);
      if (entry) onPopRef.current(entry.route);
    };
    window.addEventListener("popstate",pop);
    return ()=>{window.removeEventListener("popstate",pop);try {history.scrollRestoration=previousScrollRestoration;} catch {} };
  },[]);
  useLayoutEffect(()=>{
    // The previous screen may have been scrolled far below its header.
    window.scrollTo({top:0,left:0,behavior:"instant"});
  },[screen,setupMode]);
  async function installApp() {
    if (install) {await install.prompt();setInstall(null);}
    else setInstallHelp(true);
  }
  function render() {
    refresh((x) => x + 1);
    setPromo(null);
  }
  // Persist full local game metadata. Clock snapshots are written at most once per
  // displayed second and once on pagehide, never from an online guest or host.
  useEffect(() => {
    if (!hasGame || mode === "online") return;
    const save = () => {
      const savedOutcome = resolveOutcome(game.current,endedRef.current);
      const session: LocalSession = { version: 1, mode, pgn: position.pgn,
        minutes, increment, depth, flip, clock: clockRef.current, clockHistory:clockHistory.current, started: startedRef.current,
        ended: legacyEnded(savedOutcome), schemaVersion: 2, outcome: savedOutcome, gameId:gameIdRef.current };
      saveSession(session);
    };
    save();
    window.addEventListener("pagehide", save);
    return () => window.removeEventListener("pagehide", save);
  }, [hasGame, mode, rev, minutes, increment, depth, flip, started, ended, Math.ceil(clock[0]), Math.ceil(clock[1])]);
  // Save only a snapshot of the actual game, never review position, credentials or
  // a speculative premove. A stable ID makes terminal saves and replacements idempotent.
  async function archiveCurrent(includeUnfinished:boolean):Promise<boolean> {
    if(!hasGame)return true;
    try {
      const record=captureArchivedGame(game.current,{
        id:gameIdRef.current,mode:modeRef.current,minutes:minutesRef.current,increment:incrementRef.current,depth,
        color:modeRef.current==="online"?(roleRef.current==="guest"?"b":"w"):modeRef.current==="bot"?"w":null,
        ended:endedRef.current,includeUnfinished
      });
      if(!record)return true;
      await saveArchivedGame(record);
      setArchiveRevision(n=>n+1);
      return true;
    }catch{
      setNotice(message("archive.saveFailed"));return false;
    }
  }
  // Record completed games promptly, including results received while in menus.
  useEffect(()=>{
    if(!hasGame||!over||archivedFinishedId.current===gameIdRef.current)return;
    const id=gameIdRef.current;archivedFinishedId.current=id;
    void archiveCurrent(false);
  },[hasGame,over,rev,ended,mode]);
  // Do not replace a played game if its archival transaction failed.
  async function archiveBeforeTransition(includeUnfinished=true) {
    if(archiveTransition.current)return false;
    archiveTransition.current=true;
    try{return await archiveCurrent(includeUnfinished);}
    finally{archiveTransition.current=false;}
  }
  function timeSet(v: Time) {
    clockRef.current = v;
    setClock(v);
  }
  function end(v: GameOutcome | null) {
    if (v) clearPremoves();
    endedRef.current = v;
    setEnded(v);
  }
  function start(v: boolean) {
    startedRef.current = v;
    setStarted(v);
  }
  function acceptRemote(session: RoomSession, data: RoomState) {
    if (remoteRef.current !== session) return;
    const old = remoteSnapshot.current?.state;
    if (old && (data.version < old.version || (data.version === old.version && data.serverTime < old.serverTime))) return;
    const changed = game.current.fen() !== data.fen || (data.pgn ? game.current.pgn() !== data.pgn : game.current.history().length !== 0);
    if (changed) {
      const updated = restorePosition(data.pgn,data.fen,data.turn);
      game.current = updated; render();
    }
    remoteSnapshot.current = { state:data, receivedAt:performance.now() };
    timeSet(data.clock);
    minutesRef.current = data.minutes; setMinutes(data.minutes);
    incrementRef.current = data.increment ?? 0; setIncrement(incrementRef.current);
    start(data.status === "active" || game.current.history().length > 0);
    end(decodeOutcome(data.outcome,data.ended));
    setDrawOffer(data.drawOffer);
    setRemotePhase(data.status);
    connectedRef.current = data.status === "active";
    setConnected(connectedRef.current);
    setOnlineStatus(message(data.status === "waiting" ? "net.waitFriend" :
      data.status === "finished" ? "net.finished" : "net.synced"));
    if (pendingAction.current) {
      pendingAction.current = null;
      if (!writeRoom({...session, pending:null, minutes:data.minutes, increment:data.increment ?? 0}))
        setNotice(message("net.saveFailed"));
    }
    if (data.status === "finished") { clearPremoves(); remoteStopped.current = true; }
  }
  useEffect(() => {
    if (!serverSession || serverEndpoint === null) return;
    const session = serverSession;
    // A saved token may only be sent to the exact configured server.
    if (session.endpoint !== serverEndpoint) {
      setRemotePhase("error"); setOnlineStatus(message("net.endpointChanged"));
      return;
    }
    const poller = createPoller({
      isCurrent:()=>remoteRef.current===session,
      stopped:()=>remoteStopped.current,
      writing:()=>remoteWriting.current,
      hidden:()=>document.hidden,
      hasPremoves:()=>premoveRef.current.length>0,
      request:()=>roomRequest(session,pendingAction.current||"sync",{minutes:session.minutes,increment:session.increment ?? 0}),
      accept:data=>acceptRemote(session,data),
      reject:e=>{
        clearPremoves(); connectedRef.current = false; setConnected(false);
        if(e instanceof RoomError && ["missing","access","full","taken","credentials","cadence","protocol"].includes(e.code)){
          setRemotePhase("error");setOnlineStatus(roomErrorMessage(e.detail));remoteStopped.current=true;
        } else setOnlineStatus(message("net.interruptedRetry"));
      },
      schedule:(task,delay)=>window.setTimeout(task,delay),
      cancel:id=>window.clearTimeout(id),
    });
    remoteSyncNow.current=poller.wake;
    window.addEventListener("online",poller.wake);
    document.addEventListener("visibilitychange",poller.wake);
    poller.start();
    return ()=>{
      poller.dispose();remoteSyncNow.current=()=>{};
      window.removeEventListener("online",poller.wake);
      document.removeEventListener("visibilitychange",poller.wake);
    };
  }, [serverSession,serverEndpoint]);
  useEffect(() => {
    if (!serverSession) return;
    const timer = window.setInterval(() => {
      const snapshot = remoteSnapshot.current;
      if (!snapshot || snapshot.state.status !== "active" || !snapshot.state.minutes) return;
      timeSet(tickClock(snapshot.state.clock,snapshot.state.turn,performance.now()-snapshot.receivedAt));
    },200);
    return () => clearInterval(timer);
  },[serverSession]);
  async function sendRemote(action: RoomAction, move?: RoomMove) {
    const session = remoteRef.current, snapshot = remoteSnapshot.current;
    if (!session || !snapshot || remoteWriting.current) return;
    remoteWriting.current = true; setRemoteBusy(true);
    try {
      const result = await roomRequest(session,action,{version:snapshot.state.version,...move});
      if (remoteRef.current === session) acceptRemote(session,result);
    } catch (e) {
      if (remoteRef.current !== session) return;
      if (action === "move") {
        // The write may have succeeded remotely before the response was lost.
        // Never retry a speculative move or submit another until we resync.
        clearPremoves(); connectedRef.current = false; setConnected(false);
      }
      setNotice(e instanceof RoomError ? roomErrorMessage(e.detail) : message("net.interruptedSync"));
    } finally {
      if (remoteRef.current === session) {
        remoteWriting.current = false; setRemoteBusy(false); remoteSyncNow.current();
      }
    }
  }
  function publish() {
    if (!remoteRef.current && roleRef.current === "host" && conn.current?.open) {
      const msg: Wire = {
        type: "state",
        pgn: game.current.pgn(),
        fen: game.current.fen(),
        clock: clockRef.current,
        minutes: minutesRef.current,
        increment: incrementRef.current,
        ended: legacyEnded(endedRef.current), outcome: endedRef.current,
        drawOffer: drawOfferRef.current,
      };
      conn.current.send(msg);
    }
  }
  function reset(next = minutesRef.current,id=localGameId()) {
    gameIdRef.current=id;
    clearPremoves(); clearDirectPending();
    botWorker.current?.terminate();
    botWorker.current = null;
    setThinking(false);
    setBotError(false);
    setReviewPly(null);
    setDrawMode(false);
    clearMarks(n => n + 1);
    game.current = new Chess();
    clockHistory.current=[]; clockAnchor.current=null;
    setEvalEnabled(false); setPgnPreview(false); setConfirmDraw(false); setConfirmResign(false);
    drawOfferRef.current=null; setDrawOffer(null);
    timeSet([next * 60, next * 60]);
    start(false);
    end(null);
    render();
    publish();
  }
  function disconnect() {
    clearPremoves(); clearDirectPending();
    remoteRef.current = null; remoteSnapshot.current = null; pendingAction.current = null;
    remoteWriting.current = false; remoteStopped.current = false;
    clearRoom(); setServerSession(null); setRemoteBusy(false); drawOfferRef.current=null; setDrawOffer(null); setRemotePhase("connecting");
    const oldConnection = conn.current,
      oldPeer = peer.current;
    conn.current = null;
    peer.current = null;
    oldConnection?.close();
    oldPeer?.destroy();
    connectedRef.current = false;
    setConnected(false);
    roleRef.current = null;
    setRole(null);
    setRoom("");
    setOnlineStatus(null);
  }
  async function leaveRoom() {
    if(!(await archiveBeforeTransition()))return false;
    disconnect();
    setConfirmForget(false);
    const local = storedSession();
    if (local) {
      gameIdRef.current=local.gameId??localGameId();
      const restored = new Chess();
      if (local.pgn) restored.loadPgn(local.pgn);
      game.current = restored; modeRef.current = local.mode; setMode(local.mode);
      minutesRef.current = local.minutes; setMinutes(local.minutes); setDepth(local.depth);
      incrementRef.current=local.increment??0; setIncrement(incrementRef.current);
      clockHistory.current=local.clockHistory??[]; clockAnchor.current=null;
      setEvalEnabled(false);
      setFlip(local.flip); timeSet(local.clock); start(local.started); end(decodeOutcome(local.outcome,local.ended));
      setHasGame(true); render();
    } else setHasGame(false);
    goHome();
    return true;
  }
  async function chooseMode(m: Mode) {
    if (activeRoom) {
      setNotice(message("net.leaveFirst"));
      setScreen("game");
      return;
    }
    // If a local game was retained during an online match, restore it before
    // configuring another local game. Starting then uses the normal archive
    // and replacement confirmation instead of silently overwriting the backup.
    if(hasGame && mode==="online" && m!=="online" && !(await leaveRoom()))return;
    clearPremoves(); setPromo(null);
    const preference = setupPreference(m);
    setSetupMinutes(preference.minutes); setSetupIncrement(preference.increment); setSetupDepth(preference.depth);
    setScreen("setup",m);
  }
  // A local game or a game against the computer that is under way is only replaced
  // after an explicit confirmation. Online rooms are guarded by chooseMode.
  const gameInProgress = hasGame && mode !== "online" && !over && moves.length > 0;
  function requestStart() {
    if (gameInProgress) { setConfirmReplace(true); return; }
    beginGame();
  }
  async function beginGame() {
    if(!(await archiveBeforeTransition()))return;
    setConfirmReplace(false);
    disconnect();
    modeRef.current = setupMode;
    setMode(setupMode);
    minutesRef.current = setupMinutes;
    setMinutes(setupMinutes);
    incrementRef.current=setupMinutes ? setupIncrement:0; setIncrement(incrementRef.current);
    setDepth(setupDepth);
    setFlip(false);
    reset(setupMinutes);
    setHasGame(true);
    setScreen("game");
  }
  useEffect(() => {
    if (screen==="setup") saveSetupPreference(setupMode,{minutes:setupMinutes,increment:setupMinutes ? setupIncrement:0,depth:setupDepth});
  },[screen,setupMode,setupMinutes,setupIncrement,setupDepth]);
  async function replay() {
    if (!over) return;
    if (mode==="online") { if(await leaveRoom()){setSetupMinutes(minutes);setSetupIncrement(increment);setScreen("setup","online");}return; }
    if(!(await archiveBeforeTransition()))return;
    reset(minutes);setScreen("game");
  }
  function openAppearance() {
    if (screen === "appearance") return;
    clearPremoves(); setPromo(null);
    setScreen("appearance");
  }
  function openLibrary(){
    setLibrarySelected(null);
    setScreen("library");
  }
  function goHome() {
    clearPremoves();
    setScreen("home");
    setPromo(null);
    setReviewPly(null);
    setDrawMode(false);
  }
  useEffect(() => {
    try {
      storage.write(storageKeys.board, theme);
      storage.write(storageKeys.pieces, pieceSet);
      storage.write(storageKeys.hints, String(showHints));
      storage.write(storageKeys.animate, String(animate));
      storage.write(storageKeys.coordinates, String(showCoordinates));
      storage.write(storageKeys.last, String(showLast));
      storage.write(storageKeys.draw, String(drawEnabled));
      storage.write(storageKeys.autoQueen, String(autoQueen));
      storage.write(storageKeys.premoves, String(premovesEnabled));
      storage.write(storageKeys.premoveLimit, String(maxPremoves));
    } catch {}
  }, [theme, pieceSet, showHints, animate, showCoordinates, showLast, drawEnabled, autoQueen, premovesEnabled, maxPremoves]);
  function settleClock() {
    if (clockAnchor.current === null || endedRef.current || game.current.isGameOver() || !minutesRef.current || remoteRef.current) return !endedRef.current;
    const now=performance.now(),i=game.current.turn()==="w"?0:1;
    const next=tickClock(clockRef.current,game.current.turn(),now-clockAnchor.current);
    clockAnchor.current=now; timeSet(next);
    if(next[i]<=0) {
      end(timeoutOutcome(game.current,game.current.turn())); publish(); return false;
    }
    return true;
  }
  function apply(from: Square, to: Square, promotion?: PieceSymbol) {
    if (endedRef.current || game.current.isGameOver() || !settleClock()) return false;
    try {
      const move = applyLegalMove(game.current,from,to,promotion);
      if (!move) return false;
      clockHistory.current.push([...clockRef.current] as Time);
      if (minutesRef.current && incrementRef.current) {
        timeSet(incrementClock(clockRef.current,move.color,incrementRef.current));
      }
      if (drawOfferRef.current && drawOfferRef.current!==move.color) { drawOfferRef.current=null;setDrawOffer(null); }
      start(true);
      if (game.current.isGameOver()) clearPremoves();
      render();
      publish();
      return true;
    } catch {
      return false;
    }
  }
  function makeMove(from: Square, to: Square, promotion?: PieceSymbol) {
    const current = game.current;
    if (!canPlay || endedRef.current || current.isGameOver() ||
        (mode !== "local" && current.turn() !== myColor) ||
        !current.moves({ square: from, verbose: true }).some(m => m.to === to && m.promotion === promotion)) return false;
    if (mode === "online" && !connectedRef.current) return false;
    if (mode === "online" && serverSession) {
      if (remoteWriting.current || !remoteSnapshot.current || remoteSnapshot.current.state.fen !== current.fen()) return false;
      void sendRemote("move",{from,to,promotion});
      setPromo(null);
      return true;
    }
    if (mode === "online" && role === "guest") {
      const connection = conn.current;
      if (!connection?.open || directPending.current) return false;
      const pending = { base: current.fen(), timer: 0 };
      pending.timer = window.setTimeout(() => {
        if (directPending.current !== pending) return;
        clearDirectPending(); clearPremoves();
        setNotice(message("net.unconfirmedMove"));
        if (connection.open) connection.send({type:"hello"} satisfies Wire);
      }, 8000);
      directPending.current = pending;
      setDirectBusy(true);
      try { connection.send({ type:"move", from, to, promotion, base:pending.base } satisfies Wire); }
      catch { clearDirectPending(); clearPremoves(); return false; }
      setPromo(null);
      return true;
    }
    return apply(from, to, promotion);
  }
  function queuePremove(from: Square, to: Square, promotion?: Promotion) {
    if (!canPremove || endedRef.current || game.current.turn() === myColor || game.current.isGameOver()) return false;
    if (premoveRef.current.length >= maxPremoves) {
      setNotice(message("premove.full",{limit:maxPremoves})); return false;
    }
    const projection = projectPremoves(game.current, myColor, premoveRef.current);
    const move = projection && plannedMove(projection, myColor, from, to, promotion);
    if (!move) return false;
    const next = appendPremove(premoveRef.current, move, maxPremoves);
    if (!next) return false;
    updatePremoves(next);
    if (next.length === 1 && serverSession) remoteSyncNow.current();
    setPromo(null);
    return true;
  }
  function tryMove(from: Square, to: Square) {
    if (canPremove) {
      if (premoveRef.current.length >= maxPremoves) {
        setNotice(message("premove.full",{limit:maxPremoves})); return false;
      }
      const projection = projectPremoves(game.current, myColor, premoveRef.current);
      const piece = projection?.get(from);
      if (!piece || piece.color !== myColor) return false;
      if (needsPromotion(piece, to)) {
        if (!plannedMove(projection!, myColor, from, to, "q")) return false;
        if (autoQueen) return queuePremove(from, to, "q");
        setPromo({ from, to, premove:true }); return true;
      }
      return queuePremove(from, to);
    }
    if (premoveRef.current.length) return false; // Automatic head has priority.
    const candidates = game.current.moves({ square: from, verbose: true }).filter(m => m.to === to);
    if (!canPlay || !candidates.length) return false;
    if (candidates.some(m => m.promotion)) {
      if (autoQueen) return makeMove(from, to, "q");
      setPromo({ from, to });
      return true;
    }
    return makeMove(from, to);
  }
  // Keep the board memoized while clocks and menus update.
  const boardAction = useRef(tryMove);
  boardAction.current = tryMove;
  const onBoardMove = useCallback(
    (from: Square, to: Square) => boardAction.current(from, to),
    [],
  );
  function setup(c: DataConnection) {
    if (conn.current && conn.current !== c) {
      c.close();
      return;
    }
    conn.current = c;
    setOnlineStatus(message("net.connecting"));
    const timeout = window.setTimeout(() => {
      if (conn.current !== c || c.open) return;
      conn.current = null;
      c.close();
      connectedRef.current = false;
      setConnected(false);
      setOnlineStatus(message("net.expired"));
    }, 25000);
    c.on("open", () => {
      window.clearTimeout(timeout);
      if (conn.current !== c) {
        c.close();
        return;
      }
      connectedRef.current = true;
      setConnected(true);
      setOnlineStatus(message("net.friendConnected"));
      if (roleRef.current === "host") publish();
      else c.send({ type: "hello" } satisfies Wire);
    });
    c.on("data", (raw) => {
      if (conn.current !== c) return;
      const d = decodeDirectMessage(raw);
      if (!d) return;
      const host = roleRef.current === "host";
      if (host && d.type === "hello") publish();
      else if (host && d.type === "move") {
        if (game.current.turn() !== "b" || game.current.isGameOver() ||
            endedRef.current || d.base !== game.current.fen() || !apply(d.from,d.to,d.promotion)) {
          c.send({type:"move-rejected",base:d.base} satisfies Wire);
          publish();
        }
      } else if (!host && d.type === "move-rejected") {
        if (directPending.current?.base === d.base) {
          clearDirectPending(); clearPremoves();
          setNotice(message("net.moveRejected"));
        }
      } else if (
        host &&
        d.type === "resign" &&
        !game.current.isGameOver() &&
        !endedRef.current
      ) {
        end(makeOutcome("resignation","w"));
        publish();
      } else if (host && (d.type==="offer-draw" || d.type==="accept-draw" || d.type==="decline-draw") && !endedRef.current && !game.current.isGameOver()) {
        if(d.type==="offer-draw" && !drawOfferRef.current){drawOfferRef.current="b";setDrawOffer("b");}
        else if(d.type!=="offer-draw" && drawOfferRef.current==="w"){if(d.type==="accept-draw")end(makeOutcome("agreement"));drawOfferRef.current=null;setDrawOffer(null);}
        publish();
      } else if (!host && d.type === "state") {
        try {
          if (
            !Array.isArray(d.clock) ||
            d.clock.length !== 2 ||
            !d.clock.every((t) => Number.isFinite(t) && t >= 0) ||
            !validCadence(d.minutes,d.increment??0)
          )
            return;
          const changed = game.current.fen() !== d.fen;
          if (changed) {
            const ng = restorePosition(d.pgn,d.fen);
            game.current = ng;
            clearDirectPending();
            start(ng.history().length > 0);
          }
          timeSet(d.clock);
          minutesRef.current = d.minutes;
          setMinutes(d.minutes);
          incrementRef.current=d.increment??0;setIncrement(incrementRef.current);
          const offer=d.drawOffer==="w"||d.drawOffer==="b"?d.drawOffer:null;
          drawOfferRef.current=offer;setDrawOffer(offer);
          end(decodeOutcome(d.outcome,d.ended));
          if (endedRef.current || game.current.isGameOver()) { clearDirectPending(); clearPremoves(); }
          if (changed) render();
        } catch {
          setOnlineStatus(message("net.syncFailed"));
        }
      }
    });
    c.on("close", () => {
      window.clearTimeout(timeout);
      if (conn.current !== c) return;
      clearDirectPending(); clearPremoves();
      connectedRef.current = false;
      setConnected(false);
      setOnlineStatus(message(roleRef.current === "host" && startedRef.current ? "net.friendDisconnectedClock" : "net.friendDisconnected"));
      if (conn.current === c) conn.current = null;
    });
    c.on("error", () => {
      window.clearTimeout(timeout);
      if (conn.current !== c) return;
      conn.current = null;
      c.close();
      setOnlineStatus(message("net.interrupted"));
      clearDirectPending(); clearPremoves();
      connectedRef.current = false;
      setConnected(false);
    });
  }
  function openPersistentRoom(asHost: boolean, endpoint: string) {
    const code = join.trim().toLowerCase();
    if (!asHost && !serverCode(code)) { setNotice(message("net.invalidServerCode")); return; }
    disconnect();
    const session = newRoom(endpoint,asHost,setupMinutes,code,setupMinutes?setupIncrement:0);
    remoteRef.current = session; pendingAction.current = session.pending; setServerSession(session);
    if (!writeRoom(session)) setNotice(message("net.storageUnavailable"));
    modeRef.current = "online"; setMode("online");
    roleRef.current = asHost ? "host":"guest"; setRole(roleRef.current);
    setFlip(!asHost); setRoom(session.code); setOnlineStatus(message("net.connectServer"));
    minutesRef.current = setupMinutes; setMinutes(setupMinutes);
    incrementRef.current=setupMinutes?setupIncrement:0;setIncrement(incrementRef.current);
    reset(setupMinutes,onlineGameId(session.code,session.color)); setHasGame(true); setScreen("game");
  }
  async function openRoom(asHost: boolean) {
    if (serverEndpoint === null) { setNotice(message("net.checkServer")); return; }
    if (modeRef.current==="online" && !(await archiveBeforeTransition())) return;
    if (asHost && serverEndpoint || !asHost && serverCode(join.trim().toLowerCase()) && serverEndpoint) {
      openPersistentRoom(asHost,serverEndpoint); return;
    }
    if (!asHost && serverCode(join.trim().toLowerCase())) { setNotice(message("net.serverUnavailable")); return; }
    const code = asHost
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 12)
      : join.trim().toLowerCase();
    if (!/^[a-z0-9-]{6,40}$/.test(code)) {
      setNotice(message("net.invalidCode"));
      return;
    }
    disconnect();
    modeRef.current = "online";
    setMode("online");
    roleRef.current = asHost ? "host" : "guest";
    setRole(roleRef.current);
    setFlip(!asHost);
    setRoom(code);
    setOnlineStatus(message("net.connectService"));
    minutesRef.current = setupMinutes;
    setMinutes(setupMinutes);
    incrementRef.current=setupMinutes?setupIncrement:0;setIncrement(incrementRef.current);
    reset(setupMinutes,onlineGameId(code,asHost?"w":"b"));
    setHasGame(true);
    setScreen("game");
    const p = asHost ? new Peer("square-chess-" + code) : new Peer();
    peer.current = p;
    p.on("open", () => {
      if (peer.current !== p) return;
      if (asHost) setOnlineStatus(message("net.waitFriend"));
      else setup(p.connect("square-chess-" + code, { reliable: true }));
    });
    if (asHost)
      p.on("connection", (c) => {
        if (peer.current === p) setup(c);
        else c.close();
      });
    p.on("error", (e) => {
      if (peer.current !== p) return;
      setOnlineStatus(message("net.error.peer",{type:e.type}));
      connectedRef.current = false;
      setConnected(false);
    });
  }
  const invite = () => {
    const url = new URL(location.href);
    url.search = "";
    url.searchParams.set("room", room);
    return url.href;
  };
  async function copy(t: string) {
    try {
      await navigator.clipboard.writeText(t);
      setNotice(message("net.copied"));
    } catch {
      setNotice(message("net.copyFailed"));
    }
  }
  useEffect(() => {
    const listener = (e: Event) => {
      e.preventDefault();
      setInstall(e);
    };
    window.addEventListener("beforeinstallprompt", listener);
    return () => window.removeEventListener("beforeinstallprompt", listener);
  }, []);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 3000);
    return () => clearTimeout(t);
  }, [notice]);
  const runningClock = !serverSession && clockRuns({mode, screen, role, started, over, minutes, botError});
  useEffect(() => {
    if (!runningClock) { clockAnchor.current=null; return; }
    clockAnchor.current=performance.now();
    const id=window.setInterval(()=>{
      if (settleClock() && modeRef.current==="online") publish();
    },200);
    return ()=>{window.clearInterval(id);clockAnchor.current=null;};
  },[runningClock]);
  useEffect(() => {
    if (screen !== "game" || mode !== "bot" || over || g.turn() !== "b") {
      setThinking(false);
      setBotError(false);
      return;
    }
    setThinking(true);
    setBotError(false);
    // An independent classic worker communicates with the unmodified GPL engine via UCI.
    // Terminate on undo, menu navigation, timeout or new game to discard stale results.
    let worker: Worker;
    try {
      worker = new Worker(new URL(base + "engine/stockfish-19-lite-single.js", document.baseURI));
    } catch {
      setThinking(false);
      setBotError(true);
      return;
    }
    botWorker.current = worker;
    const { options, go } = engineOptions(depth, minutes ? clockRef.current[1] * 1000 : undefined);
    const cmd = positionCommand(g.fen(), moves);
    let ready = false;
    let timer = 0;
    const cleanup = () => {
      window.clearTimeout(timer);
      worker.terminate();
      if (botWorker.current === worker) botWorker.current = null;
    };
    const fail = () => {
      if (botWorker.current !== worker) return;
      cleanup();
      setThinking(false);
      setBotError(true);
      setNotice(message("net.botUnavailable"));
    };
    timer = window.setTimeout(fail, 22000);
    worker.onmessage = (event) => {
      if (botWorker.current !== worker || endedRef.current) return;
      for (const raw of String(event.data).split("\n")) {
        const line = raw.trim();
        if (line === "uciok") {
          options.forEach(option => worker.postMessage(option));
          worker.postMessage("ucinewgame");
          worker.postMessage("isready");
        } else if (line === "readyok" && !ready) {
          ready = true;
          worker.postMessage(cmd);
          worker.postMessage(go);
        } else if (line.startsWith("bestmove ")) {
          const move = parseBestMove(line);
          if (!move || !apply(move.from, move.to, move.promotion)) {
            fail();
          } else {
            cleanup();
            setThinking(false);
          }
          return;
        }
      }
    };
    worker.onerror = fail;
    worker.onmessageerror = fail;
    worker.postMessage("uci");
    return cleanup;
  }, [rev, mode, depth, over, screen, botAttempt]);
  useEffect(() => {
    const head = premoveRef.current[0];
    if (!head || !premovesEnabled || !canPlay || mode === "local" || promo) return;
    if (endedRef.current || game.current.isGameOver() || game.current.turn() !== myColor) return;
    if (!legalPremove(game.current, myColor, head)) {
      clearPremoves();
      setNotice(message("net.illegalPremove"));
      return;
    }
    // Consume before dispatch. The real move follows the exact same clock,
    // history, Stockfish or server path as a manual move.
    updatePremoves(premoveRef.current.slice(1));
    if (!makeMove(head.from, head.to, head.promotion)) clearPremoves();
  }, [fen, canPlay, premoves.length, premovesEnabled, mode, myColor, promo]);
  useEffect(()=>{
    setEvaluation(null);setEvalFailed(false);
    if(!evalEnabled||!analysisAllowed||screen!=="game"||thinking||(mode==="bot"&&!over&&!viewing&&g.turn()==="b"))return;
    const analysisPosition=new Chess(shownFen);
    if(analysisPosition.isCheckmate()) {setEvaluation({mate:0,winner:analysisPosition.turn()==="w"?"b":"w"});return;}
    if(analysisPosition.isDraw()){setEvaluation({cp:0});return;}
    let worker:Worker;
    try{worker=new Worker(new URL(base+"engine/stockfish-19-lite-single.js",document.baseURI));}
    catch{setEvalFailed(true);return;}
    let latest:Evaluation|null=null,ready=false,closed=false;
    const cleanup=()=>{if(!closed){closed=true;worker.terminate();window.clearTimeout(timer);}};
    const fail=()=>{setEvalFailed(true);cleanup();};
    const timer=window.setTimeout(fail,12000);
    worker.onmessage=e=>{
      if(closed)return;
      for(const message of String(e.data).split("\n")){
        const line=message.trim();
        if(line==="uciok"){worker.postMessage("setoption name Hash value 16");worker.postMessage("setoption name UCI_LimitStrength value false");worker.postMessage("setoption name Skill Level value 20");worker.postMessage("isready");}
        else if(line==="readyok"&&!ready){ready=true;worker.postMessage(positionCommand(shownFen,shownMoves));worker.postMessage("go movetime 550");}
        else if(line.startsWith("bestmove")){if(latest)setEvaluation(latest);else setEvalFailed(true);cleanup();}
        else {const value=readEvaluation(line,analysisPosition.turn());if(value)latest=value;}
      }
    };
    worker.onerror=fail;worker.onmessageerror=fail;worker.postMessage("uci");
    return cleanup;
  },[evalEnabled,analysisAllowed,screen,shownFen,shownPly,thinking,mode,over,viewing]);
  function undo() {
    // Guard the live model as well as the disabled button—finished games must never mutate.
    if (!undoAllowed(game.current,endedRef.current,modeRef.current,viewing) || !settleClock()) return;
    clearPremoves();
    botWorker.current?.terminate();
    botWorker.current = null;
    setThinking(false);
    setBotError(false);
    setReviewPly(null);
    clearMarks(n => n + 1);
    const pop = () => {
      const n=game.current.history().length;
      game.current.undo();
      if (clockHistory.current.length===n) {const prior=clockHistory.current.pop();if(prior)timeSet(prior);}
      else clockHistory.current=[];
    };
    pop();
    if (mode === "bot" && game.current.turn() === "b") pop();
    if (!game.current.history().length) start(false);
    clockAnchor.current=startedRef.current?performance.now():null;
    drawOfferRef.current=null;setDrawOffer(null);
    render();
  }
  function handleDraw(action:"offer-draw"|"accept-draw"|"decline-draw") {
    if(over || endedRef.current) return;
    if(mode==="online") {
      if(action === "accept-draw") clearPremoves();
      if(serverSession){void sendRemote(action);return;}
      if(role==="guest"){conn.current?.send({type:action} satisfies Wire);return;}
      if(action==="offer-draw"&&!drawOfferRef.current){drawOfferRef.current="w";setDrawOffer("w");}
      else if(action!=="offer-draw"&&drawOfferRef.current==="b"){
        if(action==="accept-draw")end(makeOutcome("agreement"));
        drawOfferRef.current=null;setDrawOffer(null);
      }
      publish();
    } else if(mode==="local")setConfirmDraw(true);
  }
  function downloadPgn() {
    const url=URL.createObjectURL(new Blob([pgn+"\n"],{type:"application/x-chess-pgn;charset=utf-8"}));
    const link=document.createElement("a");link.href=url;link.download="square-chess-"+new Date().toISOString().slice(0,10)+".pgn";link.click();
    window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function resign() {
    setConfirmResign(false);
    if (over || endedRef.current || game.current.isGameOver()) return;
    clearPremoves();
    if (mode === "online" && serverSession) { void sendRemote("resign"); return; }
    if(!settleClock())return;
    if (mode === "online" && role === "guest") {
      conn.current?.send({ type: "resign" } satisfies Wire);
      return;
    }
    end(makeOutcome("resignation",
      g.turn() === "w" || mode === "online" || mode === "bot" ? "b" : "w"));

    publish();
  }
  const status =
    result ||
    (mode === "online" && !connected
          ? serverSession ? (remotePhase === "waiting" ? t("status.waitOpponent") : remotePhase === "error" ? t("status.roomUnavailable") : t("status.reconnecting")) : t("status.waitConnection")
          : botError
            ? t("status.botError")
          : thinking
            ? t("status.thinking")
            : t(g.turn() === "w" ? "status.whiteTurn" : "status.blackTurn") +
              (position.check ? t("status.check") : ""));
  const format = (n: number) =>
    minutes
      ? Math.floor(Math.ceil(n) / 60)
          .toString()
          .padStart(2, "0") +
        ":" +
        (Math.ceil(n) % 60).toString().padStart(2, "0")
      : "∞";
  function player(color: Color) {
    const white = color === "w",
      active = g.turn() === color && !over,
      captures = shownCaptures[color],
      advantage = Math.max(0,white ? shownMaterial:-shownMaterial);
    return (
      <div className={"player " + (active ? "active" : "")}>
        <div className={"avatar " + color}>
          <Piece color={color} type="k" />
        </div>
        <div className="player-info">
          <strong>
            {mode === "bot" && !white
              ? "Stockfish 19"
              : mode === "online"
                ? color === myColor
                  ? t("game.you")
                  : t("game.friend")
                : white
                  ? t("game.white")
                  : t("game.black")}
          </strong>
          {(mode==="online" || (mode==="bot"&&!white))&&<div className="player-side-label">{white?t("game.white"):t("game.black")}</div>}
          <div className="captured mobile-captures">
            {captures.map((p,i)=><Piece key={i} type={p} color={white?"b":"w"}/>)}
            {advantage>0&&<strong className="material-plus">+{advantage}</strong>}
            {!captures.length && !advantage && (mode==="online" || (mode==="bot"&&!white)) && <span>{white?t("game.white"):t("game.black")}</span>}
          </div>
        </div>
        <div className={"clock " + (active ? "ticking" : "")}>
          {format(clock[white ? 0 : 1])}
        </div>
      </div>
    );
  }
  return (
    <div
      className={"shell app-frame" + (screen === "home" ? " home-shell" : " interior-shell" + (screen === "game" ? " playing" : ""))}
      style={
        {
          ...spriteStyle(pieceSet),
          "--board-light": getBoard(theme).light,
          "--board-dark": getBoard(theme).dark,
          "--board-frame": getBoard(theme).frame,
        } as React.CSSProperties
      }
    >
      <header>
        <button
          className="brand"
          onClick={goHome}
          aria-label={t("nav.brand")}
        >
          <span className="logo">
            <i />
            <i />
            <i />
            <i />
          </span>
          <span>
            square<span className="brand-accent">chess</span>
          </span>
        </button>
        <nav className="header-nav" aria-label={t("nav.main")}>
          <button className={screen === "home" || screen === "setup" ? "nav-active" : ""} aria-current={screen === "home" || screen === "setup" ? "page" : undefined} onClick={goHome} aria-label={t("nav.home")}>
            <Icon name="home"/><span>{t("nav.home")}</span>
          </button>
          <button className={screen === "game" || screen === "library" ? "nav-active" : ""} aria-current={screen === "game" || screen === "library" ? "page" : undefined} onClick={openLibrary} aria-label={t("nav.game")} title={t("archive.title")}>
            <Icon name="game"/><span>{t("nav.game")}</span>{hasGame && screen !== "game" && !over && <i className="nav-resume-dot" aria-hidden="true"/>}
          </button>
          <button className={screen === "appearance" ? "nav-active" : ""} aria-current={screen === "appearance" ? "page" : undefined} onClick={openAppearance} aria-label={t("nav.settings")}>
            <Icon name="settings"/><span>{t("nav.settings")}</span>
          </button>
        </nav>
      </header>
      {screen === "home" && (
        <Home
          hasGame={hasGame}
          mode={mode}
          onChoose={chooseMode}
          onResume={() => setScreen("game")}
          onlineActive={connected}
          onlineRunning={mode === "online" && started && !over && !!minutes}
        />
      )}
      {screen === "library" && (
        <Suspense fallback={<main className="history-screen" role="status">{t("archive.loading")}</main>}>
          <HistoryPage current={hasGame?{id:gameIdRef.current,mode,over,outcome:resolveOutcome(game.current,ended),moveCount:moves.length,minutes,increment,depth}:null}
            revision={archiveRevision} onResume={()=>setScreen("game")} onNew={goHome}
            selectedId={librarySelected} onSelect={setLibrarySelected} showCoordinates={showCoordinates}/>
        </Suspense>
      )}
      {screen === "setup" && (
        <Setup
          mode={setupMode}
          minutes={setupMinutes}
          increment={setupIncrement} setIncrement={setSetupIncrement}
          depth={setupDepth}
          setMinutes={n=>{setSetupMinutes(n);if(!n)setSetupIncrement(0);}}
          setDepth={setSetupDepth}
          onStart={requestStart}
          join={join}
          setJoin={setJoin}
          onHost={() => openRoom(true)}
          onJoin={() => openRoom(false)}
          theme={theme}
          serverStatus={serverEndpoint === null ? "checking" : serverEndpoint ? "ready" : "direct"}
        />
      )}
      {screen === "appearance" && (
        <Appearance
          theme={theme}
          setTheme={setTheme}
          pieceSet={pieceSet}
          setPieceSet={setPieceSet}
          showHints={showHints}
          setShowHints={setShowHints}
          animate={animate}
          setAnimate={setAnimate}
          showCoordinates={showCoordinates} setShowCoordinates={setShowCoordinates}
          showLast={showLast} setShowLast={setShowLast}
          drawEnabled={drawEnabled} setDrawEnabled={v => {setDrawEnabled(v); if (!v) setDrawMode(false);}}
          autoQueen={autoQueen} setAutoQueen={setAutoQueen}
          premovesEnabled={premovesEnabled} setPremovesEnabled={v => {setPremovesEnabled(v); if (!v) clearPremoves();}}
          maxPremoves={maxPremoves} setMaxPremoves={v => {setMaxPremoves(v); updatePremoves(premoveRef.current.slice(0,v));}}
          onInstall={installApp}
        />
      )}
      {screen === "game" && (
        <main className="game-screen">
          <section className="game-area">
            <div className="game-titlebar">
              <h1>{mode === "bot" ? t("mode.computer") : mode === "local" ? t("mode.local") : t("mode.online")}</h1>
              <span>{minutes ? (increment ? minutes+" + "+increment : t("setup.minutes",{count:minutes})) : t("setup.unlimited")}{mode === "bot" ? " · " + t(`level.${levelAt(depth).id}`) : ""}</span>
            </div>
            {player(flip ? "w" : "b")}
            <div className="board-frame">
              <Board
                fen={shownFen}
                canPlay={canPlay && !promo && !premoves.length}
                premoveColor={canPremove ? myColor : undefined}
                premoves={premoves}
                flip={flip}
                last={shownLast}
                showHints={showHints}
                animate={animate && !viewing}
                showCoordinates={showCoordinates}
                highlightLast={showLast}
                drawEnabled={drawEnabled}
                drawMode={drawMode}
                ink={ink}
                clearToken={clearToken}
                onMove={onBoardMove}
              />
              {promo && (
                <div className="promotion">
                  <div>
                    <strong>{promo.premove ? t("game.promotionPremove") : t("game.promotion")}</strong>
                    <div className="choices">
                      {(["q", "r", "b", "n"] as PieceSymbol[]).map((p) => (
                        <button
                          key={p}
                          aria-label={t(`piece.promote.${p as Promotion}`)}
                          onClick={() => promo.premove
                            ? queuePremove(promo.from, promo.to, p as Promotion)
                            : makeMove(promo.from, promo.to, p)}
                        >
                          <Piece color={promo.premove ? myColor : g.turn()} type={p} />
                        </button>
                      ))}
                    </div>
                    <button className="subtle" onClick={() => setPromo(null)}>
                      {t("common.cancel")}
                    </button>
                  </div>
                </div>
              )}
              {over && !resultSeen && !viewing && !promo && (
                <section className="result-banner" aria-label={t("game.end")}>
                  <div>
                    <span className="result-label">{t("game.finished")}</span>
                    <h2>{resultParts.title}</h2>
                    <p>{resultParts.reason || t("game.finalResult")}</p>
                    <div className="result-actions">
                      <button className="primary" onClick={replay}>{mode==="online"?t("game.openRoom"):t("game.new")}</button>
                      <button onClick={() => setResultSeen(true)}>{t("game.viewBoard")}</button>
                    </div>
                  </div>
                </section>
              )}
            </div>
            {player(flip ? "b" : "w")}
            <div className="game-status-row">
              <div className="status" role="status">
                <span className={over ? "dot ended" : "dot"} />
                {viewing ? t("game.ply",{current:shownPly,total:moves.length}) : status}
              </div>
              {premoves.length > 0 && !viewing && <div className="premove-actions" aria-label={t("game.premoveQueue")}>
                <span className="premove-count" role="status" aria-label={t(`premove.count.${pluralKey(locale,premoves.length)}`,{count:premoves.length})} title={premoves.map((m,i) => (i+1)+". "+m.from+"–"+m.to+(m.promotion ? "="+m.promotion.toUpperCase() : "")).join("\n")}>
                  {premoves.length}/{maxPremoves} <span>premoves</span>
                </span>
                <button aria-label={t("game.removePremove")} title={t("game.removePremove")} onClick={() => {updatePremoves(premoveRef.current.slice(0,-1));setPromo(null);}}><Icon name="undo" size={17}/></button>
                <button aria-label={t("game.clearPremoves")} title={t("game.clearPremovesHint")} onClick={() => {clearPremoves();setPromo(null);}}><Icon name="clear" size={17}/></button>
              </div>}
              {viewing && <button className="live-button" onClick={() => navigateMove(moves.length)}>{t("game.live")}</button>}
            </div>
            <div className="board-tools" aria-label={t("game.boardTools")}>
              <div className="review-controls" aria-label={t("game.review")}>
                <button aria-label={t("game.first")} title={t("game.firstHint")} disabled={shownPly === 0} onClick={() => navigateMove(0)}><Icon name="first" size={17}/></button>
                <button aria-label={t("game.previous")} title={t("game.previousHint")} disabled={shownPly === 0} onClick={() => navigateMove(shownPly - 1)}><Icon name="previous" size={19}/></button>
                <button aria-label={t("game.next")} title={t("game.nextHint")} disabled={shownPly === moves.length} onClick={() => navigateMove(shownPly + 1)}><Icon name="next" size={19}/></button>
                <button aria-label={t("game.last")} title={t("game.lastHint")} disabled={shownPly === moves.length} onClick={() => navigateMove(moves.length)}><Icon name="last" size={17}/></button>
              </div>
              <div className="board-tool-actions">
                {drawEnabled && <>
                  <button className={drawMode ? "tool-active" : ""} aria-pressed={drawMode} aria-label={t("game.draw")} title={t("game.drawHint")} onClick={() => setDrawMode(!drawMode)}><span>{t("game.draw")}</span></button>
                  <button aria-label={t("game.clearMarks")} title={t("game.clearMarks")} onClick={() => clearMarks(n => n + 1)}><Icon name="clear" size={18}/></button>
                </>}
                <button aria-label={t("game.flip")} title={t("game.flip")} onClick={() => setFlip(!flip)}><Icon name="flip" size={18}/></button>
              </div>
            </div>
            {drawEnabled && drawMode && (
              <div className="ink-panel">
                <span>{t("game.drawHelp")}</span>
                <div className="ink-choices" aria-label={t("game.ink")}>
                  {(["gold", "blue", "red"] as InkColor[]).map(c => (
                    <button key={c} aria-label={{gold:t("ink.gold"), blue:t("ink.blue"), red:t("ink.red")}[c]} aria-pressed={ink === c}
                      onClick={() => setInk(c)} style={{"--ink": inkColors[c]} as React.CSSProperties} />
                  ))}
                </div>
              </div>
            )}
          </section>
          <aside ref={sidebarRef} className="game-sidebar" aria-label={t("game.sidebar")}>
            <div className="game-section-nav" role="group" aria-label={t("game.quickAccess")}>
              {([
                ...(over ? [["game-result",t("game.result")]] : []),
                ["game-history",t("game.moves")],["game-position",t("game.position")],
                ...(mode === "online" ? [["game-room",t("game.room")]] : []),
                ["game-actions",t("game.actions")],
              ] as [string,string][]).map(([id,label])=>(
                <button key={id} onClick={()=>{const section=document.getElementById(id);section?.focus({preventScroll:true});section?.scrollIntoView({block:"start",behavior:"instant"});}}>
                  <span>{label}</span>
                </button>
              ))}
            </div>
            {over && <section id="game-result" tabIndex={-1} className="panel result-card" aria-label={t("game.resultPanel")}>
              <span className="result-label">{t("game.finished")}</span>
              <h2>{resultParts.title}</h2>
              <p>{resultParts.reason || t("game.finalResult")}</p>
              <div className="result-actions">
                <button className="primary" onClick={replay}>{mode==="online"?t("game.newRoom"):t("game.replay")}</button>
                <button onClick={()=>setPgnPreview(true)} aria-label={t("game.exportFinished")}>{t("game.export")}</button>
              </div>
              <button className="subtle" disabled={!moves.length} onClick={()=>navigateMove(0)}>{t("game.reviewGame")}</button>
            </section>}
            {mode === "online" && (
              <section id="game-room" tabIndex={-1} className="panel online-card">
                <div className="panel-heading"><h2>{t("room.private")}</h2><span className="beta-tag">{serverSession ? t("room.server") : t("room.direct")}</span></div>
                <div className="online">
                  <p>{onlineStatus ? t(onlineStatus.key,onlineStatus.params) : t("room.invite")}</p>
                  {started && !over && minutes > 0 && <p className="network-note">{serverSession ? t("room.clockServer") : t("room.clockDirect")}</p>}
                  {role === "host" && room && !over && (serverSession ? remotePhase === "waiting" : !connected) && <>
                    <div className="room-code">{room}</div>
                    <button className="primary" onClick={() => copy(invite())}>{t("room.copyInvite")}</button>
                  </>}
                  {connected && (!serverSession || remotePhase==="active") && !over && <div className="draw-actions">
                    {drawOffer === myColor ? <span className="network-note">{t("room.drawSent")}</span>
                    : drawOffer ? <><span>{t("room.drawReceived")}</span><div className="confirm-actions">
                      <button disabled={!connected || remoteBusy} onClick={() => handleDraw("decline-draw")}>{t("common.decline")}</button>
                      <button disabled={!connected || remoteBusy} className="primary" onClick={() => handleDraw("accept-draw")}>{t("common.accept")}</button></div></>
                    : <button disabled={!connected || remoteBusy} className="subtle" onClick={() => handleDraw("offer-draw")}>{t("room.offerDraw")}</button>}
                  </div>}
                  {serverSession && remotePhase === "waiting" && role === "host" && <button disabled={remoteBusy} className="subtle" onClick={() => void sendRemote("cancel")}>{t("room.cancel")}</button>}
                  {role && (serverSession ? over || remotePhase === "error" : !started || over || !connected) && <button className="subtle" onClick={leaveRoom}>{t("room.leave")}</button>}
                  {serverSession && !over && remotePhase !== "error" && (onlineStatus?.key === "net.interruptedRetry" || onlineStatus?.key === "net.interrupted") && (
                    <button className="subtle" onClick={() => setConfirmForget(true)}>{t("room.forget")}</button>
                  )}
                </div>
              </section>
            )}
            <section id="game-history" tabIndex={-1} className="panel history" aria-label={t("game.historyLabel")}>
              <div className="panel-heading">
                <h2>{t("game.history")}</h2>
                <span>{t(`game.moveCount.${pluralKey(locale,moves.length)}`,{count:moves.length})}</span>
              </div>
              <div className="move-heading">
                <span>#</span>
                <span>{t("game.white")}</span>
                <span>{t("game.black")}</span>
              </div>
              <div className="move-list" ref={moveListRef}>
                {moves.length ? (
                  Array.from(
                    { length: Math.ceil(moves.length / 2) },
                    (_, i) => (
                      <div className="move-row" key={i}>
                        <span>{i + 1}.</span>
                        <button className={shownPly === i * 2 + 1 ? "move-current" : ""} aria-label={t("game.moveAria",{number:i*2+1,san:moves[i*2].san})} onClick={() => navigateMove(i * 2 + 1)}>{moves[i * 2].san}</button>
                        {moves[i * 2 + 1] ? <button className={shownPly === i * 2 + 2 ? "move-current" : ""} aria-label={t("game.moveAria",{number:i*2+2,san:moves[i*2+1].san})} onClick={() => navigateMove(i * 2 + 2)}>{moves[i * 2 + 1].san}</button> : <span>—</span>}
                      </div>
                    ),
                  )
                ) : (
                  <div className="empty">{t("game.emptyHistory")}</div>
                )}
              </div>
              <div className="tools">
                <button
                  disabled={!canUndo}
                  onClick={undo}
                  title={t("game.undoHint")}
                >
                  {t("common.cancel")}
                </button>
                <button onClick={() => setPgnPreview(true)} disabled={!moves.length && !over}>
                  PGN
                </button>
              </div>
            </section>
            <section id="game-position" tabIndex={-1} className="panel position-card" aria-label={t("game.positionInfo")}>
              <div className="panel-heading"><h2>{t("game.position")}</h2>{shownOpening&&<span>{shownOpening.code}</span>}</div>
              <div className="opening-name" title={shownOpening ? t(`opening.${shownOpening.code}` as MessageKey) : undefined}>{shownOpening ? t(`opening.${shownOpening.code}` as MessageKey) : (shownMoves.length?t("game.unknownOpening"):t("game.initialPosition"))}</div>
              <div className="material-rows" aria-label={t("game.material")}>
                {(["w","b"] as Color[]).map(color=>{
                  const advantage=Math.max(0,color==="w"?shownMaterial:-shownMaterial);
                  return <div className="material-row" key={color}>
                    <span>{color==="w"?t("game.white"):t("game.black")}</span>
                    <div className="captured">{shownCaptures[color].length?shownCaptures[color].map((p,i)=><Piece key={i} type={p} color={color==="w"?"b":"w"}/>):<span>—</span>}</div>
                    <strong className={advantage?"material-plus":"material-neutral"}>{advantage?("+"+advantage):"0"}</strong>
                  </div>;
                })}
              </div>
              {analysisAllowed && <div className="eval-panel">
                <button className="subtle eval-toggle" aria-pressed={evalEnabled} onClick={()=>setEvalEnabled(!evalEnabled)}>{evalEnabled?t("game.hideEval"):t("game.showEval")}</button>
                {evalEnabled&&<><div className="eval-caption"><span>{t("game.white")}</span><strong>{evaluation?evaluationLabel(evaluation):evalFailed?t("game.unavailable"):t("game.analyzing")}</strong><span>{t("game.black")}</span></div>
                  <div className="eval-meter" role="img" aria-label={evaluation?t("game.evalAria",{value:evaluationLabel(evaluation)}):t("game.evaluationPending")}><span style={{width:(evaluation?evaluationPercent(evaluation):50)+"%"}}/></div>
                </>}
              </div>}
            </section>
            <section id="game-actions" tabIndex={-1} className="panel game-actions-card" aria-label={t("game.actionsPanel")}>
              <div className="panel-heading"><h2>{t("game.actionsPanel")}</h2></div>
              {mode === "bot" && botError && !over && <button className="primary game-new" onClick={() => retryBot(n => n + 1)}>{t("game.retryBot")}</button>}
              {mode==="local"&&!over&&<button className="subtle game-new draw-local" onClick={()=>setConfirmDraw(true)}>{t("room.offerDraw")}</button>}
              {mode !== "online" && !over && <button className="primary game-new" onClick={() => chooseMode(mode)}>{t("game.new")}</button>}
              <button className="resign-action" disabled={over || (mode === "online" && (!connected || remoteBusy))} onClick={()=>setConfirmResign(true)}>
                {t("game.resign")}
              </button>
            </section>
          </aside>
        </main>
      )}
      {pgnPreview && <Dialog className="pgn-dialog" label={t("dialog.pgn")} onClose={()=>setPgnPreview(false)}><h2>{t("dialog.pgnNotation")}</h2><textarea aria-label={t("dialog.pgnNotation")} readOnly value={pgn} rows={10}/><div className="confirm-actions"><button onClick={()=>setPgnPreview(false)}>{t("common.close")}</button><button onClick={()=>copy(pgn)}>{t("common.copy")}</button><button className="primary" onClick={downloadPgn}>{t("common.downloadPgn")}</button></div></Dialog>}
      {confirmDraw && <Dialog label={t("dialog.draw")} onClose={()=>setConfirmDraw(false)}><h2>{t("dialog.drawQuestion")}</h2><p>{t("dialog.drawExplanation")}</p><div className="confirm-actions"><button onClick={()=>setConfirmDraw(false)}>{t("common.decline")}</button><button className="primary" onClick={()=>{setConfirmDraw(false);if(!endedRef.current&&!game.current.isGameOver()&&settleClock())end(makeOutcome("agreement"));}}>{t("common.accept")}</button></div></Dialog>}
      {confirmReplace && <Dialog label={t("dialog.replace")} onClose={()=>setConfirmReplace(false)}><h2>{t("dialog.replaceQuestion")}</h2><p>{t(mode === "bot" ? "dialog.replaceBot" : "dialog.replaceLocal")}</p><div className="confirm-actions"><button onClick={() => setConfirmReplace(false)}>{t("dialog.keep")}</button><button className="danger" onClick={beginGame}>{t("game.new")}</button></div></Dialog>}
      {confirmResign && <Dialog label={t("dialog.resign")} onClose={()=>setConfirmResign(false)}><h2>{t("dialog.resignQuestion")}</h2><p>{t("dialog.resignExplanation")}</p><div className="confirm-actions"><button onClick={() => setConfirmResign(false)}>{t("common.continue")}</button><button className="danger" onClick={resign}>{t("game.resign")}</button></div></Dialog>}
      {confirmForget && <Dialog label={t("dialog.forget")} onClose={()=>setConfirmForget(false)}><h2>{t("dialog.forgetQuestion")}</h2><p>{t("dialog.forgetExplanation")}</p><div className="confirm-actions"><button onClick={()=>setConfirmForget(false)}>{t("common.cancel")}</button><button className="danger" onClick={leaveRoom}>{t("common.forget")}</button></div></Dialog>}
      {notice && (
        <div className="toast" role="status">
          {t(notice.key,notice.params)}
        </div>
      )}
      {installHelp && (
        <Dialog label={t("settings.installTitle")} onClose={()=>setInstallHelp(false)}>
            <h2>{t("settings.installTitle")}</h2>
            <p>
              {t("dialog.iosInstall")}
            </p>
            <p>
              {t("dialog.androidInstall")}
            </p>
            <button className="primary" onClick={() => setInstallHelp(false)}>
              {t("common.ok")}
            </button>
        </Dialog>
      )}
    </div>
  );
}
const sprites = new Image();
sprites.onload = () => {
  document.documentElement.style.setProperty(
    "--pieces-image",
    `url("${new URL(base + "assets/chess-pieces.png", document.baseURI).href}")`,
  );
  document.documentElement.classList.add("sprites");
};
sprites.src = base + "assets/chess-pieces.png";
const atelier = new Image();
atelier.src = base + "assets/chess-pieces-atelier.png";
createRoot(document.getElementById("root")!).render(<I18nProvider><App /></I18nProvider>);
if (import.meta.env.PROD && "serviceWorker" in navigator)
  window.addEventListener("load", () =>
    navigator.serviceWorker.register(base + "sw.js").catch(console.error),
  );
