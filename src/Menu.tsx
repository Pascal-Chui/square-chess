import { levels } from "./stockfish";
import { useI18n } from "./i18n/I18nProvider";
import { locales, pluralKey, type MessageKey, type Locale } from "./i18n/messages";
import { cadences, increments } from "./session";
import { useState, type CSSProperties } from "react";
import { Piece } from "./Piece";
import { version } from "../package.json";
import {
  boards,
  sets,
  getBoard,
  spriteStyle,
  type BoardTheme,
  type PieceSet,
} from "./themes";
import { Chess } from "chess.js";
export type Mode = "local" | "bot" | "online";
const options = [
  {
    mode: "bot",
    title: "mode.bot",
    subtitle: "mode.botSubtitle",
    type: "n",
    color: "b",
    tag: "",
  },
  {
    mode: "local",
    title: "mode.local",
    subtitle: "mode.localSubtitle",
    type: "k",
    color: "b",
    tag: "",
  },
  {
    mode: "online",
    title: "mode.online",
    subtitle: "mode.onlineSubtitle",
    type: "q",
    color: "w",
    tag: "mode.beta",
  },
] as const;
// A real opening position, not a hand-placed collection of pieces.
// Both previews always use the same validated, complete position.
const previewGame = new Chess();
for (const move of ["e4", "d5", "Nc3", "Nf6"]) previewGame.move(move);
const preview = previewGame.board().flat();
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
          data-preview-square={"abcdefgh"[i % 8] + (8 - Math.floor(i / 8))}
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
  onlineActive,
  onlineRunning,
}: {
  hasGame: boolean;
  mode: Mode;
  onChoose: (m: Mode) => void;
  onResume: () => void;
  onlineActive: boolean;
  onlineRunning: boolean;
}) {
  const {t} = useI18n();
  return (
    <main className="home-screen">
      <div className={"home-scene" + (hasGame ? " with-resume" : "")} aria-hidden="true">
        <picture>
          <source media="(max-width: 700px), (max-width: 1050px) and (orientation: portrait)" srcSet={import.meta.env.BASE_URL + "assets/home-scene-mobile.webp"} />
          <img src={import.meta.env.BASE_URL + "assets/home-scene.webp"} alt="" fetchPriority="high" decoding="async" />
        </picture>
      </div>
      <section className="home-options">
        <div className="home-heading">
          <h1>{t("home.heading")}</h1>
        </div>
        {hasGame && (
          <button className="resume-card" onClick={onResume}>
            <div>
              <strong>{t("home.resume")}</strong>
              <span>
                {mode === "bot"
                  ? t("mode.computer")
                  : mode === "online"
                    ? onlineActive
                      ? (onlineRunning ? t("home.roomActive") : t("home.roomConnected"))
                      : t("home.onlineRoom")
                    : t("home.localGame")}
              </span>
            </div>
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
                  {t(o.title)}
                </span>
                <span className="mode-subtitle">{t(o.subtitle)}{o.tag ? " · " + t(o.tag) : ""}</span>
              </span>
            </button>
          ))}
        </div>
      </section>
    </main>
  );
}
const modeTitles: Record<Mode, MessageKey> = {
  bot: "mode.bot",
  local: "mode.local",
  online: "mode.online",
};
function Increment({increment,setIncrement}:{increment:number;setIncrement:(n:number)=>void}) {
  const {locale,t} = useI18n();
  return <div className="increment-field"><label>{t("setup.increment")}</label>
    <div className="increment-choices" aria-label={t("setup.increment")}>
      {increments.map(n=><button key={n} aria-pressed={increment===n} aria-label={t(`setup.increment.${pluralKey(locale,n)}`,{count:n})} className={increment===n?"chosen":""} onClick={()=>setIncrement(n)}>+{n}s</button>)}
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
  join: string;
  setJoin: (s: string) => void;
  onHost: () => void;
  onJoin: () => void;
  theme: BoardTheme;
  serverStatus: "checking" | "ready" | "direct";
}) {
  const {t} = useI18n();
  return (
    <main className="setup-screen">
      <section className="setup-card panel">
        <div className="screen-heading setup-heading">
          <h1>{t(modeTitles[mode])}</h1>
        </div>
        <p className="setup-subtitle">
          {mode === "bot"
            ? t("setup.botHint")
            : mode === "local"
              ? t("setup.localHint")
              : t("setup.onlineHint")}
        </p>
        {mode === "bot" && (
          <div className="setup-field">
            <h2>{t("setup.engineLevel")}</h2>
            <div className="choice-grid engine-levels">
              {levels.map((n, i) => (
                <button
                  key={n.id}
                  className={depth === i ? "chosen" : ""}
                  aria-label={t(`level.${n.id}`)}
                  aria-pressed={depth === i}
                  onClick={() => setDepth(i)}
                >
                  <strong>{t(`level.${n.id}`)}</strong>
                  <span>{n.elo !== undefined ? t("level.elo",{elo:String(n.elo)}) : t(n.id === "discovery" ? "level.intro" : "level.unlimited")}</span>
                </button>
              ))}
            </div>
            <p className="engine-note">
              {t("setup.engineNote")}
              {" "}<a href={import.meta.env.BASE_URL + "engine/SOURCE.txt"} target="_blank" rel="noreferrer">{t("setup.license")}</a>
            </p>
          </div>
        )}
        {mode !== "online" ? (
          <>
            <div className="setup-field">
              <h2>{t("setup.timeControl")}</h2>
              <div className="cadence-grid">
                {cadences.map((n) => (
                  <button
                    key={n}
                    className={minutes === n ? "chosen" : ""}
                    aria-pressed={minutes === n}
                    onClick={() => setMinutes(n)}
                  >
                    <strong>{n === 0 ? "∞" : n}</strong>
                    <span>{n === 0 ? t("setup.unlimited") : "min"}</span>
                  </button>
                ))}
              </div>
              {minutes > 0 && <Increment increment={increment} setIncrement={setIncrement} />}
            </div>
            <button className="primary start-button" onClick={onStart}>
              {t("setup.start")}
            </button>
          </>
        ) : (
          <>
            <div className="setup-field">
              <h2>{t("setup.create")}</h2>
              <div className="cadence-grid">
                {cadences.map((n) => (
                  <button
                    key={n}
                    className={minutes === n ? "chosen" : ""}
                    aria-pressed={minutes === n}
                    onClick={() => setMinutes(n)}
                  >
                    <strong>{n === 0 ? "∞" : n}</strong>
                    <span>{n === 0 ? t("setup.unlimited") : "min"}</span>
                  </button>
                ))}
              </div>
              {minutes > 0 && <Increment increment={increment} setIncrement={setIncrement} />}
              <button className="primary start-button" onClick={onHost} disabled={serverStatus === "checking"}>
                {t("setup.privateRoom")}
              </button>
            </div>
            <div className="setup-field">
              <h2>{t("setup.joinFriend")}</h2>
              <form
                className="join"
                onSubmit={(e) => {
                  e.preventDefault();
                  onJoin();
                }}
              >
                <input
                  aria-label={t("setup.roomCode")}
                  placeholder={t("setup.roomCode")}
                  value={join}
                  onChange={(e) => setJoin(e.target.value)}
                />
                <button disabled={!join.trim() || serverStatus === "checking"}>{t("setup.join")}</button>
              </form>
              <p className="network-note">
                {serverStatus === "checking" ? t("setup.checking") : serverStatus === "ready" ? t("setup.persistent") : t("setup.direct")}
              </p>
            </div>
          </>
        )}
      </section>
      <section className="setup-preview" aria-label={t("setup.preview")}>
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
  onInstall,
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
  onInstall: () => void;
}) {
  const {t,locale,setLocale} = useI18n();
  const [tab, setTab] = useState<"appearance" | "game" | "app">("appearance");
  const tabId = "settings-" + tab;
  return (
    <main className={"appearance-screen" + (tab !== "appearance" ? " settings-game" : "")}>
      <section className="appearance-settings">
        <div className="screen-heading settings-heading">
          <h1>{t("nav.settings")}</h1>
        </div>
        <div className="settings-tabs" role="group" aria-label={t("settings.categories")}>
          <button aria-pressed={tab === "appearance"} aria-controls={tab === "appearance" ? tabId : undefined} onClick={() => setTab("appearance")}>{t("settings.appearance")}</button>
          <button aria-pressed={tab === "game"} aria-controls={tab === "game" ? tabId : undefined} onClick={() => setTab("game")}>{t("settings.game")}</button>
          <button aria-pressed={tab === "app"} aria-controls={tab === "app" ? tabId : undefined} onClick={() => setTab("app")}>{t("settings.app")}</button>
        </div>
        <div id={tabId} className="settings-content">
        {tab === "appearance" ? <>
        <h2>{t("settings.board")}</h2>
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
              <strong>{t(`theme.${b.id}`)}</strong>
            </button>
          ))}
        </div>
        <h2>{t("settings.pieces")}</h2>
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
              <strong>{t(`set.${s.id}`)}</strong>
            </button>
          ))}
        </div>
        </> : tab === "game" ? <>
        <section className="settings-section" aria-label={t("settings.moves")}>
          <h2>{t("settings.moves")}</h2>
          <div className="switch-group">
            <SettingToggle label={t("settings.hints")} checked={showHints} onChange={setShowHints}/>
            <SettingToggle label={t("settings.autoQueen")} checked={autoQueen} onChange={setAutoQueen}/>
          </div>
        </section>
        <section className="settings-section" aria-label={t("settings.premoves")}>
          <h2>{t("settings.premoves")}</h2>
          <div className="switch-group">
            <SettingToggle label={t("settings.enablePremoves")} checked={premovesEnabled} onChange={setPremovesEnabled}/>
            <label className={"setting-row" + (!premovesEnabled ? " setting-disabled" : "")}><span>{t("settings.maxPremoves")}</span><select className="premove-select" value={maxPremoves} disabled={!premovesEnabled} onChange={e => setMaxPremoves(Number(e.target.value))}>
              {Array.from({length:10}, (_,i) => <option key={i+1} value={i+1}>{i+1}</option>)}
            </select></label>
          </div>
          <p className="setting-hint">{t("settings.premoveHint")}</p>
        </section>
        <section className="settings-section" aria-label={t("settings.display")}>
          <h2>{t("settings.display")}</h2>
          <div className="switch-group">
            <SettingToggle label={t("settings.animate")} checked={animate} onChange={setAnimate}/>
            <SettingToggle label={t("settings.coordinates")} checked={showCoordinates} onChange={setShowCoordinates}/>
            <SettingToggle label={t("settings.lastMove")} checked={showLast} onChange={setShowLast}/>
            <SettingToggle label={t("settings.annotations")} checked={drawEnabled} onChange={setDrawEnabled}/>
          </div>
          <p className="setting-hint">{t("settings.annotationHint")}</p>
        </section>
        </> : <>
          <section className="settings-section">
            <h2>{t("settings.language")}</h2>
            <label className="setting-row"><span>{t("settings.language")}</span>
              <select className="premove-select" aria-label={t("settings.language")} value={locale} onChange={e=>setLocale(e.target.value as Locale)}>
                {Object.entries(locales).map(([id, meta])=><option key={id} value={id} lang={meta.lang}>{meta.label}</option>)}
              </select>
            </label>
          </section>
          <section className="settings-section">
            <h2>{t("settings.installation")}</h2>
            <div className="app-setting-card">
              <div><strong>{t("settings.installTitle")}</strong><p>{t("settings.installHint")}</p></div>
              <button className="primary" onClick={onInstall}>{t("settings.install")}</button>
            </div>
          </section>
          <section className="settings-section">
            <h2>{t("settings.shortcuts")}</h2>
            <div className="app-info-card">
              <div><span>{t("game.review")}</span><kbd>←</kbd> <kbd>→</kbd></div>
              <div><span>{t("settings.keyboardBoard")}</span><kbd>↑ ↓ ← →</kbd></div>
              <div><span>{t("settings.keyboardSelect")}</span><kbd>Enter</kbd></div>
              <div><span>{t("settings.firstLast")}</span><kbd>Home</kbd> <kbd>End</kbd></div>
              <div><span>{t("settings.clearAndDraw")}</span><kbd>{t("settings.escape")}</kbd></div>
            </div>
          </section>
          <section className="settings-section">
            <h2>{t("settings.about")}</h2>
            <div className="app-info-card">
              <div><span>{t("settings.version")}</span><strong>{version}</strong></div>
              <div><span>{t("settings.local")}</span></div>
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
          <span>{t("settings.preview")}</span>
          <span>{t(`theme.${getBoard(theme).id}`)}</span>
        </div>
      </section>}
    </main>
  );
}
