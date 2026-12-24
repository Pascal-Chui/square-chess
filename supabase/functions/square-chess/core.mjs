// Portable authoritative room protocol. The injected store must provide atomic CAS.
// Clients never submit a clock, PGN, colour, or result. Only the server decides them.
const CADENCES = [0, 1, 3, 5, 10, 15, 30];
const INCREMENTS = [0,1,2,3,5,10];
const CODE = /^s-[a-f0-9]{20}$/;
const TOKEN = /^[a-f0-9]{64}$/;
const SQUARE = /^[a-h][1-8]$/;
const TTL = 7 * 24 * 60 * 60 * 1000;
const BODY_LIMIT = 4096;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "content-type",
  "Cache-Control": "no-store",
};
class ProtocolError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
const fail = (status, code, message) => { throw new ProtocolError(status, code, message); };
const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" },
});
async function digest(token) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(buf), x => x.toString(16).padStart(2,"0")).join("");
}
function seat(row, hash) {
  if (row.state.whiteHash === hash) return "w";
  if (row.state.blackHash === hash) return "b";
  return null;
}
const winner = color => color === "w" ? "Les Blancs" : "Les Noirs";
const opponent = color => color === "w" ? "b" : "w";
function loadChess(Chess, state) {
  const game = new Chess();
  if (state.pgn) game.loadPgn(state.pgn);
  return game;
}
function clockAt(s, game, now) {
  const result = [...s.clockMs];
  if (s.status === "active" && s.minutes && s.turnStartedAt !== null) {
    const i = game.turn() === "w" ? 0 : 1;
    result[i] = Math.max(0, result[i] - Math.max(0, now - s.turnStartedAt));
  }
  return result;
}
function finish(s, game, now, ended) {
  return { ...s, status: "finished", clockMs: clockAt(s, game, now),
    turnStartedAt: null, ended, drawOffer: null };
}
function resultFromChess(game) {
  if (game.isCheckmate()) return winner(opponent(game.turn())) + " gagnent — échec et mat";
  if (game.isStalemate()) return "Partie nulle — pat";
  if (game.isThreefoldRepetition()) return "Partie nulle — répétition";
  if (game.isInsufficientMaterial()) return "Partie nulle — matériel insuffisant";
  if (game.isDraw()) return "Partie nulle";
  return "";
}
function checkTimeout(s, game, now) {
  if (s.status !== "active" || !s.minutes) return null;
  if (clockAt(s, game, now)[game.turn() === "w" ? 0 : 1] > 0) return null;
  // A bare king cannot win on time. Complex FIDE mating-possibility cases
  // are deliberately not claimed to be covered by this casual beta.
  const other = opponent(game.turn());
  const canMate = game.board().flat().some(p => p && p.color === other && p.type !== "k");
  return finish(s, game, now, canMate
    ? winner(other) + " gagnent — temps écoulé"
    : "Partie nulle — temps écoulé, matériel insuffisant");
}
function publicState(row, game, color, now) {
  const s = row.state;
  return { protocol: 1, code: row.code, version: row.version, color, status: s.status,
    minutes: s.minutes, increment: s.increment ?? 0, pgn: s.pgn, fen: game.fen(), turn: game.turn(),
    clock: clockAt(s, game, now).map(ms => ms / 1000), ended: s.ended,
    drawOffer: s.drawOffer, serverTime: now };
}
const getNow = () => Date.now();
export function createHandler({ Chess, store, now = getNow, onError = () => {} }) {
  return async request => {
    try {
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
      if (request.method !== "POST") return json({ error: "method", message: "Utilisez POST." }, 405);
      // Reject large bodies even when no Content-Length is supplied.
      if (Number(request.headers.get("content-length")) > BODY_LIMIT) fail(413,"body","Requête trop longue.");
      const reader = request.body?.getReader();
      if (!reader) fail(400,"body","Requête invalide.");
      let bytes = 0, raw = "";
      const decoder = new TextDecoder();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        bytes += value.length;
        if (bytes > BODY_LIMIT) { await reader.cancel(); fail(413,"body","Requête trop longue."); }
        raw += decoder.decode(value, { stream: true });
      }
      raw += decoder.decode();
      let data;
      try { data = JSON.parse(raw); } catch { fail(400,"body","Requête invalide."); }
      if (!data || typeof data !== "object" || typeof data.code !== "string" || typeof data.token !== "string" || !CODE.test(data.code) || !TOKEN.test(data.token))
        fail(400,"credentials","Code ou accès invalide.");
      const { action, code, token } = data;
      if (!["create","join","sync","move","resign","offer-draw","accept-draw","decline-draw","cancel"].includes(action))
        fail(400,"action","Action inconnue.");
      const hash = await digest(token);
      // CAS retries make concurrent joins, timeout checks and commands serializable.
      for (let attempt = 0; attempt < 8; attempt++) {
        const row = await store.get(code);
        const stamp = now();
        if (!row) {
          if (action !== "create") fail(404,"missing","Salon introuvable ou expiré.");
          if (!CADENCES.includes(data.minutes) || !INCREMENTS.includes(data.increment ?? 0) || (!data.minutes && (data.increment ?? 0))) fail(400,"cadence","Cadence invalide.");
          const fresh = { code, version: 0, expires_at: new Date(stamp + TTL).toISOString(),
            state: { whiteHash: hash, blackHash: null, status: "waiting", pgn: "", minutes: data.minutes, increment: data.increment ?? 0,
              clockMs: [data.minutes * 60000, data.minutes * 60000], turnStartedAt: null, ended: "", drawOffer: null } };
          if (await store.create(fresh)) return json(publicState(fresh,new Chess(),"w",stamp),201);
          continue;
        }
        if (Date.parse(row.expires_at) <= stamp) fail(404,"missing","Salon introuvable ou expiré.");
        const s = row.state, game = loadChess(Chess,s);
        let color = seat(row, hash), next = null;
        const commit = async updated => {
          const fresh = { ...row, version: row.version + 1, state: updated, expires_at: new Date(stamp + TTL).toISOString() };
          return await store.compareAndSwap(fresh,row.version) ? fresh : null;
        };
        if (action === "create" && color !== "w") fail(409,"taken","Ce code de salon est déjà utilisé.");
        if (action === "join" && !color) {
          if (s.status !== "waiting" || s.blackHash) fail(409,"full","Ce salon n’est plus disponible.");
          color = "b";
          next = { ...s, blackHash: hash, status: "active", turnStartedAt: stamp };
        }
        if (!color) fail(403,"access","Accès au salon refusé.");
        const timeout = checkTimeout(s,game,stamp);
        if (timeout) {
          const updated = await commit(timeout);
          if (!updated) continue;
          return json(publicState(updated,game,color,stamp));
        }
        if (next) {
          const updated = await commit(next);
          if (!updated) continue;
          return json(publicState(updated,game,color,stamp));
        }
        // Creation/join retries reuse the exact same secret and never replace a seat.
        if (["sync","create","join"].includes(action)) return json(publicState(row,game,color,stamp));
        if (s.status === "finished") return json(publicState(row,game,color,stamp));
        if (!Number.isSafeInteger(data.version) || data.version !== row.version)
          fail(409,"stale","La position a changé. Synchronisez la partie.");
        if (action === "cancel") {
          if (s.status !== "waiting" || color !== "w") fail(409,"active","La partie a déjà commencé.");
          next = finish(s,game,stamp,"Salon fermé");
        } else {
          if (s.status !== "active") fail(409,"waiting","Attendez que votre ami rejoigne le salon.");
          if (action === "resign") next = finish(s,game,stamp,winner(opponent(color)) + " gagnent — abandon");
          else if (action === "offer-draw") {
            if (s.drawOffer) fail(409,"offer","Une proposition de nulle est déjà en attente.");
            next = { ...s, drawOffer: color };
          } else if (action === "accept-draw" || action === "decline-draw") {
            if (s.drawOffer !== opponent(color)) fail(409,"offer","Aucune proposition de nulle à traiter.");
            next = action === "accept-draw" ? finish(s,game,stamp,"Partie nulle — accord mutuel") : { ...s, drawOffer: null };
          } else {
            if (game.turn() !== color) fail(409,"turn","Ce n’est pas votre tour.");
            if (typeof data.from !== "string" || typeof data.to !== "string" || !SQUARE.test(data.from) || !SQUARE.test(data.to) ||
                (data.promotion !== undefined && !["q","r","b","n"].includes(data.promotion)))
              fail(400,"move","Coup invalide.");
            const remaining = clockAt(s,game,stamp);
            const mover = game.turn() === "w" ? 0:1;
            try { game.move({ from: data.from, to: data.to, promotion: data.promotion }); }
            catch { fail(400,"move","Coup illégal."); }
            if (s.minutes) remaining[mover] += (s.increment ?? 0)*1000;
            // An opponent move implicitly declines a draw offer; your own move doesn't.
            next = { ...s, pgn: game.pgn(), clockMs: remaining, turnStartedAt: stamp,
              drawOffer: s.drawOffer === opponent(color) ? null : s.drawOffer };
            const result = resultFromChess(game);
            if (result) next = finish(next,game,stamp,result);
          }
        }
        const updated = await commit(next);
        if (!updated) continue;
        return json(publicState(updated,game,color,stamp));
      }
      fail(409,"busy","Salon occupé. Réessayez.");
    } catch (e) {
      if (e instanceof ProtocolError) return json({ error:e.code, message:e.message },e.status);
      onError(e);
      return json({ error: "server", message: "Serveur momentanément indisponible." }, 503);
    }
  };
}
