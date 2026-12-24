import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Chess,
  type Square,
  type Move,
  type Color,
  type PieceSymbol,
} from "chess.js";
import Peer, { type DataConnection } from "peerjs";
import "./style.css";
type Mode = "local" | "bot" | "online";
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
const names: Record<PieceSymbol, string> = {
  k: "Roi",
  q: "Dame",
  b: "Fou",
  n: "Cavalier",
  r: "Tour",
  p: "Pion",
};
const base = import.meta.env.BASE_URL;
const file = "abcdefgh";
const initial = () => {
  const g = new Chess();
  try {
    const p = localStorage.getItem("square-chess-pgn");
    if (p) g.loadPgn(p);
  } catch {}
  return g;
};
function Piece({ color, type }: { color: Color; type: PieceSymbol }) {
  return (
    <span
      className={"piece " + color}
      role="img"
      aria-label={names[type] + " " + (color === "w" ? "blanc" : "noir")}
      style={
        {
          "--symbol": `"${({ k: "♚", q: "♛", b: "♝", n: "♞", r: "♜", p: "♟" } as const)[type]}"`,
          "--sprite-x": `${["k", "q", "b", "n", "r", "p"].indexOf(type) * 20}%`,
          "--sprite-y": color === "w" ? "0%" : "100%",
        } as React.CSSProperties
      }
    />
  );
}
function App() {
  const game = useRef(initial()),
    [rev, refresh] = useState(0),
    [mode, setMode] = useState<Mode>("local"),
    [selected, setSelected] = useState<Square | null>(null),
    [flip, setFlip] = useState(false),
    [minutes, setMinutes] = useState(10),
    [clock, setClock] = useState<Time>([600, 600]),
    [started, setStarted] = useState(false),
    [ended, setEnded] = useState(""),
    [depth, setDepth] = useState(2),
    [thinking, setThinking] = useState(false),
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
    botWorker = useRef<Worker | null>(null),
    drag = useRef<Square | null>(null);
  const g = game.current;
  const moves = g.history({ verbose: true });
  const last = moves.at(-1);
  const over = g.isGameOver() || !!ended;
  const myColor = mode === "online" ? (role === "guest" ? "b" : "w") : "w";
  const canPlay =
    !over &&
    (mode === "local" ||
      (mode === "bot" && g.turn() === "w" && !thinking) ||
      (mode === "online" && connected && g.turn() === myColor));
  const legal =
    selected && canPlay ? g.moves({ square: selected, verbose: true }) : [];
  function render() {
    refresh((x) => x + 1);
    setSelected(null);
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
    game.current = new Chess();
    timeSet([next * 60, next * 60]);
    start(false);
    end("");
    render();
    publish();
  }
  function disconnect() {
    conn.current?.close();
    peer.current?.destroy();
    conn.current = null;
    peer.current = null;
    connectedRef.current = false;
    setConnected(false);
    roleRef.current = null;
    setRole(null);
    setRoom("");
    setOnlineStatus("");
  }
  function changeMode(m: Mode) {
    if (m === mode) return;
    disconnect();
    modeRef.current = m;
    setMode(m);
    setFlip(false);
    reset();
    setNotice("");
  }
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
    if (!canPlay) return;
    if (mode === "online" && role === "guest") {
      conn.current?.send({
        type: "move",
        from,
        to,
        promotion,
        base: g.fen(),
      } satisfies Wire);
      setSelected(null);
      setPromo(null);
      return;
    }
    apply(from, to, promotion);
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
    makeMove(from, to);
    return true;
  }
  function squareClick(s: Square) {
    if (!canPlay) return;
    if (selected && tryMove(selected, s)) return;
    const p = g.get(s);
    setSelected(p?.color === g.turn() ? (selected === s ? null : s) : null);
  }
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
          const ng = new Chess();
          if (d.pgn) ng.loadPgn(d.pgn);
          if (
            ng.fen() !== d.fen ||
            !Array.isArray(d.clock) ||
            d.clock.length !== 2 ||
            !d.clock.every((t) => Number.isFinite(t) && t >= 0)
          )
            return;
          const changed =
            game.current.fen() !== ng.fen() || game.current.pgn() !== ng.pgn();
          if (changed) game.current = ng;
          timeSet(d.clock);
          minutesRef.current = d.minutes;
          setMinutes(d.minutes);
          start(ng.history().length > 0);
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
    disconnect();
    const code = asHost
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 12)
      : join.trim().toLowerCase();
    if (!/^[a-z0-9-]{6,40}$/.test(code)) {
      setOnlineStatus("Code de salon invalide");
      return;
    }
    modeRef.current = "online";
    setMode("online");
    roleRef.current = asHost ? "host" : "guest";
    setRole(roleRef.current);
    setFlip(!asHost);
    setRoom(code);
    setOnlineStatus("Connexion au service…");
    reset();
    const p = asHost ? new Peer("square-chess-" + code) : new Peer();
    peer.current = p;
    p.on("open", () => {
      if (asHost) setOnlineStatus("En attente d’un ami");
      else setup(p.connect("square-chess-" + code, { reliable: true }));
    });
    if (asHost) p.on("connection", setup);
    p.on("error", (e) => {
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
    if (join && new URLSearchParams(location.search).has("room"))
      changeMode("online");
  }, []);
  useEffect(() => {
    if (
      !started ||
      over ||
      !minutes ||
      (mode === "online" && (!connected || role === "guest"))
    )
      return;
    let previous = performance.now();
    const id = setInterval(() => {
      const now = performance.now();
      if (game.current.isGameOver() || endedRef.current) return;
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
  }, [started, over, minutes, mode, role, connected, rev]);
  useEffect(() => {
    if (mode !== "bot" || over || g.turn() !== "b") return;
    setThinking(true);
    const worker = new Worker(new URL("./bot.worker.ts", import.meta.url), {
      type: "module",
    });
    botWorker.current = worker;
    worker.onmessage = (e) => {
      if (botWorker.current !== worker) return;
      setThinking(false);
      if (e.data && modeRef.current === "bot" && !endedRef.current)
        apply(e.data.from, e.data.to, e.data.promotion);
      worker.terminate();
      botWorker.current = null;
    };
    worker.onerror = () => {
      setThinking(false);
      setNotice("Moteur indisponible. Relancez la partie.");
      worker.terminate();
    };
    worker.postMessage({ fen: g.fen(), depth });
    return () => {
      worker.terminate();
      if (botWorker.current === worker) botWorker.current = null;
    };
  }, [rev, mode, depth, over]);
  function undo() {
    if (mode === "online" || !moves.length) return;
    botWorker.current?.terminate();
    setThinking(false);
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
    (g.isCheckmate()
      ? (g.turn() === "w" ? "Les Noirs" : "Les Blancs") +
        " gagnent — échec et mat"
      : g.isDraw()
        ? "Partie nulle"
        : mode === "online" && !connected
          ? "En attente de connexion"
          : thinking
            ? "L’ordinateur réfléchit…"
            : (g.turn() === "w" ? "Aux Blancs" : "Aux Noirs") +
              " de jouer" +
              (g.isCheck() ? " — Échec !" : ""));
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
              ? "Ordinateur"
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
    <div className="shell">
      <header>
        <div className="brand">
          <span className="logo">
            <i />
            <i />
            <i />
            <i />
          </span>
          <span>
            square<span className="brand-accent">chess</span>
          </span>
        </div>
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
      <main>
        <section className="game-area">
          <div className="topline">
            <div>
              <h1>Terrain de jeu</h1>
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
              title="Retourner l’échiquier"
              onClick={() => setFlip(!flip)}
            >
              ⇅
            </button>
          </div>
          {player(flip ? "w" : "b")}
          <div className="board-frame">
            <div className="board" aria-label="Échiquier">
              {Array.from({ length: 64 }, (_, i) => {
                const r = Math.floor(i / 8),
                  c = i % 8;
                const rank = flip ? r + 1 : 8 - r,
                  letter = file[flip ? 7 - c : c],
                  s = (letter + rank) as Square,
                  p = g.get(s);
                const hint = legal.some((m) => m.to === s);
                return (
                  <button
                    key={s}
                    aria-label={s + (p ? " " + names[p.type] : "")}
                    data-square={s}
                    className={
                      "square " +
                      ((r + c) % 2 ? "dark" : "light") +
                      (selected === s ? " selected" : "") +
                      (last && (last.from === s || last.to === s)
                        ? " last"
                        : "") +
                      (g.isCheck() && p?.type === "k" && p.color === g.turn()
                        ? " check"
                        : "")
                    }
                    onClick={() => squareClick(s)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (drag.current) tryMove(drag.current, s);
                      drag.current = null;
                    }}
                  >
                    {c === 0 && <span className="rank">{rank}</span>}
                    {r === 7 && <span className="file">{letter}</span>}
                    {p && (
                      <span
                        draggable={canPlay && p.color === g.turn()}
                        onDragStart={() => {
                          drag.current = s;
                          setSelected(s);
                        }}
                      >
                        <Piece color={p.color} type={p.type} />
                      </span>
                    )}
                    {hint && <span className={p ? "capture-hint" : "hint"} />}
                  </button>
                );
              })}
            </div>
            {promo && (
              <div className="promotion">
                <div>
                  <strong>Promouvoir le pion</strong>
                  <div className="choices">
                    {(["q", "r", "b", "n"] as PieceSymbol[]).map((p) => (
                      <button
                        key={p}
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
          <section className="panel">
            <h2>Nouvelle partie</h2>
            <div className="modes">
              <button
                className={mode === "local" ? "chosen" : ""}
                onClick={() => changeMode("local")}
              >
                <span>♙</span>Deux joueurs
              </button>
              <button
                className={mode === "bot" ? "chosen" : ""}
                onClick={() => changeMode("bot")}
              >
                <span>♞</span>Ordinateur
              </button>
              <button
                className={mode === "online" ? "chosen" : ""}
                onClick={() => changeMode("online")}
              >
                <span>◎</span>En ligne
              </button>
            </div>
            {mode === "bot" && (
              <label>
                Niveau
                <select
                  value={depth}
                  onChange={(e) => setDepth(+e.target.value)}
                >
                  <option value={0}>Découverte</option>
                  <option value={1}>Facile</option>
                  <option value={2}>Intermédiaire</option>
                  <option value={3}>Avancé</option>
                </select>
              </label>
            )}
            {mode === "online" ? (
              <div className="online">
                <p>
                  {onlineStatus || "Invitez un ami à jouer sur son appareil."}
                </p>
                <p className="network-note">
                  Mode bêta · connexion directe entre appareils.
                </p>
                {role === "host" && room ? (
                  <>
                    <div className="room-code">{room}</div>
                    <button className="primary" onClick={() => copy(invite())}>
                      Copier le lien d’invitation
                    </button>
                    <button className="subtle" onClick={disconnect}>
                      Quitter le salon
                    </button>
                  </>
                ) : (
                  <>
                    <button className="primary" onClick={() => openRoom(true)}>
                      Créer un salon privé
                    </button>
                    <div className="join">
                      <input
                        aria-label="Code du salon"
                        placeholder="Code du salon"
                        value={join}
                        onChange={(e) => setJoin(e.target.value)}
                      />
                      <button onClick={() => openRoom(false)}>Rejoindre</button>
                    </div>
                    {role && (
                      <button className="subtle" onClick={disconnect}>
                        Quitter
                      </button>
                    )}
                  </>
                )}
              </div>
            ) : (
              <>
                <label>
                  Cadence
                  <div className="times">
                    {[0, 3, 5, 10, 15].map((t) => (
                      <button
                        key={t}
                        className={minutes === t ? "chosen" : ""}
                        onClick={() => {
                          minutesRef.current = t;
                          setMinutes(t);
                          reset(t);
                        }}
                      >
                        {t === 0 ? "∞" : t + " min"}
                      </button>
                    ))}
                  </div>
                </label>
                <button className="primary" onClick={() => reset()}>
                  Lancer une nouvelle partie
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
                Array.from({ length: Math.ceil(moves.length / 2) }, (_, i) => (
                  <div className="move-row" key={i}>
                    <span>{i + 1}.</span>
                    <span>{moves[i * 2].san}</span>
                    <span>{moves[i * 2 + 1]?.san || "—"}</span>
                  </div>
                ))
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
createRoot(document.getElementById("root")!).render(<App />);
if (import.meta.env.PROD && "serviceWorker" in navigator)
  window.addEventListener("load", () =>
    navigator.serviceWorker.register(base + "sw.js").catch(console.error),
  );
