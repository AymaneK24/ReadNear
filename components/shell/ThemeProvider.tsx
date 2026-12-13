"use client";
import { createContext, useCallback, useContext, useEffect, useSyncExternalStore } from "react";

export type Theme = "light" | "dark" | "system";
const KEY = "bookhop-theme";

/** Runs before paint (inlined in <head>) so the page never flashes the wrong theme. */
export const themeBootScript = `try{var t=localStorage.getItem("${KEY}")||"system";document.documentElement.dataset.theme=t;var d=t==="dark"||(t==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);var m=document.querySelector('meta[name=theme-color]');if(m)m.content=d?"#121110":"#F7F3EC"}catch(e){}`;

const Ctx = createContext<{ theme: Theme; setTheme: (t: Theme) => void; dark: boolean }>({
  theme: "system",
  setTheme: () => {},
  dark: false,
});

const listeners = new Set<() => void>();
function subscribe(cb: () => void) {
  listeners.add(cb);
  const mq = matchMedia("(prefers-color-scheme: dark)");
  mq.addEventListener("change", cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    mq.removeEventListener("change", cb);
    window.removeEventListener("storage", cb);
  };
}
const readTheme = () => (localStorage.getItem(KEY) as Theme) || "system";
const readSystemDark = () => matchMedia("(prefers-color-scheme: dark)").matches;

/** Light, dark or automatic (follows the system), as in the prototype's settings. */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const theme = useSyncExternalStore(subscribe, readTheme, () => "system" as Theme);
  const systemDark = useSyncExternalStore(subscribe, readSystemDark, () => false);
  const dark = theme === "dark" || (theme === "system" && systemDark);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector<HTMLMetaElement>("meta[name=theme-color]")?.setAttribute("content", dark ? "#121110" : "#F7F3EC");
  }, [theme, dark]);

  const setTheme = useCallback((t: Theme) => {
    localStorage.setItem(KEY, t);
    listeners.forEach((l) => l());
  }, []);

  return <Ctx.Provider value={{ theme, setTheme, dark }}>{children}</Ctx.Provider>;
}

export const useTheme = () => useContext(Ctx);
