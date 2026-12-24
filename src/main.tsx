import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createRoot } from "react-dom/client";
import { Chess, type Square, type Color, type PieceSymbol } from "chess.js";
import Peer, { type DataConnection } from "peerjs";
import "./style.css";
import { Board } from "./Board";
import { Piece } from "./Piece";
import { inkColors, type InkColor } from "./annotations";
import { clockRuns, storedSession, type LocalSession } from "./session";
import { configuredEndpoint, readRoom, writeRoom, clearRoom, newRoom, roomRequest, RoomError, serverCode,
  type RoomSession, type RoomState, type RoomAction, type RoomMove } from "./online";
import { defaultLevel, levelAt, engineOptions, positionCommand, parseBestMove } from "./stockfish";
import { Home, Setup, Appearance, type Mode } from "./Menu";
import {
  boards,
  sets,
  getBoard,
  spriteStyle,
  savedPreference,
  type BoardTheme,
  type PieceSet,
} from "./themes";
type Screen = "home" | "setup" | "game" | "appearance";
const roomLink = new URLSearchParams(location.search).get("room") || "";
function setting(key: string, fallback = true) {
  try {
    return localStorage.getItem(key) === null
      ? fallback
      : localStorage.getItem(key) === "true";
  } catch {
    return fallback;
  }
}
type Time = [number, number];
type Wire =
  | { type: "hello" }
  | {
      type: "state";
      pgn: string;
      fen: string;
      clock: Time;
      minutes: number;
      ended: string;
    }
  | {
      type: "move";
      from: Square;
      to: Square;
      promotion?: PieceSymbol;
      base: string;
    }
  | { type: "resign" };
