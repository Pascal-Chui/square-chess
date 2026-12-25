import { fr, type MessageKey } from "./fr.ts";
import { en } from "./en.ts";
import { es } from "./es.ts";
import { it } from "./it.ts";
import { pt } from "./pt.ts";
import { de } from "./de.ts";
import type { Color, PieceSymbol } from "chess.js";
import type { GameOutcome } from "../../supabase/functions/_shared/game-result.mjs";
export type { MessageKey } from "./fr.ts";
export const locales = {
  fr: { label: "Français", lang: "fr", intl: "fr-CA", dir: "ltr", femininePieces: ["q","r"] },
  en: { label: "English", lang: "en", intl: "en-CA", dir: "ltr", femininePieces: [] },
  es: { label: "Español", lang: "es", intl: "es-ES", dir: "ltr", femininePieces: ["q","r"] },
  it: { label: "Italiano", lang: "it", intl: "it-IT", dir: "ltr", femininePieces: ["q","r"] },
  pt: { label: "Português (Brasil)", lang: "pt-BR", intl: "pt-BR", dir: "ltr", femininePieces: ["q","r"] },
  de: { label: "Deutsch", lang: "de", intl: "de-DE", dir: "ltr", femininePieces: ["q"] },
} as const satisfies Record<string, {label:string;lang:string;intl:string;dir:"ltr"|"rtl";femininePieces:readonly PieceSymbol[]}>;
export type Locale = keyof typeof locales;
export type Params = Record<string, string | number>;
export type Message = { key: MessageKey; params?: Params };
export const message = (key: MessageKey, params?: Params): Message => ({ key, params });
export const parseLocale = (value: unknown): Locale => typeof value === "string" && Object.hasOwn(locales, value) ? value as Locale : "fr";
const catalogs = {fr,en,es,it,pt,de} satisfies Record<Locale, Record<MessageKey,string>>;
export function translate(locale: Locale, key: MessageKey, params: Params = {}) {
  const template = catalogs[locale][key] ?? fr[key];
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    return value === undefined ? match : typeof value === "number" ? new Intl.NumberFormat(locales[locale].intl).format(value) : value;
  });
}
export type Translate = (key: MessageKey, params?: Params) => string;
// A piece's grammatical gender is locale-specific (e.g. German Turm is masculine).
export function pieceLabel(locale: Locale, color: Color, type: PieceSymbol) {
  const feminine = (locales[locale].femininePieces as readonly PieceSymbol[]).includes(type);
  const key = color === "w" ? (feminine ? "piece.whiteFeminine" : "piece.white") : (feminine ? "piece.blackFeminine" : "piece.black");
  return translate(locale,key,{piece:translate(locale,`piece.${type}`)});
}
export const pluralKey = (locale: Locale, count: number) => count !== 0 && new Intl.PluralRules(locales[locale].intl).select(count) === "one" ? "one" : "other";
export function outcomeParts(result: GameOutcome | null, t: Translate) {
  if (!result) return {title:"", reason:"", summary:""};
  const title = t(result.status === "cancelled" ? "outcome.cancelled" : result.reason === "unknown" ? "outcome.unknown" : result.winner === "w" ? "outcome.white" : result.winner === "b" ? "outcome.black" : "outcome.draw");
  const reason = result.reason === "draw" || result.reason === "cancelled" || result.reason === "unknown" ? "" : t(`outcome.reason.${result.reason}`);
  return {title, reason, summary: reason ? title + " — " + reason : title};
}
// Server errors are stable protocol codes. An unexpected/future code is never rendered as raw server text.
export function roomErrorMessage(code: string): Message {
  const key = `net.error.${code}` as MessageKey;
  return message(Object.hasOwn(fr,key) ? key : "net.error.server");
}
