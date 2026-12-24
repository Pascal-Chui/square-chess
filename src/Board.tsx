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
import { Piece, names } from "./Piece";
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
  canDrag: boolean;
};
type Props = {
  fen: string;
  canPlay: boolean;
  flip: boolean;
  last?: { from: Square; to: Square };
  showHints: boolean;
  animate: boolean;
  onMove: (from: Square, to: Square) => boolean;
};
export const Board = memo(function Board({
  fen,
  canPlay,
  flip,
  last,
  showHints,
  animate,
  onMove,
}: Props) {
  const chess = useMemo(() => new Chess(fen), [fen]);
  const inCheck = chess.isCheck();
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
  const noAnimation = useRef(false);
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
  }, [fen, canPlay, flip]);
  function movable(s: Square) {
    return canPlay && chess.get(s)?.color === chess.turn();
  }
  function attempt(from: Square, to: Square) {
    if (!canPlay || from === to) return false;
    if (!chess.moves({ square: from, verbose: true }).some((m) => m.to === to))
      return false;
    const accepted = onMove(from, to);
    if (accepted) select(null);
    return accepted;
  }
  function tap(s: Square) {
    if (!canPlay) return;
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
    if (!canPlay || !e.isPrimary || e.button !== 0 || gesture.current) return;
    const b = boardRef.current!;
    const s = squareAt(e.clientX, e.clientY, b.getBoundingClientRect(), flip);
    if (!s) return;
    e.preventDefault();
    b.setPointerCapture(e.pointerId);
    gesture.current = {
      pointer: e.pointerId,
      origin: s,
      x: e.clientX,
      y: e.clientY,
      drag: false,
      canDrag: movable(s),
    };
  }
  function pointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const a = gesture.current;
    if (!a || a.pointer !== e.pointerId || !a.canDrag) return;
    latestPoint.current = { x: e.clientX, y: e.clientY };
    if (!a.drag && Math.hypot(e.clientX - a.x, e.clientY - a.y) >= 6) {
      const p = chess.get(a.origin);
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
    if (b.hasPointerCapture(e.pointerId)) b.releasePointerCapture(e.pointerId);
    if (a.drag) {
      if (to) {
        pendingDrag.current = { from: a.origin, to };
        if (!attempt(a.origin, to)) pendingDrag.current = null;
      }
    } else if (to === a.origin) tap(to);
  }
  function pointerCancel(e: ReactPointerEvent<HTMLDivElement>) {
    if (gesture.current?.pointer !== e.pointerId) return;
    gesture.current = null;
    setDragging(null);
  }
  function movementStyle(s: Square): CSSProperties | undefined {
    if (!last || s !== last.to || !animate || noAnimation.current) return;
    const x =
      (files.indexOf(last.from[0]) - files.indexOf(last.to[0])) *
      (flip ? -100 : 100);
    const y = (Number(last.to[1]) - Number(last.from[1])) * (flip ? -100 : 100);
    return { "--move-x": `${x}%`, "--move-y": `${y}%` } as CSSProperties;
  }
  return (
    <div
      ref={boardRef}
      className={"board " + (dragging ? "dragging" : "")}
      aria-label="Échiquier"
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
          p = chess.get(s),
          hint = legalTargets.get(s),
          moveStyle = movementStyle(s);
        return (
          <button
            key={s}
            type="button"
            data-square={s}
            aria-label={
              s +
              (p ? " " + names[p.type] : "") +
              (hint ? " déplacement possible" : "")
            }
            aria-pressed={selected === s}
            className={[
              "square",
              (r + c) % 2 ? "dark" : "light",
              selected === s ? "selected" : "",
              last && (last.from === s || last.to === s) ? "last" : "",
              inCheck && p?.type === "k" && p.color === chess.turn()
                ? "check"
                : "",
              movable(s) ? "movable" : "",
            ].join(" ")}
            onClick={(e) => {
              if (e.detail === 0) tap(s);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") select(null);
            }}
          >
            {c === 0 && <span className="rank">{rank}</span>}
            {r === 7 && <span className="file">{letter}</span>}
            {p && (
              <span
                key={fen + "-" + s}
                className={
                  "piece-slot " +
                  (dragging?.square === s ? "piece-hidden" : "") +
                  (moveStyle ? " piece-arrival" : "")
                }
                style={moveStyle}
              >
                <Piece color={p.color} type={p.type} />
              </span>
            )}
            {showHints && hint && (
              <span className={hint.captured ? "capture-hint" : "hint"} />
            )}
          </button>
        );
      })}
      {dragging && (
        <div className="drag-ghost" ref={ghostRef}>
          <Piece color={dragging.color} type={dragging.type} />
        </div>
      )}
    </div>
  );
});