const base = import.meta.env.BASE_URL;
function App() {
  const [saved] = useState(storedSession);
  const [retainedRoom] = useState(readRoom);
  const [serverSession, setServerSession] = useState<RoomSession | null>(retainedRoom);
  const [serverEndpoint, setServerEndpoint] = useState<string | null>(null);
  const [remotePhase, setRemotePhase] = useState<"connecting"|"waiting"|"active"|"finished"|"error">("connecting");
  const [remoteBusy, setRemoteBusy] = useState(false);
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
    [screen, setScreen] = useState<Screen>(roomLink && !retainedRoom ? "setup" : "home"),
    [appearanceReturn, setAppearanceReturn] = useState<Screen>("home"),
    [setupMode, setSetupMode] = useState<Mode>(roomLink ? "online" : "bot"),
    [setupMinutes, setSetupMinutes] = useState(10),
    [setupDepth, setSetupDepth] = useState(defaultLevel),
    [hasGame, setHasGame] = useState(!!retainedRoom || !!saved),
    [theme, setTheme] = useState<BoardTheme>(() =>
      savedPreference("square-board-theme", boards, "royal"),
    ),
    [pieceSet, setPieceSet] = useState<PieceSet>(() =>
      savedPreference("square-piece-set", sets, "royal"),
    ),
    [showHints, setShowHints] = useState(() => setting("square-hints")),
    [animate, setAnimate] = useState(() => setting("square-animate")),
    [showCoordinates, setShowCoordinates] = useState(() => setting("square-coordinates")),
    [showLast, setShowLast] = useState(() => setting("square-last")),
    [drawEnabled, setDrawEnabled] = useState(() => setting("square-draw")),
    [autoQueen, setAutoQueen] = useState(() => setting("square-auto-queen", false)),
    [drawMode, setDrawMode] = useState(false),
    [ink, setInk] = useState<InkColor>("gold"),
    [clearToken, clearMarks] = useState(0),
    [reviewPly, setReviewPly] = useState<number | null>(null),
    [confirmResign, setConfirmResign] = useState(false),
    [confirmForget, setConfirmForget] = useState(false),
    [rev, refresh] = useState(0),
    [mode, setMode] = useState<Mode>(retainedRoom ? "online" : saved?.mode ?? "local"),
    [flip, setFlip] = useState(retainedRoom ? retainedRoom.color === "b" : saved?.flip ?? false),
    [minutes, setMinutes] = useState(retainedRoom?.minutes ?? saved?.minutes ?? 10),
    [clock, setClock] = useState<Time>(retainedRoom ? [retainedRoom.minutes*60,retainedRoom.minutes*60] : saved?.clock ?? [600, 600]),
    [started, setStarted] = useState(retainedRoom ? false : saved?.started ?? false),
    [ended, setEnded] = useState(retainedRoom ? "" : saved?.ended ?? ""),
    [depth, setDepth] = useState(saved?.depth ?? defaultLevel),
    [thinking, setThinking] = useState(false),
    [botError, setBotError] = useState(false),
    [botAttempt, retryBot] = useState(0),
    [promo, setPromo] = useState<{ from: Square; to: Square } | null>(null),
    [notice, setNotice] = useState(""),
    [onlineStatus, setOnlineStatus] = useState(retainedRoom ? "Reconnexion au salon…" : ""),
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
    endedRef = useRef(ended),
    connectedRef = useRef(connected),
    startedRef = useRef(started),
    botWorker = useRef<Worker | null>(null);
  const moveListRef = useRef<HTMLDivElement>(null);
  const g = game.current;
  // Chess history and the legal position are recomputed only when a move changes them.
  const position = useMemo(
    () => ({
      fen: game.current.fen(),
      pgn: game.current.pgn(),
      moves: game.current.history({ verbose: true }),
      gameOver: game.current.isGameOver(),
      checkmate: game.current.isCheckmate(),
      draw: game.current.isDraw(),
      check: game.current.isCheck(),
    }),
    [rev],
  );
  const { moves, fen } = position;
  const last = moves.at(-1);
  const viewing = reviewPly !== null && reviewPly < moves.length;
  const shownPly = viewing ? Math.min(reviewPly!, moves.length) : moves.length;
  const shownFen = viewing ? (shownPly === 0 ? moves[0]?.before ?? fen : moves[shownPly - 1].after) : fen;
  const shownLast = viewing ? moves[shownPly - 1] : last;
  const shownMoves = useMemo(() => moves.slice(0, shownPly), [moves, shownPly]);
  const navigateMove = useCallback((ply: number) => {
    const clamped = Math.max(0, Math.min(ply, moves.length));
    setReviewPly(clamped === moves.length ? null : clamped);
    setPromo(null);
  }, [moves.length]);
  useEffect(() => {
    if (screen !== "game") return;
    const keys = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement)?.tagName ?? "")) return;
      if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) {
        e.preventDefault();
        navigateMove(e.key === "Home" ? 0 : e.key === "End" ? moves.length : shownPly + (e.key === "ArrowLeft" ? -1 : 1));
      }
      if (e.key === "Escape") {
        setDrawMode(false); clearMarks(n => n + 1); setPromo(null); setConfirmResign(false); setConfirmForget(false);
      }
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [screen, shownPly, moves.length, navigateMove]);
  useEffect(() => {
    const list = moveListRef.current;
    if (!list) return;
    const selected = list.querySelector<HTMLElement>(".move-current");
    if (selected) {
      const row = selected.getBoundingClientRect(), viewport = list.getBoundingClientRect();
      if (row.bottom > viewport.bottom) list.scrollTop += row.bottom - viewport.bottom + 5;
      else if (row.top < viewport.top) list.scrollTop -= viewport.top - row.top + 5;
    } else if (shownPly === 0) list.scrollTop = 0;
  }, [shownPly, screen, moves.length]);
  const over = position.gameOver || !!ended;
  const myColor = mode === "online" ? (role === "guest" ? "b" : "w") : "w";
  const canPlay =
    screen === "game" &&
    !over && !viewing &&
    (mode === "local" ||
      (mode === "bot" && g.turn() === "w" && !thinking) ||
      (mode === "online" && connected && (!serverSession || (remotePhase === "active" && !remoteBusy)) && g.turn() === myColor));
  function render() {
    refresh((x) => x + 1);
    setPromo(null);
  }
  // Persist full local game metadata. Clock snapshots are written at most once per
  // displayed second and once on pagehide, never from an online guest or host.
  useEffect(() => {
    if (!hasGame || mode === "online") return;
    const save = () => {
      const session: LocalSession = { version: 1, mode, pgn: position.pgn,
        minutes, depth, flip, clock: clockRef.current, started: startedRef.current,
        ended: endedRef.current };
      try { localStorage.setItem("square-session-v1", JSON.stringify(session)); } catch {}
    };
    save();
    window.addEventListener("pagehide", save);
    return () => window.removeEventListener("pagehide", save);
  }, [hasGame, mode, rev, minutes, depth, flip, started, ended, Math.ceil(clock[0]), Math.ceil(clock[1])]);
  function timeSet(v: Time) {
    clockRef.current = v;
    setClock(v);
  }
  function end(v: string) {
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
      const updated = new Chess();
      if (data.pgn) updated.loadPgn(data.pgn);
      if (updated.fen() !== data.fen || updated.turn() !== data.turn) throw new Error("Position invalide");
      game.current = updated; render();
    }
    remoteSnapshot.current = { state:data, receivedAt:performance.now() };
    timeSet(data.clock);
    minutesRef.current = data.minutes; setMinutes(data.minutes);
    start(data.status === "active" || game.current.history().length > 0);
    end(data.ended);
    setDrawOffer(data.drawOffer);
    setRemotePhase(data.status);
    connectedRef.current = data.status === "active";
    setConnected(connectedRef.current);
    setOnlineStatus(data.status === "waiting" ? "En attente d’un ami" :
      data.status === "finished" ? "Partie terminée" : "Partie synchronisée");
    if (pendingAction.current) {
      pendingAction.current = null;
      if (!writeRoom({...session, pending:null, minutes:data.minutes}))
        setNotice("Impossible d’enregistrer le salon sur cet appareil.");
    }
    if (data.status === "finished") remoteStopped.current = true;
  }
  useEffect(() => {
    if (!serverSession || serverEndpoint === null) return;
    const session = serverSession;
    // A saved token may only be sent to the exact configured server.
    if (session.endpoint !== serverEndpoint) {
      setRemotePhase("error"); setOnlineStatus("Le serveur de ce salon n’est plus configuré.");
      return;
    }
    let disposed = false, polling = false, delay = 1000, timer = 0;
    const schedule = (ms: number) => { window.clearTimeout(timer); timer = window.setTimeout(poll,ms); };
    async function poll() {
      if (disposed || remoteRef.current !== session || remoteStopped.current || polling) return;
      if (remoteWriting.current) { schedule(300); return; }
      polling = true;
      try {
        const action = pendingAction.current || "sync";
        const data = await roomRequest(session,action,{minutes:session.minutes});
        if (disposed || remoteRef.current !== session) return;
        acceptRemote(session,data);
        delay = document.hidden ? 4000 : data.status === "waiting" ? 1500 : 900;
      } catch (e) {
        if (disposed || remoteRef.current !== session) return;
        connectedRef.current = false; setConnected(false);
        if (e instanceof RoomError && ["missing","access","full","taken","credentials","cadence"].includes(e.code)) {
          setRemotePhase("error"); setOnlineStatus(e.message); remoteStopped.current = true;
        } else {
          setOnlineStatus("Connexion interrompue · reconnexion automatique");
          delay = Math.min(8000,delay*2);
        }
      } finally {
        polling = false;
        if (!disposed && !remoteStopped.current && remoteRef.current === session) schedule(delay);
      }
    }
    const wake = () => { if (!document.hidden) { window.clearTimeout(timer); void poll(); } };
    remoteSyncNow.current = wake;
    window.addEventListener("online",wake);
    document.addEventListener("visibilitychange",wake);
    void poll();
    return () => { disposed = true; window.clearTimeout(timer); remoteSyncNow.current = ()=>{};
      window.removeEventListener("online",wake); document.removeEventListener("visibilitychange",wake); };
  }, [serverSession,serverEndpoint]);
  useEffect(() => {
    if (!serverSession) return;
    const timer = window.setInterval(() => {
      const snapshot = remoteSnapshot.current;
      if (!snapshot || snapshot.state.status !== "active" || !snapshot.state.minutes) return;
      const next = [...snapshot.state.clock] as Time;
      const i = snapshot.state.turn === "w" ? 0 : 1;
      next[i] = Math.max(0,next[i]-(performance.now()-snapshot.receivedAt)/1000);
      timeSet(next);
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
      setNotice(e instanceof RoomError ? e.message : "Connexion interrompue. Synchronisation en cours.");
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
        ended: endedRef.current,
      };
      conn.current.send(msg);
    }
  }
  function reset(next = minutesRef.current) {
    botWorker.current?.terminate();
    botWorker.current = null;
    setThinking(false);
    setBotError(false);
    setReviewPly(null);
    setDrawMode(false);
    clearMarks(n => n + 1);
    game.current = new Chess();
    timeSet([next * 60, next * 60]);
    start(false);
    end("");
    render();
    publish();
  }
  function disconnect() {
    remoteRef.current = null; remoteSnapshot.current = null; pendingAction.current = null;
    remoteWriting.current = false; remoteStopped.current = false;
    clearRoom(); setServerSession(null); setRemoteBusy(false); setDrawOffer(null); setRemotePhase("connecting");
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
    setOnlineStatus("");
  }
  function leaveRoom() {
    disconnect();
    setConfirmForget(false);
    const local = storedSession();
    if (local) {
      const restored = new Chess();
      if (local.pgn) restored.loadPgn(local.pgn);
      game.current = restored; modeRef.current = local.mode; setMode(local.mode);
      minutesRef.current = local.minutes; setMinutes(local.minutes); setDepth(local.depth);
      setFlip(local.flip); timeSet(local.clock); start(local.started); end(local.ended);
      setHasGame(true); render();
    } else setHasGame(false);
    goHome();
  }
  function chooseMode(m: Mode) {
    if (mode === "online" && hasGame && role && !over && ((serverSession && remotePhase !== "error") || connected || started)) {
      setNotice("Terminez ou quittez le salon avant de lancer une nouvelle partie.");
      setScreen("game");
      return;
    }
    setSetupMode(m);
    setScreen("setup");
  }
  function beginGame() {
    disconnect();
    modeRef.current = setupMode;
    setMode(setupMode);
    minutesRef.current = setupMinutes;
    setMinutes(setupMinutes);
    setDepth(setupDepth);
    setFlip(false);
    reset(setupMinutes);
    setHasGame(true);
    setScreen("game");
  }
  function openAppearance() {
    if (screen === "appearance") return;
    setAppearanceReturn(screen);
    setScreen("appearance");
  }
  function goHome() {
    setScreen("home");
    setPromo(null);
    setReviewPly(null);
    setDrawMode(false);
  }
  useEffect(() => {
    try {
      localStorage.setItem("square-board-theme", theme);
      localStorage.setItem("square-piece-set", pieceSet);
      localStorage.setItem("square-hints", String(showHints));
      localStorage.setItem("square-animate", String(animate));
      localStorage.setItem("square-coordinates", String(showCoordinates));
      localStorage.setItem("square-last", String(showLast));
      localStorage.setItem("square-draw", String(drawEnabled));
      localStorage.setItem("square-auto-queen", String(autoQueen));
    } catch {}
  }, [theme, pieceSet, showHints, animate, showCoordinates, showLast, drawEnabled, autoQueen]);
  function apply(from: Square, to: Square, promotion?: PieceSymbol) {
    try {
      const move = game.current.move({ from, to, promotion });
      if (!move) return false;
      start(true);
      render();
      publish();
      return true;
    } catch {
      return false;
    }
  }
  function makeMove(from: Square, to: Square, promotion?: PieceSymbol) {
    if (!canPlay) return false;
    if (mode === "online" && serverSession) {
      void sendRemote("move",{from,to,promotion});
      setPromo(null);
      return true;
    }
    if (mode === "online" && role === "guest") {
      conn.current?.send({
        type: "move",
        from,
        to,
        promotion,
        base: g.fen(),
      } satisfies Wire);
      setPromo(null);
      return true;
    }
    return apply(from, to, promotion);
  }
  function tryMove(from: Square, to: Square) {
    const candidates = g
      .moves({ square: from, verbose: true })
      .filter((m) => m.to === to);
    if (!canPlay || !candidates.length) return false;
    if (candidates.some((m) => m.promotion)) {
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
    setOnlineStatus("Connexion en cours…");
    const timeout = window.setTimeout(() => {
      if (conn.current !== c || c.open) return;
      conn.current = null;
      c.close();
      connectedRef.current = false;
      setConnected(false);
      setOnlineStatus("Connexion expirée. Réessayez ou changez de réseau.");
    }, 25000);
    c.on("open", () => {
      window.clearTimeout(timeout);
      if (conn.current !== c) {
        c.close();
        return;
      }
      connectedRef.current = true;
      setConnected(true);
      setOnlineStatus("Connecté à votre ami");
      if (roleRef.current === "host") publish();
      else c.send({ type: "hello" } satisfies Wire);
    });
    c.on("data", (raw) => {
      if (conn.current !== c) return;
      if (!raw || typeof raw !== "object" || !("type" in raw)) return;
      const d = raw as Wire;
      const host = roleRef.current === "host";
      if (host && d.type === "hello") publish();
      else if (
        host &&
        d.type === "move" &&
        game.current.turn() === "b" &&
        !game.current.isGameOver() &&
        !endedRef.current &&
        d.base === game.current.fen()
      ) {
        if (!apply(d.from, d.to, d.promotion)) publish();
      } else if (
        host &&
        d.type === "resign" &&
        !game.current.isGameOver() &&
        !endedRef.current
      ) {
        end("Les Blancs gagnent — abandon");
        publish();
      } else if (!host && d.type === "state") {
        try {
          if (
            !Array.isArray(d.clock) ||
            d.clock.length !== 2 ||
            !d.clock.every((t) => Number.isFinite(t) && t >= 0) ||
            ![0, 3, 5, 10, 15, 30].includes(d.minutes)
          )
            return;
          const changed = game.current.fen() !== d.fen;
          if (changed) {
            const ng = new Chess();
            if (d.pgn) ng.loadPgn(d.pgn);
            if (ng.fen() !== d.fen) return;
            game.current = ng;
            start(ng.history().length > 0);
          }
          timeSet(d.clock);
          minutesRef.current = d.minutes;
          setMinutes(d.minutes);
          end(d.ended || "");
          if (changed) render();
        } catch {
          setOnlineStatus("Synchronisation impossible");
        }
      }
    });
    c.on("close", () => {
      window.clearTimeout(timeout);
      if (conn.current !== c) return;
      connectedRef.current = false;
      setConnected(false);
      setOnlineStatus(roleRef.current === "host" && startedRef.current ? "Ami déconnecté · chronomètre actif" : "Ami déconnecté");
      if (conn.current === c) conn.current = null;
    });
    c.on("error", () => {
      window.clearTimeout(timeout);
      if (conn.current !== c) return;
      conn.current = null;
      c.close();
      setOnlineStatus("Connexion interrompue");
      connectedRef.current = false;
      setConnected(false);
    });
  }
  function openPersistentRoom(asHost: boolean, endpoint: string) {
    const code = join.trim().toLowerCase();
    if (!asHost && !serverCode(code)) { setNotice("Code de salon serveur invalide."); return; }
    disconnect();
    const session = newRoom(endpoint,asHost,setupMinutes,code);
    remoteRef.current = session; pendingAction.current = session.pending; setServerSession(session);
    if (!writeRoom(session)) setNotice("Stockage local indisponible : reprise après fermeture non garantie.");
    modeRef.current = "online"; setMode("online");
    roleRef.current = asHost ? "host":"guest"; setRole(roleRef.current);
    setFlip(!asHost); setRoom(session.code); setOnlineStatus("Connexion au serveur…");
    minutesRef.current = setupMinutes; setMinutes(setupMinutes);
    reset(setupMinutes); setHasGame(true); setScreen("game");
  }
  function openRoom(asHost: boolean) {
    if (serverEndpoint === null) { setNotice("Vérification du serveur en cours."); return; }
    if (asHost && serverEndpoint || !asHost && serverCode(join.trim().toLowerCase()) && serverEndpoint) {
      openPersistentRoom(asHost,serverEndpoint); return;
    }
    if (!asHost && serverCode(join.trim().toLowerCase())) { setNotice("Le serveur de ce salon n’est pas encore disponible."); return; }
    const code = asHost
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 12)
      : join.trim().toLowerCase();
    if (!/^[a-z0-9-]{6,40}$/.test(code)) {
      setNotice("Code de salon invalide");
      return;
    }
    disconnect();
    modeRef.current = "online";
    setMode("online");
    roleRef.current = asHost ? "host" : "guest";
    setRole(roleRef.current);
    setFlip(!asHost);
    setRoom(code);
    setOnlineStatus("Connexion au service…");
    minutesRef.current = setupMinutes;
    setMinutes(setupMinutes);
    reset(setupMinutes);
    setHasGame(true);
    setScreen("game");
    const p = asHost ? new Peer("square-chess-" + code) : new Peer();
    peer.current = p;
    p.on("open", () => {
      if (peer.current !== p) return;
      if (asHost) setOnlineStatus("En attente d’un ami");
      else setup(p.connect("square-chess-" + code, { reliable: true }));
    });
    if (asHost)
      p.on("connection", (c) => {
        if (peer.current === p) setup(c);
        else c.close();
      });
    p.on("error", (e) => {
      if (peer.current !== p) return;
      setOnlineStatus("Connexion impossible : " + e.type);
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
      setNotice("Copié !");
    } catch {
      setNotice("Copie indisponible — sélectionnez le code manuellement.");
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
    const t = setTimeout(() => setNotice(""), 3000);
    return () => clearTimeout(t);
  }, [notice]);
  const runningClock = !serverSession && clockRuns({mode, screen, role, started, over, minutes, botError});
  useEffect(() => {
    if (!runningClock) return;
    let previous = performance.now();
    const id = setInterval(() => {
      const now = performance.now();
      if (endedRef.current) return;
      const delta = (now - previous) / 1000;
      previous = now;
      const i = game.current.turn() === "w" ? 0 : 1;
      const next = [...clockRef.current] as Time;
      next[i] = Math.max(0, next[i] - delta);
      timeSet(next);
      if (next[i] <= 0) {
        end((i === 0 ? "Les Noirs" : "Les Blancs") + " gagnent — temps écoulé");
        publish();
      } else if (modeRef.current === "online") publish();
    }, 250);
    return () => clearInterval(id);
  }, [runningClock, rev]);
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
      setNotice("Stockfish indisponible. Réessayez.");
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
  function undo() {
    if (mode === "online" || !moves.length) return;
    botWorker.current?.terminate();
    botWorker.current = null;
    setThinking(false);
    setBotError(false);
    setReviewPly(null);
    clearMarks(n => n + 1);
    game.current.undo();
    if (mode === "bot" && game.current.turn() === "b") game.current.undo();
    end("");
    render();
  }
  function resign() {
    setConfirmResign(false);
    if (over) return;
    if (mode === "online" && serverSession) { void sendRemote("resign"); return; }
    if (mode === "online" && role === "guest") {
      conn.current?.send({ type: "resign" } satisfies Wire);
      return;
    }
    end(
      g.turn() === "w" || mode === "online" || mode === "bot"
        ? "Les Noirs gagnent — abandon"
        : "Les Blancs gagnent — abandon",
    );
    publish();
  }
  const status =
    ended ||
    (position.checkmate
      ? (g.turn() === "w" ? "Les Noirs" : "Les Blancs") +
        " gagnent — échec et mat"
      : position.draw
        ? "Partie nulle"
        : mode === "online" && !connected
          ? serverSession ? (remotePhase === "waiting" ? "En attente de l’adversaire" : remotePhase === "error" ? "Salon inaccessible" : "Reconnexion…") : "En attente de connexion"
          : botError
            ? "Stockfish indisponible — réessayez"
          : thinking
            ? "Stockfish réfléchit…"
            : (g.turn() === "w" ? "Aux Blancs" : "Aux Noirs") +
              " de jouer" +
              (position.check ? " — Échec !" : ""));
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
      captures = shownMoves
        .filter((m) => m.color === color && m.captured)
        .map((m) => m.captured!);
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
                  ? "Vous"
                  : "Votre ami"
                : white
                  ? "Blancs"
                  : "Noirs"}
          </strong>
          <div className="captured">
            {captures.length ? (
              captures.map((p, i) => (
                <Piece key={i} type={p} color={white ? "b" : "w"} />
              ))
            ) : (
              <span>{white ? "Blancs" : "Noirs"}</span>
            )}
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
      className={"shell" + (screen === "game" ? " playing" : "")}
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
          aria-label="Square Chess — Accueil"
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
        <nav className="header-nav" aria-label="Navigation principale">
          {hasGame && screen !== "game" && screen !== "home" && (
            <button onClick={() => setScreen("game")}>Partie</button>
          )}
          {screen !== "appearance" && (
            <button aria-label="Réglages" title="Réglages" onClick={openAppearance}>
              <span className="nav-gear" aria-hidden="true">⚙</span><span>Réglages</span>
            </button>
          )}
          {screen === "home" && (
            <button aria-label="Installer" title="Installer" onClick={async () => {
              if (install) { await install.prompt(); setInstall(null); }
              else setInstallHelp(true);
            }}>↓ <span>Installer</span></button>
          )}
        </nav>
      </header>
      {screen === "home" && (
        <Home
          hasGame={hasGame}
          mode={mode}
          onChoose={chooseMode}
          onResume={() => setScreen("game")}
          theme={theme}
          onlineActive={connected}
          onlineRunning={mode === "online" && started && !over && !!minutes}
        />
      )}
      {screen === "setup" && (
        <Setup
          mode={setupMode}
          minutes={setupMinutes}
          depth={setupDepth}
          setMinutes={setSetupMinutes}
          setDepth={setSetupDepth}
          onStart={beginGame}
          onBack={goHome}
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
          onBack={() =>
            setScreen(
              appearanceReturn === "appearance" ? "home" : appearanceReturn,
            )
          }
        />
      )}
      {screen === "game" && (
        <main className="game-screen">
          <section className="game-area">
            <div className="game-titlebar">
              <h1>{mode === "bot" ? "Contre l’ordinateur" : mode === "local" ? "Deux joueurs" : "Multijoueur"}</h1>
              <span>{minutes ? minutes + " min" : "Libre"}{mode === "bot" ? " · " + levelAt(depth).label : ""}</span>
            </div>
            {player(flip ? "w" : "b")}
            <div className="board-frame">
              <Board
                fen={shownFen}
                canPlay={canPlay && !promo}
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
                    <strong>Promouvoir le pion</strong>
                    <div className="choices">
                      {(["q", "r", "b", "n"] as PieceSymbol[]).map((p) => (
                        <button
                          key={p}
                          aria-label={
                            "Promouvoir en " +
                            (
                              {
                                q: "dame",
                                r: "tour",
                                b: "fou",
                                n: "cavalier",
                              } as Record<string, string>
                            )[p]
                          }
                          onClick={() => makeMove(promo.from, promo.to, p)}
                        >
                          <Piece color={g.turn()} type={p} />
                        </button>
                      ))}
                    </div>
                    <button className="subtle" onClick={() => setPromo(null)}>
                      Annuler
                    </button>
                  </div>
                </div>
              )}
            </div>
            {player(flip ? "b" : "w")}
            <div className="game-status-row">
              <div className="status" role="status">
                <span className={over ? "dot ended" : "dot"} />
                {viewing ? `Coup ${shownPly} / ${moves.length}` : status}
              </div>
              {viewing && <button className="live-button" onClick={() => navigateMove(moves.length)}>Revenir au direct</button>}
            </div>
            <div className="board-tools" aria-label="Outils de l’échiquier">
              <div className="review-controls" aria-label="Parcourir les coups">
                <button aria-label="Premier coup" title="Début (Home)" disabled={shownPly === 0} onClick={() => navigateMove(0)}>⏮</button>
                <button aria-label="Coup précédent" title="Précédent (←)" disabled={shownPly === 0} onClick={() => navigateMove(shownPly - 1)}>‹</button>
                <button aria-label="Coup suivant" title="Suivant (→)" disabled={shownPly === moves.length} onClick={() => navigateMove(shownPly + 1)}>›</button>
                <button aria-label="Dernier coup" title="Fin (End)" disabled={shownPly === moves.length} onClick={() => navigateMove(moves.length)}>⏭</button>
              </div>
              <div className="board-tool-actions">
                {drawEnabled && <>
                  <button className={drawMode ? "tool-active" : ""} aria-pressed={drawMode} aria-label="Tracer" title="Tracer des flèches et des cases" onClick={() => setDrawMode(!drawMode)}>↗ <span>Tracer</span></button>
                  <button aria-label="Effacer les annotations" title="Effacer les annotations" onClick={() => clearMarks(n => n + 1)}>⊗</button>
                </>}
                <button aria-label="Retourner l’échiquier" title="Retourner l’échiquier" onClick={() => setFlip(!flip)}>⇅</button>
              </div>
            </div>
            {drawEnabled && drawMode && (
              <div className="ink-panel">
                <span>Tracez ou touchez deux cases.</span>
                <div className="ink-choices" aria-label="Couleur du tracé">
                  {(["gold", "blue", "red"] as InkColor[]).map(c => (
                    <button key={c} aria-label={{gold:"Or", blue:"Bleu", red:"Rouge"}[c]} aria-pressed={ink === c}
                      onClick={() => setInk(c)} style={{"--ink": inkColors[c]} as React.CSSProperties} />
                  ))}
                </div>
              </div>
            )}
          </section>
          <aside className="game-sidebar">
            {mode === "online" && (
              <section className="panel online-card">
                <div className="panel-heading"><h2>Salon privé</h2><span className="beta-tag">{serverSession ? "Serveur" : "Direct · bêta"}</span></div>
                <div className="online">
                  <p>{onlineStatus || "Invitez un ami."}</p>
                  {started && !over && minutes > 0 && <p className="network-note">{serverSession ? "Le temps continue même si vous fermez l’application." : "Le temps continue dans les menus."}</p>}
                  {role === "host" && room && !over && (serverSession ? remotePhase === "waiting" : !connected) && <>
                    <div className="room-code">{room}</div>
                    <button className="primary" onClick={() => copy(invite())}>Copier le lien d’invitation</button>
                  </>}
                  {serverSession && remotePhase === "active" && !over && <div className="draw-actions">
                    {drawOffer === myColor ? <span className="network-note">Proposition de nulle envoyée.</span>
                    : drawOffer ? <><span>Votre ami propose la nulle.</span><div className="confirm-actions">
                      <button disabled={!connected || remoteBusy} onClick={() => void sendRemote("decline-draw")}>Refuser</button>
                      <button disabled={!connected || remoteBusy} className="primary" onClick={() => void sendRemote("accept-draw")}>Accepter</button></div></>
                    : <button disabled={!connected || remoteBusy} className="subtle" onClick={() => void sendRemote("offer-draw")}>Proposer la nulle</button>}
                  </div>}
                  {serverSession && remotePhase === "waiting" && role === "host" && <button disabled={remoteBusy} className="subtle" onClick={() => void sendRemote("cancel")}>Fermer le salon</button>}
                  {role && (serverSession ? over || remotePhase === "error" : !started || over || !connected) && <button className="subtle" onClick={leaveRoom}>Quitter le salon</button>}
                  {serverSession && !over && remotePhase !== "error" && onlineStatus.startsWith("Connexion interrompue") && (
                    <button className="subtle" onClick={() => setConfirmForget(true)}>Oublier le salon sur cet appareil</button>
                  )}
                </div>
              </section>
            )}
            <section className="panel history">
              <div className="panel-heading">
                <h2>Historique</h2>
                <span>{moves.length} coups</span>
              </div>
              <div className="move-heading">
                <span>#</span>
                <span>Blancs</span>
                <span>Noirs</span>
              </div>
              <div className="move-list" ref={moveListRef}>
                {moves.length ? (
                  Array.from(
                    { length: Math.ceil(moves.length / 2) },
                    (_, i) => (
                      <div className="move-row" key={i}>
                        <span>{i + 1}.</span>
                        <button className={shownPly === i * 2 + 1 ? "move-current" : ""} aria-label={`Coup ${i * 2 + 1} : ${moves[i * 2].san}`} onClick={() => navigateMove(i * 2 + 1)}>{moves[i * 2].san}</button>
                        {moves[i * 2 + 1] ? <button className={shownPly === i * 2 + 2 ? "move-current" : ""} aria-label={`Coup ${i * 2 + 2} : ${moves[i * 2 + 1].san}`} onClick={() => navigateMove(i * 2 + 2)}>{moves[i * 2 + 1].san}</button> : <span>—</span>}
                      </div>
                    ),
                  )
                ) : (
                  <div className="empty">Les coups apparaîtront ici.</div>
                )}
              </div>
              <div className="tools">
                <button
                  disabled={mode === "online" || !moves.length || viewing}
                  onClick={undo}
                  title="Annuler le dernier coup"
                >
                  ↶ Annuler
                </button>
                <button onClick={() => copy(g.pgn())} disabled={!moves.length}>
                  PGN
                </button>
                <button
                  disabled={over || (mode === "online" && (!connected || remoteBusy))}
                  onClick={() => setConfirmResign(true)}
                >
                  Abandonner
                </button>
              </div>
              {mode === "bot" && botError && !over && <button className="primary game-new" onClick={() => retryBot(n => n + 1)}>Réessayer Stockfish</button>}
              {mode !== "online" && <button className="primary game-new" onClick={() => chooseMode(mode)}>Nouvelle partie</button>}
            </section>
          </aside>
        </main>
      )}
      {screen !== "game" && <footer>
        Square Chess <span>•</span> Échecs classiques
      </footer>}
      {confirmResign && <div className="modal" onClick={() => setConfirmResign(false)}><div role="dialog" aria-modal="true" aria-label="Abandonner la partie" onClick={e => e.stopPropagation()}><h2>Abandonner la partie ?</h2><p>Ce choix met fin à la partie.</p><div className="confirm-actions"><button onClick={() => setConfirmResign(false)}>Continuer</button><button className="danger" onClick={resign}>Abandonner</button></div></div></div>}
      {confirmForget && <div className="modal" onClick={() => setConfirmForget(false)}><div role="dialog" aria-modal="true" aria-label="Oublier le salon" onClick={e=>e.stopPropagation()}><h2>Oublier le salon ?</h2><p>Vous perdrez l’accès à cette place sur cet appareil. Une partie déjà commencée continuera sur le serveur.</p><div className="confirm-actions"><button onClick={()=>setConfirmForget(false)}>Annuler</button><button className="danger" onClick={leaveRoom}>Oublier</button></div></div></div>}
      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
      {installHelp && (
        <div className="modal" onClick={() => setInstallHelp(false)}>
          <div onClick={(e) => e.stopPropagation()}>
            <h2>Installer Square Chess</h2>
            <p>
              Sur iPhone : ouvrez le jeu dans Safari, puis Partager → Sur
              l’écran d’accueil.
            </p>
            <p>
              Sur Android : utilisez le menu de Chrome → Installer l’application
              ou Ajouter à l’écran d’accueil.
            </p>
            <button className="primary" onClick={() => setInstallHelp(false)}>
              Compris
            </button>
          </div>
        </div>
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
createRoot(document.getElementById("root")!).render(<App />);
if (import.meta.env.PROD && "serviceWorker" in navigator)
  window.addEventListener("load", () =>
    navigator.serviceWorker.register(base + "sw.js").catch(console.error),
  );
