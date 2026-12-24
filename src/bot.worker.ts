import { bestMove } from "./engine";
self.onmessage = (e: MessageEvent<{ fen: string; depth: number }>) => {
  const m = bestMove(e.data.fen, e.data.depth);
  self.postMessage(
    m ? { from: m.from, to: m.to, promotion: m.promotion } : null,
  );
};
