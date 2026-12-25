import {
  memo,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Chess, type Square, type PieceSymbol, type Color } from "chess.js";
import { Piece } from "./Piece";
import { pieceLabel } from "./i18n/messages";
import { useI18n } from "./i18n/I18nProvider";
import { arrowGeometry, inkColors, point, toggleMark, type Mark, type InkColor } from "./annotations";
import { canPlan, projectPremoves, type Premove } from "./premoves";
const files = "abcdefgh";

export function squareAt(
  x: number,
  y: number,
  rect: { left: number; top: number; width: number; height: number },
  flip: boolean,
): Square | null {
  const c = Math.floor((x - rect.left) / (rect.width / 8));
  const r = Math.floor((y - rect.top) / (rect.height / 8));
  if (c < 0 || c > 7 || r < 0 || r > 7) return null;
  return (files[flip ? 7 - c : c] + (flip ? r + 1 : 8 - r)) as Square;
}
type Gesture = {
  pointer: number;
  origin: Square;
  x: number;
  y: number;
  drag: boolean;
  threshold: number;
  canDrag: boolean;
  annotation: boolean;
  right: boolean;
};
type Props = {
  fen: string;
  canPlay: boolean;
  premoveColor?: Color;
  premoves: readonly Premove[];
  flip: boolean;
  last?: { from: Square; to: Square };
  showHints: boolean;
  animate: boolean;
  showCoordinates: boolean;
  highlightLast: boolean;
  drawEnabled: boolean;
  drawMode: boolean;
  ink: InkColor;
  clearToken: number;
  onMove: (from: Square, to: Square) => boolean;
};
export const Board = memo(function Board({
  fen,
  canPlay,
  premoveColor, premoves,
  flip,
  last,
  showHints,
  animate,
  showCoordinates, highlightLast, drawEnabled, drawMode, ink, clearToken,
  onMove,
}: Props) {
  const {t,locale} = useI18n();
  const chess = useMemo(() => new Chess(fen), [fen]);
  const inCheck = chess.isCheck();
  const projection = useMemo(() => premoveColor
    ? projectPremoves(chess, premoveColor, premoves) : null, [chess, premoveColor, premoves]);
  const interactive = canPlay || !!projection;
  const displayedPiece = (s: Square) => projection ? projection.get(s) : chess.get(s);
  const [marks, setMarks] = useState<Mark[]>([]);
  const [draft, setDraft] = useState<Mark | null>(null);
  const [anchor, setAnchor] = useState<Square | null>(null);
  const anchorRef = useRef<Square | null>(null);
  function setDrawAnchor(square: Square | null) {
    anchorRef.current = square;
    setAnchor(square);
  }
  const [focusSquare, setFocusSquare] = useState<Square>(flip ? "h1" : "a8");
  const [selected, setSelected] = useState<Square | null>(null);
  const selectedRef = useRef<Square | null>(null);
  const [dragging, setDragging] = useState<{
    square: Square;
    type: PieceSymbol;
    color: Color;
  } | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const latestPoint = useRef({ x: 0, y: 0 });
  const pendingDrag = useRef<{ from: Square; to: Square } | null>(null);
  const previousFen = useRef(fen);
  const noAnimation = useRef(true); // Resuming a game must not replay the last move.
  if (previousFen.current !== fen) {
    noAnimation.current = !!(
      pendingDrag.current &&
      last &&
      pendingDrag.current.from === last.from &&
      pendingDrag.current.to === last.to
    );
    previousFen.current = fen;
    pendingDrag.current = null;
  }
  const legal = useMemo(
    () =>
      selected && canPlay
        ? chess.moves({ square: selected, verbose: true })
        : [],
    [selected, canPlay, chess],
  );
  const legalTargets = useMemo(
    () => new Map(legal.map((m) => [m.to, m])),
    [legal],
  );
  function select(s: Square | null) {
    selectedRef.current = s;
    setSelected(s);
  }
  useLayoutEffect(() => {
    select(null);
    gesture.current = null;
    setDragging(null);
    setDraft(null);
    setDrawAnchor(null);
  }, [fen, canPlay, premoveColor, premoves, flip, drawMode]);
  useLayoutEffect(() => {
    setMarks([]);
    setDraft(null);
    setDrawAnchor(null);
  }, [fen, clearToken, drawEnabled]);
  function mark(from: Square, to: Square) {
    setMarks(current => toggleMark(current, { from, to, color: ink }));
    setDrawAnchor(null);
    setDraft(null);
  }
  function drawingTap(s: Square) {
    const a = anchorRef.current;
    if (a) mark(a, s);
    else setDrawAnchor(s);
  }
  function movable(s: Square) {
    return canPlay ? chess.get(s)?.color === chess.turn() : !!projection && projection.get(s)?.color === premoveColor;
  }
  function attempt(from: Square, to: Square) {
    if (!interactive || from === to) return false;
    if (canPlay) {
      if (!chess.moves({ square: from, verbose: true }).some((m) => m.to === to)) return false;
    } else if (!projection || !premoveColor || !canPlan(projection, premoveColor, from, to)) return false;
    const accepted = onMove(from, to);
    if (accepted) select(null);
    return accepted;
  }
  function tap(s: Square) {
    if (!interactive) return;
    const from = selectedRef.current;
    if (from && attempt(from, s)) return;
    if (movable(s)) select(s === from ? null : s);
    // A missed or invalid tap deliberately retains the selection.
  }
  function positionGhost(x: number, y: number) {
    const b = boardRef.current,
      ghost = ghostRef.current;
    if (!b || !ghost) return;
    const rect = b.getBoundingClientRect();
    ghost.style.transform = `translate3d(${x - rect.left - rect.width / 16}px,${y - rect.top - rect.height / 16}px,0)`;
  }
  useLayoutEffect(() => {
    if (dragging) positionGhost(latestPoint.current.x, latestPoint.current.y);
  }, [dragging]);
  function pointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    const annotation = drawEnabled && (e.button === 2 || (drawMode && e.button === 0));
    if (!e.isPrimary || gesture.current || (!annotation && (!interactive || e.button !== 0 || drawMode))) return;
    const b = boardRef.current!;
    const s = squareAt(e.clientX, e.clientY, b.getBoundingClientRect(), flip);
    if (!s) return;
    e.preventDefault();
    b.setPointerCapture(e.pointerId);
    gesture.current = {
      pointer: e.pointerId, origin: s, x: e.clientX, y: e.clientY,
      drag: false, threshold: annotation || e.pointerType === "touch" ? 6 : 3,
      canDrag: !annotation && movable(s),
      annotation, right: e.button === 2,
    };
  }
  function pointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const a = gesture.current;
    if (!a || a.pointer !== e.pointerId) return;
    const moved = Math.hypot(e.clientX - a.x, e.clientY - a.y) >= a.threshold;
    if (a.annotation) {
      if (!a.drag && !moved) return;
      a.drag = true;
      setDrawAnchor(null);
      const s = squareAt(e.clientX, e.clientY, boardRef.current!.getBoundingClientRect(), flip);
      setDraft(current => current?.to === s ? current : s ? { from: a.origin, to: s, color: ink } : null);
      return;
    }
    if (!a.canDrag) return;
    latestPoint.current = { x: e.clientX, y: e.clientY };
    if (!a.drag && moved) {
      const p = displayedPiece(a.origin);
      if (!p) return;
      a.drag = true;
      select(a.origin);
      setDragging({ square: a.origin, type: p.type, color: p.color });
    }
    if (a.drag) positionGhost(e.clientX, e.clientY);
  }
  function pointerEnd(e: ReactPointerEvent<HTMLDivElement>) {
    const a = gesture.current;
    if (!a || a.pointer !== e.pointerId) return;
    const b = boardRef.current!;
    const to = squareAt(e.clientX, e.clientY, b.getBoundingClientRect(), flip);
    gesture.current = null;
    setDragging(null);
    setDraft(null);
    if (b.hasPointerCapture(e.pointerId)) b.releasePointerCapture(e.pointerId);
    if (a.annotation) {
      if (to) {
        if (a.drag || a.right) mark(a.origin, to);
        else drawingTap(to);
      }
      return;
    }
    // A fast drag may finish before the browser dispatches a pointermove.
    // Still validate it exactly like an ordinary drag, never as a blind move.
    const fastDrag = a.canDrag && to !== a.origin && Math.hypot(e.clientX - a.x, e.clientY - a.y) >= a.threshold;
    if (a.drag || fastDrag) {
      if (to) {
        if (canPlay) pendingDrag.current = { from: a.origin, to };
        if (!attempt(a.origin, to)) pendingDrag.current = null;
      }
    } else if (to === a.origin) tap(to);
  }
  function pointerCancel(e: ReactPointerEvent<HTMLDivElement>) {
    if (gesture.current?.pointer !== e.pointerId) return;
    gesture.current = null;
    setDragging(null);
    setDraft(null);
  }
  function draw(mark: Mark, key: string, preview = false) {
    const p = point(mark.from, flip);
    const color = inkColors[mark.color];
    if (mark.from === mark.to) return (
      <span key={key} className={"board-mark" + (preview ? " preview" : "")}
        data-square-mark={mark.from} style={{left: (p.x - .5) / 8 * 100 + "%", top: (p.y - .5) / 8 * 100 + "%", "--ink": color} as CSSProperties} />
    );
    const geom = arrowGeometry(mark.from, mark.to, flip);
    return (
      <span key={key} className={"board-arrow" + (preview ? " preview" : "")}
        data-arrow={mark.from + "-" + mark.to}
        style={{left: geom.x + "%", top: geom.y + "%", width: geom.width + "%",
        transform: `translateY(-50%) rotate(${geom.rotation}deg)`, "--ink": color, "--head": geom.head + "%"} as CSSProperties} />
    );
  }
  function movementStyle(s: Square): CSSProperties | undefined {
    if (!last || s !== last.to || !animate || noAnimation.current || (projection && premoves.length)) return;
    const x =
      (files.indexOf(last.from[0]) - files.indexOf(last.to[0])) *
      (flip ? -100 : 100);
    const y = (Number(last.to[1]) - Number(last.from[1])) * (flip ? -100 : 100);
    return { "--move-x": `${x}%`, "--move-y": `${y}%` } as CSSProperties;
  }
  return (
    <div
      ref={boardRef}
      className={"board " + (dragging ? "dragging" : "") + (drawMode ? " drawing" : "")}
      role="group"
      dir="ltr"
      aria-label={t("settings.board")}
      onPointerDown={pointerDown}
      onPointerMove={pointerMove}
      onPointerUp={pointerEnd}
      onPointerCancel={pointerCancel}
      onLostPointerCapture={pointerCancel}
      onContextMenu={(e) => e.preventDefault()}
    >
      {Array.from({ length: 64 }, (_, i) => {
        const r = Math.floor(i / 8),
          c = i % 8,
          rank = flip ? r + 1 : 8 - r,
          letter = files[flip ? 7 - c : c],
          s = (letter + rank) as Square,
          p = displayedPiece(s),
          actual = chess.get(s),
          planned = !!projection && (p?.type !== actual?.type || p?.color !== actual?.color),
          origins = premoveColor ? premoves.filter(m => m.from === s) : [],
          destinations = premoveColor ? premoves.flatMap((m, i) => m.to === s ? [i + 1] : []) : [],
          hint = legalTargets.get(s),
          moveStyle = movementStyle(s);
        return (
          <button
            key={s}
            type="button"
            data-square={s}
            tabIndex={focusSquare === s ? 0 : -1}
            onFocus={()=>setFocusSquare(s)}
            aria-label={
              s + " " + (p ? pieceLabel(locale,p.color,p.type) : t("board.empty")) +
              (hint ? " · " + t("board.legal") : "") +
              (planned && p ? " · " + t("board.projected") : "") +
              (destinations.length ? " · " + t("board.premoves",{numbers:destinations.join(", ")}) : "")
            }
            aria-pressed={selected === s}
            className={[
              "square",
              (r + c) % 2 ? "dark" : "light",
              selected === s ? "selected" : "",
              highlightLast && last && (last.from === s || last.to === s) ? "last" : "",
              inCheck && actual?.type === "k" && actual.color === chess.turn()
                ? "check"
                : "",
              movable(s) ? "movable" : "",
              origins.length ? "premove-origin" : "",
              destinations.length ? "premove-destination" : "",
            ].join(" ")}
            onClick={(e) => {
              if (e.detail === 0) { if (drawMode && drawEnabled) drawingTap(s); else tap(s); }
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") { select(null); setDrawAnchor(null); setMarks([]); return; }
              const direction = {ArrowLeft:[0,-1],ArrowRight:[0,1],ArrowUp:[-1,0],ArrowDown:[1,0]}[e.key];
              if (!direction || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
              e.preventDefault();
              e.stopPropagation(); // Board navigation must not rewind game history.
              const nr = r + direction[0], nc = c + direction[1];
              if (nr < 0 || nr > 7 || nc < 0 || nc > 7) return;
              const target = (files[flip ? 7-nc : nc] + (flip ? nr+1 : 8-nr)) as Square;
              setFocusSquare(target);
              boardRef.current?.querySelector<HTMLElement>(`[data-square="${target}"]`)?.focus({preventScroll:true});
            }}
          >
            {showCoordinates && c === 0 && <span className="rank">{rank}</span>}
            {showCoordinates && r === 7 && <span className="file">{letter}</span>}
            {p && (
              <span
                key={moveStyle ? fen + "-" + s : p.color + p.type}
                className={
                  "piece-slot " +
                  (dragging?.square === s ? "piece-hidden" : "") +
                  (moveStyle ? " piece-arrival" : "") +
                  (planned ? " premove-piece" : "")
                }
                style={moveStyle}
              >
                <Piece color={p.color} type={p.type} />
              </span>
            )}
            {destinations.length > 0 && <span className="premove-order" aria-hidden="true">{destinations.join("·")}</span>}
            {showHints && hint && (
              <span className={hint.captured ? "capture-hint" : "hint"} />
            )}
          </button>
        );
      })}
      {drawEnabled && (
        <div className="board-annotations" aria-hidden="true">
          {marks.map(m => draw(m, m.from + "-" + m.to))}
          {draft && draw(draft, "draft", true)}
          {anchor && draw({ from: anchor, to: anchor, color: ink }, "anchor", true)}
        </div>
      )}
      {dragging && (
        <div className="drag-ghost" ref={ghostRef}>
          <Piece color={dragging.color} type={dragging.type} />
        </div>
      )}
    </div>
  );
});
