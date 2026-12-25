import { levels } from "./stockfish";
import { cadences, increments } from "./session";
import { useState, type CSSProperties } from "react";
import { Piece } from "./Piece";
import {
  boards,
  sets,
  getBoard,
  spriteStyle,
  type BoardTheme,
  type PieceSet,
} from "./themes";
import type { PieceSymbol, Color } from "chess.js";
export type Mode = "local" | "bot" | "online";
const options = [
  {
    mode: "bot",
    title: "Un joueur",
    subtitle: "Affrontez l’ordinateur",
    type: "n",
    color: "w",
    tag: "",
  },
  {
    mode: "local",
    title: "Deux joueurs",
    subtitle: "À deux, sur le même écran",
    type: "k",
    color: "b",
    tag: "",
  },
  {
    mode: "online",
    title: "Multijoueur",
    subtitle: "Invitez un ami à distance",
    type: "q",
    color: "w",
    tag: "Bêta",
  },
] as const;
const preview: Record<number, { type: PieceSymbol; color: Color }> = {
  0: { type: "r", color: "b" },
  1: { type: "n", color: "b" },
  2: { type: "b", color: "b" },
  3: { type: "q", color: "b" },
  4: { type: "k", color: "b" },
  5: { type: "b", color: "b" },
  7: { type: "r", color: "b" },
  8: { type: "p", color: "b" },
  9: { type: "p", color: "b" },
  10: { type: "p", color: "b" },
  13: { type: "p", color: "b" },
  14: { type: "p", color: "b" },
  15: { type: "p", color: "b" },
  21: { type: "n", color: "b" },
  27: { type: "p", color: "b" },
  36: { type: "p", color: "w" },
  42: { type: "n", color: "w" },
  48: { type: "p", color: "w" },
  49: { type: "p", color: "w" },
  50: { type: "p", color: "w" },
  53: { type: "p", color: "w" },
  54: { type: "p", color: "w" },
  55: { type: "p", color: "w" },
  56: { type: "r", color: "w" },
  58: { type: "b", color: "w" },
  59: { type: "q", color: "w" },
  60: { type: "k", color: "w" },
  61: { type: "b", color: "w" },
  62: { type: "n", color: "w" },
  63: { type: "r", color: "w" },
};
export function PreviewBoard({
  theme,
  compact = false,
}: {
  theme: BoardTheme;
  compact?: boolean;
}) {
  const b = getBoard(theme);
  return (
    <div
      className={"preview-board " + (compact ? "mini-board" : "")}
      style={
        {
          "--board-light": b.light,
          "--board-dark": b.dark,
          "--board-frame": b.frame,
        } as CSSProperties
      }
      aria-hidden="true"
    >
      {Array.from({ length: 64 }, (_, i) => (
        <span
          className={
            "preview-square " +
            ((Math.floor(i / 8) + (i % 8)) % 2 ? "dark" : "light")
          }
          key={i}
        >
          {preview[i] && (
            <Piece type={preview[i].type} color={preview[i].color} />
          )}
        </span>
      ))}
    </div>
  );
}
export function Home({
  hasGame,
  mode,
  onChoose,
  onResume,
  theme,
  onlineActive,
  onlineRunning,
}: {
  hasGame: boolean;
  mode: Mode;
  onChoose: (m: Mode) => void;
  onResume: () => void;
  theme: BoardTheme;
  onlineActive: boolean;
  onlineRunning: boolean;
}) {
  return (
    <main className="home-screen">
      <section className="home-options">
        <div className="home-heading">
          <h1>À vous de jouer.</h1>
          <p>Choisissez votre mode de jeu.</p>
        </div>
        {hasGame && (
          <button className="resume-card" onClick={onResume}>
            <div>
              <strong>Reprendre la partie</strong>
              <span>
                {mode === "bot"
                  ? "Contre l’ordinateur"
                  : mode === "online"
                    ? onlineActive
                      ? (onlineRunning ? "Salon connecté · temps actif" : "Salon connecté")
                      : "Salon en ligne"
                    : "Partie locale"}
              </span>
            </div>
            <span className="resume-arrow">→</span>
          </button>
        )}
        <div className="mode-list">
          {options.map((o) => (
            <button
              key={o.mode}
              className={"mode-card mode-" + o.mode}
              onClick={() => onChoose(o.mode)}
            >
              <span className="mode-art">
                <Piece color={o.color} type={o.type} />
              </span>
              <span className="mode-description">
                <span className="mode-title">
                  {o.title}
                  {o.tag && <small className="beta-tag">{o.tag}</small>}
                </span>
                <span className="mode-subtitle">{o.subtitle}</span>
              </span>
              <span className="mode-arrow" aria-hidden="true">
                →
              </span>
            </button>
          ))}
        </div>
      </section>
      <section className="home-preview">
        <div className="preview-plinth">
          <PreviewBoard theme={theme} />
        </div>
        <div className="preview-caption">
          <span>Aperçu d’une position</span>
          <span>{getBoard(theme).name}</span>
        </div>
      </section>
    </main>
  );
}
const modeTitles: Record<Mode, string> = {
  bot: "Un joueur",
  local: "Deux joueurs",
  online: "Multijoueur",
};
function Increment({increment,setIncrement}:{increment:number;setIncrement:(n:number)=>void}) {
  return <div className="increment-field"><label>Incrément par coup</label>
    <div className="increment-choices" aria-label="Incrément par coup">
      {increments.map(t=><button key={t} aria-pressed={increment===t} aria-label={t + " seconde" + (t===1?"":"s") + " par coup"} className={increment===t?"chosen":""} onClick={()=>setIncrement(t)}>+{t}s</button>)}
    </div>
  </div>;
}
export function Setup({
  mode,
  minutes,
  increment,
  setIncrement,
  depth,
  setMinutes,
  setDepth,
  onStart,
  onBack,
  join,
  setJoin,
  onHost,
  onJoin,
  theme,
  serverStatus,
}: {
  mode: Mode;
  minutes: number;
  increment: number;
  setIncrement: (n: number) => void;
  depth: number;
  setMinutes: (n: number) => void;
  setDepth: (n: number) => void;
  onStart: () => void;
  onBack: () => void;
  join: string;
  setJoin: (s: string) => void;
  onHost: () => void;
  onJoin: () => void;
  theme: BoardTheme;
  serverStatus: "checking" | "ready" | "direct";
}) {
  return (
    <main className="setup-screen">
      <section className="setup-card panel">
        <button className="back-link" onClick={onBack}>
          ← Accueil
        </button>
        <h1>{modeTitles[mode]}</h1>
        <p className="setup-subtitle">
          {mode === "bot"
            ? "Choisissez votre niveau et la cadence."
            : mode === "local"
              ? "Jouez à tour de rôle sur cet appareil."
              : "Créez ou rejoignez un salon privé."}
        </p>
        {mode === "bot" && (
          <div className="setup-field">
            <h2>Niveau de l’ordinateur</h2>
            <div className="choice-grid engine-levels">
              {levels.map((n, i) => (
                <button
                  key={n.label}
                  className={depth === i ? "chosen" : ""}
                  aria-label={n.label}
                  aria-pressed={depth === i}
                  onClick={() => setDepth(i)}
                >
                  <strong>{n.label}</strong>
                  <span>{n.detail}</span>
                </button>
              ))}
            </div>
            <p className="engine-note">
              Stockfish 19 Lite · Elo indicatifs, force réelle variable selon l’appareil.
              {" "}<a href={import.meta.env.BASE_URL + "engine/SOURCE.txt"} target="_blank" rel="noreferrer">Licence et sources</a>
            </p>
          </div>
        )}
        {mode !== "online" ? (
          <>
            <div className="setup-field">
              <h2>Cadence</h2>
              <div className="cadence-grid">
                {cadences.map((t) => (
                  <button
                    key={t}
                    className={minutes === t ? "chosen" : ""}
                    aria-pressed={minutes === t}
                    onClick={() => setMinutes(t)}
                  >
                    <strong>{t === 0 ? "∞" : t}</strong>
                    <span>{t === 0 ? "Libre" : "min"}</span>
                  </button>
                ))}
              </div>
              {minutes > 0 && <Increment increment={increment} setIncrement={setIncrement} />}
            </div>
            <button className="primary start-button" onClick={onStart}>
              Commencer la partie <span>→</span>
            </button>
          </>
        ) : (
          <>
            <div className="setup-field">
              <h2>Créer une partie</h2>
              <div className="cadence-grid">
                {cadences.map((t) => (
                  <button
                    key={t}
                    className={minutes === t ? "chosen" : ""}
                    aria-pressed={minutes === t}
                    onClick={() => setMinutes(t)}
                  >
                    <strong>{t === 0 ? "∞" : t}</strong>
                    <span>{t === 0 ? "Libre" : "min"}</span>
                  </button>
                ))}
              </div>
              {minutes > 0 && <Increment increment={increment} setIncrement={setIncrement} />}
              <button className="primary start-button" onClick={onHost} disabled={serverStatus === "checking"}>
                Créer un salon privé
              </button>
            </div>
            <div className="setup-field">
              <h2>Rejoindre un ami</h2>
              <form
                className="join"
                onSubmit={(e) => {
                  e.preventDefault();
                  onJoin();
                }}
              >
                <input
                  aria-label="Code du salon"
                  placeholder="Code du salon"
                  value={join}
                  onChange={(e) => setJoin(e.target.value)}
                />
                <button disabled={!join.trim() || serverStatus === "checking"}>Rejoindre</button>
              </form>
              <p className="network-note">
                {serverStatus === "checking" ? "Vérification du service…" : serverStatus === "ready" ? "Salon persistant · reprise automatique sur cet appareil." : "Connexion directe (bêta) · le serveur permanent n’est pas encore activé."}
              </p>
            </div>
          </>
        )}
      </section>
      <section className="setup-preview">
        <PreviewBoard theme={theme} />
      </section>
    </main>
  );
}
export function Appearance({
  theme,
  setTheme,
  pieceSet,
  setPieceSet,
  showHints,
  setShowHints,
  animate,
  setAnimate,
  showCoordinates, setShowCoordinates, showLast, setShowLast, drawEnabled, setDrawEnabled, autoQueen, setAutoQueen,
  premovesEnabled, setPremovesEnabled, maxPremoves, setMaxPremoves,
  onBack,
}: {
  theme: BoardTheme;
  setTheme: (t: BoardTheme) => void;
  pieceSet: PieceSet;
  setPieceSet: (t: PieceSet) => void;
  showHints: boolean;
  setShowHints: (v: boolean) => void;
  animate: boolean;
  setAnimate: (v: boolean) => void;
  showCoordinates: boolean; setShowCoordinates: (v: boolean) => void;
  showLast: boolean; setShowLast: (v: boolean) => void;
  drawEnabled: boolean; setDrawEnabled: (v: boolean) => void;
  autoQueen: boolean; setAutoQueen: (v: boolean) => void;
  premovesEnabled: boolean; setPremovesEnabled: (v: boolean) => void;
  maxPremoves: number; setMaxPremoves: (v: number) => void;
  onBack: () => void;
}) {
  const [tab, setTab] = useState<"appearance" | "game">("appearance");
  return (
    <main className={"appearance-screen" + (tab === "game" ? " settings-game" : "")}>
      <section className="appearance-settings">
        <button className="back-link" onClick={onBack}>
          ← Retour
        </button>
        <h1>Réglages</h1>
        <div className="settings-tabs" aria-label="Catégories de réglages">
          <button aria-pressed={tab === "appearance"} onClick={() => setTab("appearance")}>Apparence</button>
          <button aria-pressed={tab === "game"} onClick={() => setTab("game")}>Jeu</button>
        </div>
        {tab === "appearance" ? <>
        <h2>Échiquier</h2>
        <div className="theme-grid">
          {boards.map((b) => (
            <button
              className={"theme-option " + (theme === b.id ? "chosen" : "")}
              key={b.id}
              aria-pressed={theme === b.id}
              onClick={() => setTheme(b.id)}
            >
              <span
                className="swatch"
                style={
                  {
                    "--swatch-light": b.light,
                    "--swatch-dark": b.dark,
                  } as CSSProperties
                }
              />
              <strong>{b.name}</strong>
            </button>
          ))}
        </div>
        <h2>Pièces</h2>
        <div className="set-grid">
          {sets.map((s) => (
            <button
              className={"set-option " + (pieceSet === s.id ? "chosen" : "")}
              key={s.id}
              aria-pressed={pieceSet === s.id}
              onClick={() => setPieceSet(s.id)}
              style={spriteStyle(s.id) as CSSProperties}
            >
              <span className="set-preview">
                <Piece color="w" type="n" />
                <Piece color="b" type="k" />
              </span>
              <strong>{s.name}</strong>
            </button>
          ))}
        </div>
        </> : <>
        <h2>Déplacements</h2>
        <div className="switch-group">
          <label>
            <span>Afficher les cases légales</span>
            <input
              type="checkbox"
              checked={showHints}
              onChange={(e) => setShowHints(e.target.checked)}
            />
          </label>
          <label>
            <span>Animation des coups</span>
            <input
              type="checkbox"
              checked={animate}
              onChange={(e) => setAnimate(e.target.checked)}
            />
          </label>
          <label><span>Coordonnées de l’échiquier</span><input type="checkbox" checked={showCoordinates} onChange={e => setShowCoordinates(e.target.checked)} /></label>
          <label><span>Surligner le dernier coup</span><input type="checkbox" checked={showLast} onChange={e => setShowLast(e.target.checked)} /></label>
          <label><span>Flèches et annotations</span><input type="checkbox" checked={drawEnabled} onChange={e => setDrawEnabled(e.target.checked)} /></label>
          <label><span>Promotion automatique en dame</span><input type="checkbox" checked={autoQueen} onChange={e => setAutoQueen(e.target.checked)} /></label>
          <label><span>Activer les premoves</span><input type="checkbox" checked={premovesEnabled} onChange={e => setPremovesEnabled(e.target.checked)} /></label>
          <label><span>Nombre maximal de premoves</span><select className="premove-select" value={maxPremoves} disabled={!premovesEnabled} onChange={e => setMaxPremoves(Number(e.target.value))}>
            {Array.from({length:10}, (_,i) => <option key={i+1} value={i+1}>{i+1}</option>)}
          </select></label>
        </div>
        <p className="engine-note">Prévoyez vos coups pendant le tour adverse. Seuls les coups légaux seront joués, dans l’ordre. Échap ou × vide la file.</p>
        <p className="engine-note">Sur ordinateur : clic droit pour marquer une case, clic droit et glissement pour tracer. Sur mobile : utilisez Tracer sous l’échiquier. Les marques sont privées.</p>
        </>}
        <button className="primary start-button" onClick={onBack}>
          Terminé
        </button>
      </section>
      {tab === "appearance" && <section className="appearance-preview">
        <div className="preview-plinth">
          <PreviewBoard theme={theme} />
        </div>
        <div className="preview-caption">
          <span>Aperçu</span>
          <span>{getBoard(theme).name}</span>
        </div>
      </section>}
    </main>
  );
}
