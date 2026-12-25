import type { Mode } from "./Menu";
export type Screen = "home" | "setup" | "game" | "library" | "appearance";
type ReturnScreen = Exclude<Screen, "appearance">;
export type Route = { screen: Screen; setupMode: Mode; returnTo: ReturnScreen };
export type HistoryEntry = { route: Route; previous: Route | null };
export const initialRoute = (invite: boolean, retainedRoom: boolean): Route => ({
  screen: invite && !retainedRoom ? "setup" : "home",
  setupMode: invite ? "online" : "bot",
  returnTo: "home",
});
export function readRoute(value: unknown): Route | null {
  if (!value || typeof value !== "object") return null;
  const r = value as Route;
  if (!["home","setup","game","library","appearance"].includes(r.screen) ||
      !["bot","local","online"].includes(r.setupMode) ||
      !["home","setup","game","library"].includes(r.returnTo)) return null;
  return { screen:r.screen, setupMode:r.setupMode, returnTo:r.returnTo };
}
export function readEntry(value: unknown): HistoryEntry | null {
  if (!value || typeof value !== "object") return null;
  const entry = value as { squareChessNavigation?: HistoryEntry };
  const route = readRoute(entry.squareChessNavigation?.route);
  if (!route) return null;
  return { route, previous:readRoute(entry.squareChessNavigation?.previous) };
}
export function nextRoute(current: Route, screen: Screen, setupMode: Mode = current.setupMode): Route {
  return {screen,setupMode,returnTo:screen === "appearance" && current.screen !== "appearance" ? current.screen : current.returnTo};
}
export function sameRoute(a: Route, b: Route) {
  return a.screen === b.screen && a.setupMode === b.setupMode && a.returnTo === b.returnTo;
}
// History must never manufacture a game or reopen a configuration that could
// overwrite a running online room. It only navigates the existing session.
export function safeRoute(route: Route, hasGame: boolean, activeRoom: boolean): Route {
  if (route.screen === "game" && !hasGame) return {...route,screen:"home"};
  if (route.screen === "setup" && activeRoom) return {...route,screen:"game"};
  return route;
}
