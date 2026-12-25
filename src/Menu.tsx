import { levels } from "./stockfish";
import { cadences, increments } from "./session";
import { useState, type CSSProperties } from "react";
import { Piece } from "./Piece";
import { Icon } from "./Icon";
import { version } from "../package.json";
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
            <span className="resume-arrow"><Icon name="arrow-right"/></span>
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
              <span className="mode-arrow" aria-hidden="true"><Icon name="arrow-right"/></span>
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
          <Icon name="arrow-left" size={16}/> Accueil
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
              Commencer la partie <Icon name="arrow-right" size={18}/>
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
function SettingToggle({label,checked,onChange}:{label:string;checked:boolean;onChange:(v:boolean)=>void}) {
  return <label className="setting-row"><span>{label}</span><input type="checkbox" checked={checked} onChange={e=>onChange(e.target.checked)}/></label>;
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
  onBack, returnLabel, onInstall,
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
  returnLabel: string;
  onInstall: () => void;
}) {
  const [tab, setTab] = useState<"appearance" | "game" | "app">("appearance");
  const tabId = "settings-" + tab;
  return (
    <main className={"appearance-screen" + (tab !== "appearance" ? " settings-game" : "")}>
      <section className="appearance-settings">
        <div className="settings-heading">
          <h1>Réglages</h1>
          <button className="settings-done" onClick={onBack} title={"Retour à " + returnLabel}>
            <Icon name="check" size={18}/> Terminé
          </button>
        </div>
        <div className="settings-tabs" role="group" aria-label="Catégories de réglages">
          <button aria-pressed={tab === "appearance"} aria-controls={tab === "appearance" ? tabId : undefined} onClick={() => setTab("appearance")}><Icon name="game" size={17}/> Apparence</button>
          <button aria-pressed={tab === "game"} aria-controls={tab === "game" ? tabId : undefined} onClick={() => setTab("game")}><Icon name="actions" size={17}/> Jeu</button>
          <button aria-pressed={tab === "app"} aria-controls={tab === "app" ? tabId : undefined} onClick={() => setTab("app")}><Icon name="monitor" size={17}/> Application</button>
        </div>
        <div id={tabId} className="settings-content">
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
        </> : tab === "game" ? <>
        <section className="settings-section" aria-label="Déplacements">
          <h2>Déplacements</h2>
          <div className="switch-group">
            <SettingToggle label="Afficher les cases légales" checked={showHints} onChange={setShowHints}/>
            <SettingToggle label="Promotion automatique en dame" checked={autoQueen} onChange={setAutoQueen}/>
          </div>
        </section>
        <section className="settings-section" aria-label="Premoves">
          <h2>Premoves</h2>
          <div className="switch-group">
            <SettingToggle label="Activer les premoves" checked={premovesEnabled} onChange={setPremovesEnabled}/>
            <label className={"setting-row" + (!premovesEnabled ? " setting-disabled" : "")}><span>Nombre maximal de premoves</span><select className="premove-select" value={maxPremoves} disabled={!premovesEnabled} onChange={e => setMaxPremoves(Number(e.target.value))}>
              {Array.from({length:10}, (_,i) => <option key={i+1} value={i+1}>{i+1}</option>)}
            </select></label>
          </div>
          <p className="setting-hint">Préprogrammez vos coups pendant le tour adverse. Échap ou × vide la file.</p>
        </section>
        <section className="settings-section" aria-label="Affichage et annotations">
          <h2>Affichage et annotations</h2>
          <div className="switch-group">
            <SettingToggle label="Animation des coups" checked={animate} onChange={setAnimate}/>
            <SettingToggle label="Coordonnées de l’échiquier" checked={showCoordinates} onChange={setShowCoordinates}/>
            <SettingToggle label="Surligner le dernier coup" checked={showLast} onChange={setShowLast}/>
            <SettingToggle label="Flèches et annotations" checked={drawEnabled} onChange={setDrawEnabled}/>
          </div>
          <p className="setting-hint">Clic droit sur ordinateur ou bouton Tracer sur mobile. Les annotations restent privées.</p>
        </section>
        </> : <>
          <section className="settings-section">
            <h2>Installation</h2>
            <div className="app-setting-card">
              <Icon name="download" size={23}/>
              <div><strong>Installer Square Chess</strong><p>Ajoutez le jeu à votre écran d’accueil ou à votre ordinateur.</p></div>
              <button className="primary" onClick={onInstall}>Installer</button>
            </div>
          </section>
          <section className="settings-section">
            <h2>Raccourcis</h2>
            <div className="app-info-card">
              <div><span>Parcourir les coups</span><kbd>←</kbd> <kbd>→</kbd></div>
              <div><span>Début / fin de partie</span><kbd>Home</kbd> <kbd>End</kbd></div>
              <div><span>Vider les premoves et sortir du tracé</span><kbd>Échap</kbd></div>
            </div>
          </section>
          <section className="settings-section">
            <h2>À propos</h2>
            <div className="app-info-card">
              <div><span>Version</span><strong>{version}</strong></div>
              <div><span>Les préférences sont enregistrées sur cet appareil.</span></div>
            </div>
          </section>
        </>}
        </div>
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
