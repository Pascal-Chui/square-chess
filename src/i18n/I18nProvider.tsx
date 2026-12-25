import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { storage, storageKeys } from "../storage";
import { locales, parseLocale, translate, type Locale, type Translate } from "./messages";
type I18n = {locale: Locale; setLocale: (locale: Locale) => void; t: Translate};
const Context = createContext<I18n | null>(null);
export function I18nProvider({children}: {children:ReactNode}) {
  const [locale, setLocaleState] = useState<Locale>(() => parseLocale(storage.read(storageKeys.locale)));
  const setLocale = useCallback((next:Locale) => {
    const valid = parseLocale(next);
    storage.write(storageKeys.locale,valid);
    setLocaleState(valid);
  },[]);
  useLayoutEffect(()=>{
    document.documentElement.lang = locales[locale].lang;
    document.documentElement.dir = locales[locale].dir;
    document.title = translate(locale,"app.title");
  },[locale]);
  const value = useMemo<I18n>(() => ({locale,setLocale,t:(key,params)=>translate(locale,key,params)}),[locale,setLocale]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useI18n() {
  const value = useContext(Context);
  if (!value) throw new Error("I18nProvider is required");
  return value;
}
