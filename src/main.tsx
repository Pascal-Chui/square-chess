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
const initial = () => {
  const g = new Chess();
  try {
    const p = localStorage.getItem("square-chess-pgn");
    if (p) g.loadPgn(p);
  } catch {}
  return g;
};
function App() {
  const [initialGame] = useState(initial);
  const game = useRef(initialGame),
    [screen, setScreen] = useState<Screen>(roomLink ? "setup" : "home"),
    [appearanceReturn, setAppearanceReturn] = useState<Screen>("home"),
    [setupMode, setSetupMode] = useState<Mode>(roomLink ? "online" : "bot"),
    [setupMinutes, setSetupMinutes] = useState(10),
    [setupDepth, setSetupDepth] = useState(defaultLevel),
    [hasGame, setHasGame] = useState(initialGame.history().length > 0),
    [theme, setTheme] = useState<BoardTheme>(() =>
      savedPreference("square-board-theme", boards, "royal"),
    ),
    [pieceSet, setPieceSet] = useState<PieceSet>(() =>
      savedPreference("square-piece-set", sets, "royal"),
    ),
    [showHints, setShowHints] = useState(() => setting("square-hints")),
    [animate, setAnimate] = useState(() => setting("square-animate")),
    [rev, refresh] = useState(0),
    [mode, setMode] = useState<Mode>("local"),
    [flip, setFlip] = useState(false),
    [minutes, setMinutes] = useState(10),
    [clock, setClock] = useState<Time>([600, 600]),
    [started, setStarted] = useState(false),
    [ended, setEnded] = useState(""),
    [depth, setDepth] = useState(defaultLevel),
    [thinking, setThinking] = useState(false),
    [botError, setBotError] = useState(false),
    [botAttempt, retryBot] = useState(0),
    [promo, setPromo] = useState<{ from: Square; to: Square } | null>(null),
    [notice, setNotice] = useState(""),
    [onlineStatus, setOnlineStatus] = useState(""),
    [room, setRoom] = useState(""),
    [join, setJoin] = useState(
      new URLSearchParams(location.search).get("room") || "",
    ),
    [role, setRole] = useState<"host" | "guest" | null>(null),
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
  const g = game.current;
  // Chess history and the legal position are recomputed only when a move changes them.
  const position = useMemo(
    () => ({
      fen: game.current.fen(),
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
  const over = position.gameOver || !!ended;
  const myColor = mode === "online" ? (role === "guest" ? "b" : "w") : "w";
  const canPlay =
    screen === "game" &&
    !over &&
    (mode === "local" ||
      (mode === "bot" && g.turn() === "w" && !thinking) ||
      (mode === "online" && connected && g.turn() === myColor));
  function render() {
    refresh((x) => x + 1);
    setPromo(null);
    try {
      if (modeRef.current !== "online")
        localStorage.setItem("square-chess-pgn", game.current.pgn());
    } catch {}
  }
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
  function publish() {
    if (roleRef.current === "host" && conn.current?.open) {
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
    game.current = new Chess();
    timeSet([next * 60, next * 60]);
    start(false);
    end("");
    render();
    publish();
  }
  function disconnect() {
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
  function chooseMode(m: Mode) {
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
  }
  useEffect(() => {
    try {
      localStorage.setItem("square-board-theme", theme);
      localStorage.setItem("square-piece-set", pieceSet);
      localStorage.setItem("square-hints", String(showHints));
      localStorage.setItem("square-animate", String(animate));
    } catch {}
  }, [theme, pieceSet, showHints, animate]);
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
      setOnlineStatus("Ami déconnecté");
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
  function openRoom(asHost: boolean) {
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
  useEffect(() => {
    if (
      !started ||
      over ||
      (screen !== "game" && mode !== "online") ||
      !minutes ||
      (mode === "bot" && botError) ||
      (mode === "online" && (!connected || role === "guest"))
    )
      return;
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
  }, [started, over, minutes, mode, role, connected, rev, screen, botError]);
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
    game.current.undo();
    if (mode === "bot" && game.current.turn() === "b") game.current.undo();
    end("");
    render();
  }
  function resign() {
    if (over) return;
    if (mode === "online" && role === "guest") {
      conn.current?.send({ type: "resign" } satisfies Wire);
      return;
    }
    end(
      g.turn() === "w" || mode === "online"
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
          ? "En attente de connexion"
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
      captures = moves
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
              <span>{white ? "Pièces ivoire" : "Pièces onyx"}</span>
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
          <button
            className={screen === "home" ? "nav-active" : ""}
            onClick={goHome}
          >
            Accueil
          </button>
          {hasGame && (
            <button
              className={screen === "game" ? "nav-active" : ""}
              onClick={() => setScreen("game")}
            >
              Partie
            </button>
          )}
          <button
            className={screen === "appearance" ? "nav-active" : ""}
            onClick={openAppearance}
          >
            Apparence
          </button>
        </nav>
        <div className="header-actions">
          <button
            className="subtle"
            onClick={async () => {
              if (install) {
                await install.prompt();
                setInstall(null);
              } else setInstallHelp(true);
            }}
          >
            ↓ <span>Installer</span>
          </button>
        </div>
      </header>
      {screen === "home" && (
        <Home
          hasGame={hasGame}
          mode={mode}
          onChoose={chooseMode}
          onResume={() => setScreen("game")}
          theme={theme}
          onThemes={openAppearance}
          onlineActive={connected}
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
            <div className="topline">
              <div>
                <button className="back-link game-back" onClick={goHome}>
                  ← Accueil
                </button>
                <h1>
                  {mode === "bot"
                    ? "Contre l’ordinateur"
                    : mode === "local"
                      ? "Deux joueurs"
                      : "Multijoueur"}
                </h1>
                <span className="tiny">
                  {mode === "local"
                    ? "Partie locale"
                    : mode === "bot"
                      ? "Entraînement"
                      : "Salon privé"}
                </span>
              </div>
              <button
                className="iconbutton"
                aria-label="Retourner l’échiquier"
                title="Retourner l’échiquier"
                onClick={() => setFlip(!flip)}
              >
                ⇅
              </button>
            </div>
            {player(flip ? "w" : "b")}
            <div className="board-frame">
              <Board
                fen={fen}
                canPlay={canPlay && !promo}
                flip={flip}
                last={last}
                showHints={showHints}
                animate={animate}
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
            <div className="status">
              <span className={over ? "dot ended" : "dot"} />
              {status}
            </div>
          </section>
          <aside>
            <section className="panel game-controls">
              <div className="panel-heading">
                <h2>Partie</h2>
                <button
                  className="subtle small-button"
                  onClick={openAppearance}
                >
                  Apparence
                </button>
              </div>
              {mode === "online" ? (
                <div className="online">
                  <p>
                    {onlineStatus || "Invitez un ami à jouer sur son appareil."}
                  </p>
                  <p className="network-note">
                    Mode bêta · connexion directe entre appareils.
                  </p>
                  {role === "host" && room && (
                    <>
                      <div className="room-code">{room}</div>
                      <button
                        className="primary"
                        onClick={() => copy(invite())}
                      >
                        Copier le lien d’invitation
                      </button>
                    </>
                  )}
                  {role && (
                    <button
                      className="subtle"
                      onClick={() => {
                        disconnect();
                        setHasGame(false);
                        goHome();
                      }}
                    >
                      Quitter le salon
                    </button>
                  )}
                  {!role && (
                    <button
                      className="primary"
                      onClick={() => chooseMode("online")}
                    >
                      Ouvrir un salon
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <div className="game-detail">
                    <span>Cadence</span>
                    <strong>
                      {minutes ? minutes + " min" : "Sans limite"}
                    </strong>
                  </div>
                  {mode === "bot" && (
                    <div className="game-detail">
                      <span>Niveau</span>
                      <strong>
                        {levelAt(depth).label}
                      </strong>
                    </div>
                  )}
                  {mode === "bot" && botError && !over && (
                    <button className="primary" onClick={() => retryBot(n => n + 1)}>Réessayer Stockfish</button>
                  )}
                  <button className="primary" onClick={() => chooseMode(mode)}>
                    Nouvelle partie
                  </button>
                </>
              )}
            </section>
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
              <div className="move-list">
                {moves.length ? (
                  Array.from(
                    { length: Math.ceil(moves.length / 2) },
                    (_, i) => (
                      <div className="move-row" key={i}>
                        <span>{i + 1}.</span>
                        <span>{moves[i * 2].san}</span>
                        <span>{moves[i * 2 + 1]?.san || "—"}</span>
                      </div>
                    ),
                  )
                ) : (
                  <div className="empty">Les coups apparaîtront ici.</div>
                )}
              </div>
              <div className="tools">
                <button
                  disabled={mode === "online" || !moves.length}
                  onClick={undo}
                  title="Annuler le dernier coup"
                >
                  ↶ Annuler
                </button>
                <button onClick={() => copy(g.pgn())} disabled={!moves.length}>
                  PGN
                </button>
                <button
                  disabled={over || (mode === "online" && !connected)}
                  onClick={resign}
                >
                  Abandonner
                </button>
              </div>
            </section>
          </aside>
        </main>
      )}
      <footer>
        Square Chess <span>•</span> Échecs classiques
      </footer>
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
