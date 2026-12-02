/**
 * Tiny translation helper. The English text is the key: t("Add chore") looks the text up
 * in the chosen language and falls back to English. Use {name} placeholders for values.
 */
import { useSyncExternalStore } from "react";
import { de as deLocale, enGB, hu as huLocale, ro as roLocale, type Locale } from "date-fns/locale";
import { de, hu, ro } from "./translations";

export type Lang = "en" | "de" | "ro" | "hu";
export const LANGS: { value: Lang; label: string }[] = [
  { value: "en", label: "English" },
  { value: "de", label: "Deutsch" },
  { value: "ro", label: "Română" },
  { value: "hu", label: "Magyar" },
];

const dicts: Record<Exclude<Lang, "en">, Record<string, string>> = { de, ro, hu };
const KEY = "together-lang";

function detect(): Lang {
  if (typeof window === "undefined") return "en";
  try {
    const saved = localStorage.getItem(KEY);
    if (saved && LANGS.some((l) => l.value === saved)) return saved as Lang;
  } catch {
    /* storage blocked */
  }
  const nav = (navigator.language || "en").slice(0, 2);
  return (["de", "ro", "hu"].includes(nav) ? nav : "en") as Lang;
}

let lang: Lang = "en";
let detected = false;
const listeners = new Set<() => void>();

export function getLang(): Lang {
  if (!detected && typeof window !== "undefined") {
    detected = true;
    lang = detect();
  }
  return lang;
}

export function setLang(next: Lang) {
  lang = next;
  detected = true;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    /* fine */
  }
  if (typeof document !== "undefined") document.documentElement.lang = next;
  listeners.forEach((l) => l());
}

export function tr(l: Lang, text: string, vars?: Record<string, string | number>): string {
  const out = l === "en" ? text : (dicts[l][text] ?? text);
  return vars ? out.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? `{${k}}`)) : out;
}

export function useLang(): Lang {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    getLang,
    () => "en",
  );
}

export type T = (text: string, vars?: Record<string, string | number>) => string;

export function useT(): T {
  const l = useLang();
  return (text, vars) => tr(l, text, vars);
}

export const dateLocale = (l: Lang): Locale =>
  ({ en: enGB, de: deLocale, ro: roLocale, hu: huLocale })[l];

/** 1234.5 lei -> "1,234.50 lei" (en) / "1.234,50 lei" (de, ro) / "1 234,50 lei" (hu). */
export function formatLei(bani: number, l: Lang = getLang()): string {
  const locale = { en: "en-GB", de: "de-DE", ro: "ro-RO", hu: "hu-HU" }[l];
  return `${new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(bani / 100)} lei`;
}
